import { Parser, Printer } from "@accordproject/concerto-cto";

/**
 * Formats a Concerto model without losing its comments.
 *
 * Concerto's parser drops comments, so printing the parsed model on its own
 * deletes every one of them. Here each comment is tied to the part of the
 * model it belongs to: the namespace, import, declaration or property it sits
 * above, or the line it ends. After printing, it is put back next to the same
 * part of the formatted model.
 */
export function formatConcertoModel(cto: string): string {
  const printed = Printer.toCTO(Parser.parse(cto));
  const { comments, code } = scan(cto);
  if (comments.length === 0) return printed;

  const before = anchorsOf(cto, code);
  const printedCode = scan(printed).code;
  const after = anchorsOf(printed, printedCode);
  // The printer keeps every declaration and property in its place, so the two
  // lists line up. If they ever do not, leave the model as it was rather than
  // delete what someone wrote.
  if (before.length !== after.length) return cto;

  return insertComments(printed, printedCode, after, comments.map((c) => place(c, before, cto, code)));
}

/** A comment in the model: `// ...` or a `/* ... *\/` block. */
interface Comment {
  start: number;
  end: number;
  text: string;
  /** Nothing but spaces before it on its line. */
  ownLine: boolean;
  /** How far the comment is indented. */
  column: number;
  /** An empty line above it, as when a comment starts a group of properties. */
  blankBefore: boolean;
}

/**
 * Finds the comments, skipping strings, regular expressions and URLs such as
 * `https://`. Also returns the model with comments, strings and regular
 * expressions blanked out, so searching it finds only real code.
 */
function scan(cto: string): { comments: Comment[]; code: string } {
  const comments: Comment[] = [];
  const blank: Array<[number, number]> = [];
  let i = 0;
  while (i < cto.length) {
    const ch = cto[i];
    const next = cto[i + 1];
    if (ch === '"') {
      const end = skipUntil(cto, i, '"');
      blank.push([i + 1, end - 1]);
      i = end;
    } else if (ch === "/" && next === "/" && cto[i - 1] === ":") {
      // The "//" of a URL, as in `import ... from https://...`.
      while (i < cto.length && !/\s/.test(cto[i])) i += 1;
    } else if (ch === "/" && (next === "/" || next === "*")) {
      const close = next === "/" ? cto.indexOf("\n", i) : cto.indexOf("*/", i + 2);
      const end = close === -1 ? cto.length : next === "/" ? close : close + 2;
      const lineStart = cto.lastIndexOf("\n", i - 1) + 1;
      const ownLine = cto.slice(lineStart, i).trim() === "";
      const previousLine = cto.slice(cto.lastIndexOf("\n", lineStart - 2) + 1, Math.max(0, lineStart - 1));
      comments.push({
        start: i,
        end,
        text: cto.slice(i, end).trimEnd(),
        ownLine,
        column: i - lineStart,
        blankBefore: ownLine && lineStart > 0 && previousLine.trim() === "",
      });
      blank.push([i, end]);
      i = end;
    } else if (ch === "/") {
      // A regular expression, as in `regex=/^[a-z]+$/`.
      const end = skipUntil(cto, i, "/");
      blank.push([i + 1, end - 1]);
      i = end;
    } else {
      i += 1;
    }
  }
  const chars = cto.split("");
  for (const [from, to] of blank) {
    for (let k = from; k < to; k += 1) if (chars[k] !== "\n") chars[k] = " ";
  }
  return { comments, code: chars.join("") };
}

/** Index just after the closing `quote`, honouring escapes and `[...]` classes in regular expressions. */
function skipUntil(cto: string, start: number, quote: string): number {
  let inClass = false;
  for (let j = start + 1; j < cto.length; j += 1) {
    const c = cto[j];
    if (c === "\\") j += 1;
    else if (c === "\n") return j;
    else if (quote === "/" && c === "[") inClass = true;
    else if (quote === "/" && c === "]") inClass = false;
    else if (c === quote && !inClass) return j + 1;
  }
  return cto.length;
}

/** A part of the model a comment can belong to, as offsets into the text. */
interface Anchor {
  start: number;
  end: number;
  /** Where a declaration's `{` is, so a comment above it is not moved inside. */
  body?: number;
}

interface Located {
  location?: { start: { offset: number }; end: { offset: number } };
}

interface LocatedDeclaration extends Located {
  properties?: Located[];
  key?: Located;
  value?: Located;
}

/** The namespace and import lines, then each declaration followed by its properties. */
function anchorsOf(cto: string, code: string): Anchor[] {
  const model = Parser.parse(cto, undefined, { skipLocationNodes: false }) as {
    declarations?: LocatedDeclaration[];
  };
  const declarations = model.declarations ?? [];
  const firstDeclaration = declarations[0]?.location?.start.offset ?? cto.length;

  const anchors: Anchor[] = [];
  for (const line of code.slice(0, firstDeclaration).matchAll(/^[ \t]*(?:namespace|import)\b[^\n]*/gm)) {
    const index = line.index ?? 0;
    anchors.push({ start: index + line[0].search(/\S/), end: index + line[0].length });
  }
  for (const declaration of declarations) {
    if (!declaration.location) continue;
    const { start, end } = declaration.location;
    const brace = code.indexOf("{", start.offset);
    anchors.push({ start: start.offset, end: end.offset, body: brace !== -1 && brace < end.offset ? brace : end.offset });
    const members = [...(declaration.properties ?? []), declaration.key, declaration.value];
    for (const member of members) {
      if (member?.location) anchors.push({ start: member.location.start.offset, end: member.location.end.offset });
    }
  }
  return anchors;
}

/** Where a comment goes in the formatted model. */
type Placement =
  | { comment: Comment; kind: "above"; anchor: number }
  | { comment: Comment; kind: "inside"; anchor: number }
  | { comment: Comment; kind: "trailing"; anchor: number; line: number }
  | { comment: Comment; kind: "end" };

function place(comment: Comment, anchors: Anchor[], cto: string, code: string): Placement {
  const lineOf = (offset: number) => countLines(cto, offset);
  if (!comment.ownLine) {
    // It ends a line: keep it on the line of the same part of the model.
    const holder = lastIndex(anchors, (a) => a.start <= comment.start && comment.start < a.end);
    if (holder !== -1) {
      return { comment, kind: "trailing", anchor: holder, line: lineOf(comment.start) - lineOf(anchors[holder].start) };
    }
    // After a closing brace, as in `} // end of Party`.
    const closed = anchors.findIndex((a) => a.body !== undefined && lineOf(lastCodeOffset(code, a)) === lineOf(comment.start));
    if (closed !== -1) return { comment, kind: "trailing", anchor: closed, line: Infinity };
  }
  const next = anchors.findIndex((a) => a.start >= comment.end);
  const owner = lastIndex(anchors, (a) => a.body !== undefined && a.start < comment.start && comment.start < a.end);
  if (owner !== -1) {
    const ownerAnchor = anchors[owner];
    // Between a declaration's decorators and its `{`: keep it above the declaration.
    if (ownerAnchor.body !== undefined && comment.start < ownerAnchor.body) return { comment, kind: "above", anchor: owner };
    // After the last property: keep it inside, just before the closing brace.
    if (next === -1 || anchors[next].start >= ownerAnchor.end) return { comment, kind: "inside", anchor: owner };
  }
  return next === -1 ? { comment, kind: "end" } : { comment, kind: "above", anchor: next };
}

function insertComments(printed: string, code: string, anchors: Anchor[], placements: Placement[]): string {
  const lines = printed.split("\n");
  const above = new Map<number, Comment[]>();
  const trailing = new Map<number, string[]>();
  const end: Comment[] = [];
  const add = <T,>(map: Map<number, T[]>, line: number, item: T) => map.set(line, [...(map.get(line) ?? []), item]);
  const indentOf = (line: number) => /^[ \t]*/.exec(lines[line])?.[0] ?? "";

  for (const p of placements) {
    if (p.kind === "end") {
      end.push({ ...p.comment, text: reindent(p.comment, "") });
      continue;
    }
    const anchor = anchors[p.anchor];
    const first = countLines(printed, anchor.start);
    const last = countLines(printed, lastCodeOffset(code, anchor));
    if (p.kind === "above") add(above, first, { ...p.comment, text: reindent(p.comment, indentOf(first)) });
    else if (p.kind === "inside") add(above, last, { ...p.comment, text: reindent(p.comment, indentOf(last) + "  ") });
    else add(trailing, Math.min(first + p.line, last), p.comment.text);
  }

  const out: string[] = [];
  const write = (comment: Comment) => {
    // Keep the empty line above a comment, but never one right after an opening brace.
    const previous = out[out.length - 1]?.trimEnd();
    if (comment.blankBefore && previous && !previous.endsWith("{")) out.push("");
    out.push(comment.text);
  };
  lines.forEach((line, index) => {
    (above.get(index) ?? []).forEach(write);
    const extra = trailing.get(index);
    out.push(extra ? `${line.trimEnd()} ${extra.join(" ")}` : line);
  });
  if (end.length > 0) {
    // Keep the final newline last.
    const tail = out[out.length - 1] === "" ? out.pop() : undefined;
    end.forEach(write);
    if (tail !== undefined) out.push(tail);
  }
  return out.join("\n");
}

/** The comment's text at a new indent; the lines of a block comment keep their shape. */
function reindent(comment: Comment, indent: string): string {
  return comment.text
    .split("\n")
    .map((line, index) => (index === 0 ? indent + line : indent + line.replace(new RegExp(`^[ \\t]{0,${comment.column}}`), "")))
    .join("\n");
}

/** Offset of the last character of code in an anchor, ignoring trailing spaces and blanked-out comments. */
function lastCodeOffset(code: string, anchor: Anchor): number {
  let i = anchor.end - 1;
  while (i > anchor.start && /\s/.test(code[i])) i -= 1;
  return i;
}

function lastIndex<T>(items: T[], test: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i -= 1) if (test(items[i])) return i;
  return -1;
}

function countLines(text: string, offset: number): number {
  let lines = 0;
  for (let i = 0; i < offset; i += 1) if (text[i] === "\n") lines += 1;
  return lines;
}
