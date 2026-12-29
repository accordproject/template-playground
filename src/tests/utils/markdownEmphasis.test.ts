import { describe, expect, it, vi } from "vitest";
import type { editor, IPosition, IRange } from "monaco-editor";
import { applyWrappedEdit } from "../../utils/markdownEditorUtils";

/** Only the Monaco editing boundary is faked; run the real toolbar helper. */
const selectedEditor = (selected: string, prefix = "", suffix = "") => {
  let value = prefix + selected + suffix;
  const lineStarts = () => [0, ...Array.from(value.matchAll(/\r\n|\r|\n/g), (match) => match.index + match[0].length)];
  const offsetAt = ({ lineNumber, column }: IPosition) => lineStarts()[lineNumber - 1] + column - 1;
  const positionAt = (offset: number) => {
    const starts = lineStarts();
    const line = starts.findIndex((start, index) => start <= offset && (starts[index + 1] ?? Infinity) > offset);
    return { lineNumber: line + 1, column: offset - starts[line] + 1 };
  };
  const start = positionAt(prefix.length);
  const end = positionAt(prefix.length + selected.length);
  const selection: IRange = {
    startLineNumber: start.lineNumber, startColumn: start.column,
    endLineNumber: end.lineNumber, endColumn: end.column,
  };
  const rangeStart = (range: IRange) => offsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
  const rangeEnd = (range: IRange) => offsetAt({ lineNumber: range.endLineNumber, column: range.endColumn });
  const executeEdits = vi.fn((_source: string, edits: editor.IIdentifiedSingleEditOperation[]) => {
    for (const edit of edits) value = value.slice(0, rangeStart(edit.range)) + (edit.text ?? "") + value.slice(rangeEnd(edit.range));
    return true;
  });
  const instance = {
    getModel: () => ({
      getValueInRange: (range: IRange) => value.slice(rangeStart(range), rangeEnd(range)),
      getLineContent: (line: number) => value.split(/\r\n|\r|\n/)[line - 1],
      getOffsetAt: offsetAt,
      getPositionAt: positionAt,
    }),
    getSelection: () => selection,
    executeEdits,
    focus: vi.fn(),
  } as unknown as editor.IStandaloneCodeEditor;
  return { instance, executeEdits, text: () => value };
};

describe.each(["**", "*"])("emphasis with %s", (marker) => {
  it.each([
    ["Payment due ", "", "", `${marker}Payment due${marker} `],
    [" Payment due", "", "", ` ${marker}Payment due${marker}`],
    [" Payment due ", "", "", ` ${marker}Payment due${marker} `],
    ["\tPayment due\t", "Terms: ", " now", `Terms: \t${marker}Payment due${marker}\t now`],
    ["\u00a0Payment due\u00a0", "", "", `\u00a0${marker}Payment due${marker}\u00a0`],
    [" Payment due\r\n ", "First line\r\n", "Next line", `First line\r\n ${marker}Payment due${marker}\r\n Next line`],
    [" Payment due ", "😀 ", "today", `😀  ${marker}Payment due${marker} today`],
    ["Payment due", "", "", `${marker}Payment due${marker}`],
  ])("preserves the text around selection %j", (selected, prefix, suffix, expected) => {
    const test = selectedEditor(selected, prefix, suffix);
    applyWrappedEdit(test.instance, marker);
    expect(test.text()).toBe(expected);
    expect(test.executeEdits).toHaveBeenCalledTimes(1);
  });

  it.each([" ", "\t", " \r\n "])("leaves whitespace-only selection %j unchanged", (selected) => {
    const test = selectedEditor(selected);
    applyWrappedEdit(test.instance, marker);
    expect(test.text()).toBe(selected);
    expect(test.executeEdits).not.toHaveBeenCalled();
  });

  it("can remove selected markers surrounded by whitespace", () => {
    const test = selectedEditor(` ${marker}Payment due${marker} `);
    applyWrappedEdit(test.instance, marker);
    expect(test.text()).toBe(" Payment due ");
  });

  it("still removes markers just outside the selected text", () => {
    const test = selectedEditor("Payment due", marker, marker);
    applyWrappedEdit(test.instance, marker);
    expect(test.text()).toBe("Payment due");
  });

  it("keeps the existing collapsed-selection behavior", () => {
    const test = selectedEditor("");
    applyWrappedEdit(test.instance, marker);
    expect(test.text()).toBe(marker + marker);
  });
});

it("does not change whitespace handling for other wrapping delimiters", () => {
  const test = selectedEditor(" code ");
  applyWrappedEdit(test.instance, "`");
  expect(test.text()).toBe("` code `");
});
