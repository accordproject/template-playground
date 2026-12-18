import { TemplateException } from "@accordproject/markdown-template";

/**
 * Finds template text that the TemplateMark parser passes through as literal
 * text instead of rejecting.
 *
 * `@accordproject/markdown-it-template` recognises a template construct only
 * when the text at a `{{` matches one of its anchored patterns (a variable, an
 * opening block, a closing block, a formula). When nothing matches, its inline
 * rule returns false and markdown-it renders the braces as ordinary
 * characters, so `{{exampleField"}}` or `{{exampleField` reach the agreement as
 * literal text and the render succeeds. Nothing downstream can notice: by the
 * time the engine sees the document the braces are prose.
 *
 * This module makes the same decision the parser makes at every `{{` and
 * reports the ones it would have passed through. The patterns below mirror
 * `template_re.ts` in `@accordproject/markdown-it-template`, so the check
 * accepts exactly what the parser accepts, and a template that renders today
 * keeps rendering.
 *
 * Code and comments are skipped, as the parser skips them: markdown-it reads
 * fenced blocks, indented code blocks, inline code spans and HTML comments
 * before the template rule, so a `{{` inside any of them is already literal
 * text and is not a mistake. Blockquotes and list items are not tracked, so an
 * indented line after a blank line inside one is treated as code here even
 * when markdown-it reads it as a paragraph; that can only hide a report, never
 * invent one.
 */

/** A variable name, as the parser defines one (two characters or more). */
const IDENTIFIER = "[a-zA-Z_][a-zA-Z0-9_]+";

/** The optional `as "format"` of a formatted variable. */
const FORMAT = `(?::?\\s+as\\s*"[^"]*"\\s*)?`;

/** What the parser accepts at a `{{`, in the order it tries them. */
const CONSTRUCTS = [
  // {{name}} and {{name as "format"}}
  new RegExp(`^\\{\\{\\s*${IDENTIFIER}${FORMAT}\\s*\\}\\}`),
  // {{#clause name}} and the other opening blocks, attributes included
  new RegExp(`^\\{\\{#\\s*${IDENTIFIER}\\s+[A-Za-z0-9_-]+.*?\\}\\}`),
  // {{/clause}} and the other closing blocks
  new RegExp(`^\\{\\{/\\s*${IDENTIFIER}\\s*\\}\\}`),
  // {{% formula %}}, which may span lines
  /^\{\{%[^%]*%\}\}/,
];

/** A fence that opens or closes a code block, at the start of a line. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** An indented code block: four columns of indentation, a tab counting as four. */
const INDENTED = /^(?: {4}|\t)/;

/** How much of the offending line an error message quotes back. */
const SNIPPET_LENGTH = 40;

/** A stretch of template text the parser would have passed through as prose. */
export interface MalformedTemplateSyntax {
  /** What is wrong, without the file name and position a TemplateException adds. */
  message: string;
  /** 1-based line of the offending token. */
  line: number;
  /** 1-based column of the offending token. */
  column: number;
  /** Column just past the offending token. */
  endColumn: number;
  /** Offset of the offending token from the start of the template. */
  offset: number;
}

/**
 * Reports the first `{{` or `}}` the parser would not have recognised.
 *
 * @param template - TemplateMark source
 * @returns the first malformed token, or null when the parser recognises
 * every `{{` and `}}` in the template
 */
export function findMalformedTemplateSyntax(template: string): MalformedTemplateSyntax | null {
  const lineStarts = findLineStarts(template);
  const blocks = findCodeBlocks(template);
  let offset = 0;
  let block = 0;

  while (offset < template.length) {
    while (block < blocks.length && blocks[block][1] <= offset) block++;
    if (block < blocks.length && blocks[block][0] <= offset) {
      offset = blocks[block][1];
      continue;
    }

    if (template.startsWith("<!--", offset)) {
      // An HTML comment runs to `-->`, on this line or a later one.
      const close = template.indexOf("-->", offset + 4);
      offset = close === -1 ? template.length : close + 3;
      continue;
    }

    const char = template[offset];
    if (char === "`") {
      // An inline code span runs to the next run of the same length.
      const ticks = /^`+/.exec(template.slice(offset))![0];
      const close = template.indexOf(ticks, offset + ticks.length);
      offset = close === -1 ? template.length : close + ticks.length;
      continue;
    }

    if (char === "{" && template[offset + 1] === "{") {
      const rest = template.slice(offset);
      const match = CONSTRUCTS.map((pattern) => pattern.exec(rest)).find(Boolean);
      if (!match) {
        return describe(
          lineStarts,
          offset,
          2,
          `Malformed variable: ${snippet(template, offset)} (expected {{name}} or {{name as "format"}})`,
        );
      }
      offset += match[0].length;
      continue;
    }

    if (char === "}" && template[offset + 1] === "}") {
      return describe(
        lineStarts,
        offset,
        2,
        "Malformed variable: }} closes a variable that was never opened",
      );
    }

    offset++;
  }

  return null;
}

/**
 * Finds the stretches markdown-it reads as code before it ever looks for a
 * template construct: fenced blocks and indented blocks.
 *
 * An indented block starts at a line indented by four columns or a tab when
 * that line begins a block (first line of the document, or after a blank
 * line), and runs until a non-blank line that is not indented.
 *
 * @param template - TemplateMark source
 * @returns the blocks as half-open [start, end) offsets, in order
 */
function findCodeBlocks(template: string): Array<[number, number]> {
  const lines = template.split("\n");
  const blocks: Array<[number, number]> = [];
  const starts = findLineStarts(template);
  const endOf = (index: number): number => starts[index] + lines[index].length;

  let index = 0;
  while (index < lines.length) {
    const fence = FENCE.exec(lines[index]);
    if (fence) {
      // The block ends at the closing fence, or at the end of the document.
      let end = lines.length - 1;
      for (let scan = index + 1; scan < lines.length; scan++) {
        const closing = FENCE.exec(lines[scan]);
        if (closing && closing[1][0] === fence[1][0] && closing[1].length >= fence[1].length) {
          end = scan;
          break;
        }
      }
      blocks.push([starts[index], endOf(end)]);
      index = end + 1;
      continue;
    }

    const blankBefore = index === 0 || lines[index - 1].trim() === "";
    if (blankBefore && INDENTED.test(lines[index]) && lines[index].trim() !== "") {
      let end = index;
      for (let scan = index + 1; scan < lines.length; scan++) {
        if (lines[scan].trim() === "") continue;
        if (!INDENTED.test(lines[scan])) break;
        end = scan;
      }
      blocks.push([starts[index], endOf(end)]);
      index = end + 1;
      continue;
    }

    index++;
  }

  return blocks;
}

/**
 * Records where each line starts, so an offset can be reported as a line and
 * column.
 *
 * @param template - TemplateMark source
 * @returns the offset of the first character of each line
 */
function findLineStarts(template: string): number[] {
  const starts = [0];
  for (let offset = 0; offset < template.length; offset++) {
    if (template[offset] === "\n") starts.push(offset + 1);
  }
  return starts;
}

/**
 * Builds the finding for a token that starts at `offset` and is `length` long.
 *
 * @param lineStarts - where each line starts
 * @param offset - the token's offset
 * @param length - the token's length
 * @param message - what is wrong
 * @returns the finding, positioned for a template exception
 */
function describe(
  lineStarts: number[],
  offset: number,
  length: number,
  message: string,
): MalformedTemplateSyntax {
  let line = 0;
  while (line + 1 < lineStarts.length && lineStarts[line + 1] <= offset) line++;
  const column = offset - lineStarts[line] + 1;
  return {
    message,
    line: line + 1,
    column,
    endColumn: column + length,
    offset,
  };
}

/**
 * Quotes the text from a `{{` to the end of its line, shortened to keep the
 * error message readable.
 *
 * @param template - TemplateMark source
 * @param offset - offset of the `{{`
 * @returns the quoted text
 */
function snippet(template: string, offset: number): string {
  const lineEnd = template.indexOf("\n", offset);
  const text = (lineEnd === -1 ? template.slice(offset) : template.slice(offset, lineEnd)).trim();
  return text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH)}...` : text;
}

/**
 * The constructor of the exception the template parser throws, so a malformed
 * variable fails exactly like an unknown property: same class, same message
 * shape ("... File text/grammar.tem.md line L column C"), same path to the
 * Problems panel.
 */
type TemplateExceptionConstructor = new (
  message: string,
  fileLocation: {
    start: { line: number; column: number; offset: number };
    end: { line: number; column: number; offset: number };
  },
  fileName?: string,
  fullMessageOverride?: string,
  component?: string,
) => Error;

const TemplateExceptionClass = TemplateException as TemplateExceptionConstructor;

/**
 * Throws for the first malformed variable in the template, and returns when
 * there is none.
 *
 * The exception is the one the template parser itself throws, so the app needs
 * no error handling of its own: the render fails, the message lands in the
 * store's `error`, and the Text step's status line, the footer's problems pill
 * and the help rail's checklist all report it, with the message routed back to
 * the text pane by `errorPane()`.
 *
 * @param template - TemplateMark source
 * @throws TemplateException naming the malformed token and its position
 */
export function assertTemplateSyntax(template: string): void {
  const malformed = findMalformedTemplateSyntax(template);
  if (!malformed) return;
  const { line, column, endColumn, offset, message } = malformed;
  const start = { line, column, offset };
  const end = { line, column: endColumn, offset: offset + (endColumn - column) };
  throw new TemplateExceptionClass(message, { start, end }, "text/grammar.tem.md", undefined, "markdown-template");
}
