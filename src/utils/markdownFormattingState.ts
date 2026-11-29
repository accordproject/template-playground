import * as markdownTemplate from "@accordproject/markdown-template";

export type FormattingStatus = "active" | "inactive" | "mixed" | "unavailable";

export interface FormattingState {
  heading1: FormattingStatus;
  heading2: FormattingStatus;
  heading3: FormattingStatus;
  unorderedList: FormattingStatus;
  orderedList: FormattingStatus;
}

export interface SelectedLineRange {
  startLine: number;
  endLine: number;
}

interface ParserToken {
  type: string;
  tag?: string;
  markup?: string;
  map?: unknown;
}

interface TemplateMarkUtilities {
  templateToTokens: (source: string) => unknown[];
}

type ListType = "unordered" | "ordered";

interface ListFrame {
  type: ListType;
  map?: [number, number];
  inBlockquote: boolean;
}

const templateMarkUtilities = (
  markdownTemplate as unknown as {
    templatemarkutil: TemplateMarkUtilities;
  }
).templatemarkutil;

const UNAVAILABLE_STATE: FormattingState = {
  heading1: "unavailable",
  heading2: "unavailable",
  heading3: "unavailable",
  unorderedList: "unavailable",
  orderedList: "unavailable",
};

function isParserToken(value: unknown): value is ParserToken {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string"
  );
}

function getLineMap(token: ParserToken): [number, number] | undefined {
  if (!Array.isArray(token.map) || token.map.length < 2) return undefined;

  const start: unknown = token.map[0];
  const end: unknown = token.map[1];
  if (
    typeof start !== "number" ||
    typeof end !== "number" ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start
  ) {
    return undefined;
  }

  return [start, end];
}

function markMapLines(
  target: Set<number>,
  map: [number, number] | undefined
): void {
  if (!map) return;
  for (let line = map[0]; line < map[1]; line += 1) {
    target.add(line);
  }
}

function statusForLines(
  selectedLines: number[],
  activeLines: Set<number>
): FormattingStatus {
  const activeCount = selectedLines.filter((line) => activeLines.has(line)).length;
  if (activeCount === selectedLines.length) return "active";
  if (activeCount === 0) return "inactive";
  return "mixed";
}

function getTokenTag(token: ParserToken): string | undefined {
  return typeof token.tag === "string" ? token.tag : undefined;
}

function getTokenMarkup(token: ParserToken): string | undefined {
  return typeof token.markup === "string" ? token.markup : undefined;
}

function isAtxHeading(token: ParserToken, level: number): boolean {
  return (
    token.type === "heading_open" &&
    getTokenTag(token) === `h${level}` &&
    getTokenMarkup(token) === "#".repeat(level)
  );
}

export function getFormattingState(
  source: string,
  selectedLines: SelectedLineRange
): FormattingState {
  const lineCount = source.split(/\r\n|\n/).length;
  if (
    !Number.isInteger(selectedLines.startLine) ||
    !Number.isInteger(selectedLines.endLine) ||
    selectedLines.startLine < 0 ||
    selectedLines.endLine < selectedLines.startLine ||
    selectedLines.endLine >= lineCount ||
    /\r(?!\n)/.test(source)
  ) {
    return { ...UNAVAILABLE_STATE };
  }

  const tokens = templateMarkUtilities
    .templateToTokens(source)
    .filter(isParserToken);
  const selectedLineNumbers = Array.from(
    { length: selectedLines.endLine - selectedLines.startLine + 1 },
    (_, index) => selectedLines.startLine + index
  );

  const headingLines: Record<1 | 2 | 3, Set<number>> = {
    1: new Set<number>(),
    2: new Set<number>(),
    3: new Set<number>(),
  };
  const unavailableHeadingLines: Record<1 | 2 | 3, Set<number>> = {
    1: new Set<number>(),
    2: new Set<number>(),
    3: new Set<number>(),
  };
  const unorderedLines = new Set<number>();
  const orderedLines = new Set<number>();
  const unavailableLines = new Set<number>();
  const listStack: ListFrame[] = [];
  let blockquoteDepth = 0;
  let unlocatedUnsupportedHeading = false;

  for (const token of tokens) {
    if (token.type === "blockquote_open") {
      blockquoteDepth += 1;
      continue;
    }

    if (token.type === "blockquote_close") {
      blockquoteDepth = Math.max(0, blockquoteDepth - 1);
      continue;
    }

    if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
      const map = getLineMap(token);
      const frame: ListFrame = {
        type: token.type === "bullet_list_open" ? "unordered" : "ordered",
        map,
        inBlockquote: blockquoteDepth > 0,
      };
      listStack.push(frame);
      if (frame.inBlockquote) markMapLines(unavailableLines, map);
      continue;
    }

    if (token.type === "bullet_list_close" || token.type === "ordered_list_close") {
      listStack.pop();
      continue;
    }

    if (token.type === "heading_open") {
      const map = getLineMap(token);
      const tag = getTokenTag(token);
      const markup = getTokenMarkup(token);

      if (markup === "=" || markup === "-") {
        if (map) {
          markMapLines(unavailableLines, map);
        } else {
          unlocatedUnsupportedHeading = true;
        }
        continue;
      }

      if (blockquoteDepth > 0) {
        markMapLines(unavailableLines, map);
        continue;
      }

      if (!map || map[1] <= map[0]) continue;
      const line = map[0];
      if (listStack.length > 0) {
        if (isAtxHeading(token, 1)) unavailableHeadingLines[1].add(line);
        if (isAtxHeading(token, 2)) unavailableHeadingLines[2].add(line);
        if (isAtxHeading(token, 3)) unavailableHeadingLines[3].add(line);
        continue;
      }

      if (tag === "h1" && isAtxHeading(token, 1)) headingLines[1].add(line);
      if (tag === "h2" && isAtxHeading(token, 2)) headingLines[2].add(line);
      if (tag === "h3" && isAtxHeading(token, 3)) headingLines[3].add(line);
      continue;
    }

    if (token.type === "list_item_open") {
      const map = getLineMap(token);
      const currentList = listStack[listStack.length - 1];
      if (!map || !currentList) {
        if (currentList?.map) markMapLines(unavailableLines, currentList.map);
        continue;
      }

      if (blockquoteDepth > 0 || currentList.inBlockquote) {
        markMapLines(unavailableLines, map);
        continue;
      }

      const markerLine = map[0];
      if (currentList.type === "unordered") {
        unorderedLines.add(markerLine);
        orderedLines.delete(markerLine);
      } else {
        orderedLines.add(markerLine);
        unorderedLines.delete(markerLine);
      }
      continue;
    }
  }

  if (
    unlocatedUnsupportedHeading ||
    selectedLineNumbers.some((line) => unavailableLines.has(line))
  ) {
    return { ...UNAVAILABLE_STATE };
  }

  return {
    heading1: selectedLineNumbers.some((line) => unavailableHeadingLines[1].has(line))
      ? "unavailable"
      : statusForLines(selectedLineNumbers, headingLines[1]),
    heading2: selectedLineNumbers.some((line) => unavailableHeadingLines[2].has(line))
      ? "unavailable"
      : statusForLines(selectedLineNumbers, headingLines[2]),
    heading3: selectedLineNumbers.some((line) => unavailableHeadingLines[3].has(line))
      ? "unavailable"
      : statusForLines(selectedLineNumbers, headingLines[3]),
    unorderedList: statusForLines(selectedLineNumbers, unorderedLines),
    orderedList: statusForLines(selectedLineNumbers, orderedLines),
  };
}
