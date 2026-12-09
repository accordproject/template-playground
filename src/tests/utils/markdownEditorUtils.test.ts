import { describe, it, expect, vi } from "vitest";
import { Selection } from "monaco-editor";
import { insertMarkdownLinkOrImage } from "../../utils/markdownEditorUtils";

describe("insertMarkdownLinkOrImage", () => {
  it("places the cursor inside the URL parentheses for multiline text", () => {
    const selection = new Selection(1, 1, 2, 24);

    const mockEditor = {
      getModel: vi.fn().mockReturnValue({}),
      getSelection: vi.fn().mockReturnValue(selection),
      executeEdits: vi.fn(),
      setSelection: vi.fn(),
      focus: vi.fn(),
    };

    const selectedText =
      "This is my first line.\nThis is my second line.";

    insertMarkdownLinkOrImage(
      mockEditor as any,
      selectedText,
      false
    );

    expect(mockEditor.executeEdits).toHaveBeenCalled();

    expect(mockEditor.setSelection).toHaveBeenCalledWith(
      new Selection(2, 26, 2, 26)
    );
  });

  it("places the cursor inside the URL parentheses for single-line text", () => {
    const selection = new Selection(1, 5, 1, 10);

    const mockEditor = {
      getModel: vi.fn().mockReturnValue({}),
      getSelection: vi.fn().mockReturnValue(selection),
      executeEdits: vi.fn(),
      setSelection: vi.fn(),
      focus: vi.fn(),
    };

    insertMarkdownLinkOrImage(
      mockEditor as any,
      "Hello",
      false
    );

    expect(mockEditor.executeEdits).toHaveBeenCalled();

    expect(mockEditor.setSelection).toHaveBeenCalledWith(
      new Selection(1, 13, 1, 13)
    );
  });

  it("places the cursor inside the URL parentheses for multiline image text", () => {
    const selection = new Selection(1, 1, 2, 24);

    const mockEditor = {
      getModel: vi.fn().mockReturnValue({}),
      getSelection: vi.fn().mockReturnValue(selection),
      executeEdits: vi.fn(),
      setSelection: vi.fn(),
      focus: vi.fn(),
    };

    const selectedText =
      "This is my first line.\nThis is my second line.";

    insertMarkdownLinkOrImage(
      mockEditor as any,
      selectedText,
      true
    );

    expect(mockEditor.executeEdits).toHaveBeenCalled();

    expect(mockEditor.setSelection).toHaveBeenCalledWith(
      new Selection(2, 26, 2, 26)
    );
  });

  it("places the cursor inside the URL parentheses when no text is selected", () => {
    const selection = new Selection(1, 1, 1, 1);

    const mockEditor = {
      getModel: vi.fn().mockReturnValue({}),
      getSelection: vi.fn().mockReturnValue(selection),
      executeEdits: vi.fn(),
      setSelection: vi.fn(),
      focus: vi.fn(),
    };

    insertMarkdownLinkOrImage(
      mockEditor as any,
      "",
      false
    );

    expect(mockEditor.executeEdits).toHaveBeenCalled();

    expect(mockEditor.setSelection).toHaveBeenCalledWith(
      new Selection(1, 13, 1, 13)
    );
  });
});
