import { describe, expect, it } from "vitest";
import type { editor as MonacoEditorNS } from "monaco-editor";
import { applyWrappedEdit } from "../../utils/markdownEditorUtils";

/**
 * A one-line stand-in for a Monaco editor: it holds the text and a
 * selection and applies the single edit applyWrappedEdit makes.
 */
const createEditor = (line: string, selected: string, occurrence = 0) => {
  let start = -1;
  for (let i = 0; i <= occurrence; i += 1) start = line.indexOf(selected, start + 1);
  if (start === -1) throw new Error(`"${selected}" not found in "${line}"`);

  let text = line;
  const selection = {
    startLineNumber: 1,
    startColumn: start + 1,
    endLineNumber: 1,
    endColumn: start + 1 + selected.length,
  };
  const model = {
    getValueInRange: (range: typeof selection) =>
      text.slice(range.startColumn - 1, range.endColumn - 1),
    getLineContent: () => text,
  };
  const editor = {
    getModel: () => model,
    getSelection: () => selection,
    focus: () => undefined,
    executeEdits: (_source: string, edits: { range: typeof selection; text: string }[]) => {
      const [{ range, text: insert }] = edits;
      text = text.slice(0, range.startColumn - 1) + insert + text.slice(range.endColumn - 1);
      return true;
    },
  };
  return {
    editor: editor as unknown as MonacoEditorNS.IStandaloneCodeEditor,
    text: () => text,
  };
};

const italic = (line: string, selected: string, occurrence?: number) => {
  const { editor, text } = createEditor(line, selected, occurrence);
  applyWrappedEdit(editor, "*");
  return text();
};

const bold = (line: string, selected: string, occurrence?: number) => {
  const { editor, text } = createEditor(line, selected, occurrence);
  applyWrappedEdit(editor, "**");
  return text();
};

describe("applyWrappedEdit — italic on bold text", () => {
  it("makes bold text bold + italic when only the inner text is selected", () => {
    expect(italic("Pay **ten** dollars", "ten")).toBe("Pay ***ten*** dollars");
  });

  it("makes bold text bold + italic when the bold markers are selected too", () => {
    expect(italic("Pay **ten** dollars", "**ten**")).toBe("Pay ***ten*** dollars");
  });

  it("removes only the italic layer from bold + italic text", () => {
    expect(italic("Pay ***ten*** dollars", "ten")).toBe("Pay **ten** dollars");
    expect(italic("Pay ***ten*** dollars", "***ten***")).toBe("Pay **ten** dollars");
  });

  it("italicises a selection that starts and ends with separate bold words", () => {
    expect(italic("**a** and **b**", "**a** and **b**")).toBe("***a** and **b***");
  });

  it("handles bold text at the very start and end of the line", () => {
    expect(italic("**ten**", "ten")).toBe("***ten***");
    expect(italic("**ten**", "**ten**")).toBe("***ten***");
  });
});

describe("applyWrappedEdit — existing behaviour is unchanged", () => {
  it("italicises plain text", () => {
    expect(italic("Pay ten dollars", "ten")).toBe("Pay *ten* dollars");
  });

  it("toggles italic off", () => {
    expect(italic("Pay *ten* dollars", "ten")).toBe("Pay ten dollars");
    expect(italic("Pay *ten* dollars", "*ten*")).toBe("Pay ten dollars");
  });

  it("toggles bold on and off", () => {
    expect(bold("Pay ten dollars", "ten")).toBe("Pay **ten** dollars");
    expect(bold("Pay **ten** dollars", "ten")).toBe("Pay ten dollars");
    expect(bold("Pay **ten** dollars", "**ten**")).toBe("Pay ten dollars");
  });

  it("adds and removes bold around italic text", () => {
    expect(bold("Pay *ten* dollars", "*ten*")).toBe("Pay ***ten*** dollars");
    expect(bold("Pay ***ten*** dollars", "ten")).toBe("Pay *ten* dollars");
  });

  it("still strips a selection made only of asterisks", () => {
    expect(italic("****", "****")).toBe("**");
  });

  it("only looks at the markers touching the selection", () => {
    expect(italic("**a** and ten", "ten")).toBe("**a** and *ten*");
    expect(italic("ten **ten**", "ten")).toBe("*ten* **ten**");
    expect(italic("ten **ten**", "ten", 1)).toBe("ten ***ten***");
  });
});
