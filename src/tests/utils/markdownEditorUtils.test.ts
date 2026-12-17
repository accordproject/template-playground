import { describe, it, expect, vi } from "vitest";
import type { editor as MonacoEditorNS } from "monaco-editor";
import { applyLinePrefixToggle } from "../../utils/markdownEditorUtils";

function createMockEditor(lines: string[]) {
  const executedEdits: MonacoEditorNS.IIdentifiedSingleEditOperation[] = [];
  const mockEditor = {
    getModel: () => ({
      getLineContent: (lineNumber: number) => lines[lineNumber - 1],
    }),
    getSelection: () => ({
      startLineNumber: 1,
      endLineNumber: lines.length,
    }),
    executeEdits: vi.fn(
      (_source: string, edits: MonacoEditorNS.IIdentifiedSingleEditOperation[]) => {
        executedEdits.push(...edits);
      }
    ),
    focus: vi.fn(),
  };

  return {
    editor: mockEditor as unknown as MonacoEditorNS.IStandaloneCodeEditor,
    executedEdits,
  };
}

describe("applyLinePrefixToggle", () => {
  it("does not double-prefix existing '- ' lines in a mixed selection", () => {
    const { editor, executedEdits } = createMockEditor([
      "- First item",
      "Second item",
    ]);

    applyLinePrefixToggle(editor, "-", ["1."]);

    expect(executedEdits.map((e) => e.text)).toEqual([
      "- First item",
      "- Second item",
    ]);
  });

  it("strips numbered prefixes (including > 1) and preserves existing '- ' lines", () => {
    const { editor, executedEdits } = createMockEditor([
      "- First item",
      "2. Second item",
      "Third item",
    ]);

    applyLinePrefixToggle(editor, "-", ["1."]);

    expect(executedEdits.map((e) => e.text)).toEqual([
      "- First item",
      "- Second item",
      "- Third item",
    ]);
  });

  it("preserves leading indentation on mixed unordered list selections", () => {
    const { editor, executedEdits } = createMockEditor([
      "  - Nested item",
      "  Plain item",
    ]);

    applyLinePrefixToggle(editor, "-", ["1."]);

    expect(executedEdits.map((e) => e.text)).toEqual([
      "  - Nested item",
      "  - Plain item",
    ]);
  });

  it("toggles off '- ' when all selected lines already start with '- '", () => {
    const { editor, executedEdits } = createMockEditor([
      "- First item",
      "- Second item",
    ]);

    applyLinePrefixToggle(editor, "-", ["1."]);

    expect(executedEdits.map((e) => e.text)).toEqual([
      "First item",
      "Second item",
    ]);
  });

  it("strips extra spaces after '1.' when toggling unordered list on numbered items", () => {
    const { editor, executedEdits } = createMockEditor([
      "1.  First item",
      "2.  Second item",
    ]);

    applyLinePrefixToggle(editor, "-", ["1."]);

    expect(executedEdits.map((e) => e.text)).toEqual([
      "- First item",
      "- Second item",
    ]);
  });

  it("preserves existing heading prefixes on mixed heading selections", () => {
    const { editor, executedEdits } = createMockEditor([
      "# Heading",
      "Body text",
    ]);

    applyLinePrefixToggle(editor, "#", ["##", "###"]);

    expect(executedEdits.map((e) => e.text)).toEqual([
      "# Heading",
      "# Body text",
    ]);
  });
});

