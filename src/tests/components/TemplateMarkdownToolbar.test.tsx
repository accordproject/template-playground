import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TemplateMarkdownToolbar } from "../../components/TemplateMarkdownToolbar";

const toolbarMock = vi.hoisted(() => ({
  formattingState: {
    heading1: "unavailable",
    heading2: "unavailable",
    heading3: "unavailable",
    unorderedList: "unavailable",
    orderedList: "unavailable",
  },
  commands: {
    toggleBold: vi.fn(),
    toggleItalic: vi.fn(),
    insertLink: vi.fn(),
    toggleHeading1: vi.fn(),
    toggleHeading2: vi.fn(),
    toggleHeading3: vi.fn(),
    toggleUnorderedList: vi.fn(),
    toggleOrderedList: vi.fn(),
    insertImage: vi.fn(),
  },
}));

vi.mock("../../contexts/MarkdownEditorContext", () => ({
  useMarkdownEditorContext: () => ({
    commands: toolbarMock.commands,
    formattingState: toolbarMock.formattingState,
    setCommands: vi.fn(),
    setFormattingState: vi.fn(),
  }),
}));

const formattingButtons = [
  { label: "Heading 1", stateKey: "heading1" },
  { label: "Heading 2", stateKey: "heading2" },
  { label: "Heading 3", stateKey: "heading3" },
  { label: "Unordered list", stateKey: "unorderedList" },
  { label: "Ordered list", stateKey: "orderedList" },
] as const;

describe("TemplateMarkdownToolbar", () => {
  beforeEach(() => {
    toolbarMock.formattingState = {
      heading1: "active",
      heading2: "inactive",
      heading3: "mixed",
      unorderedList: "unavailable",
      orderedList: "mixed",
    };
    vi.clearAllMocks();
  });

  it("maps formatting states to data attributes and pressed semantics", () => {
    render(<TemplateMarkdownToolbar />);

    for (const { label, stateKey } of formattingButtons) {
      const state = toolbarMock.formattingState[stateKey];
      const button = screen.getByRole("button", { name: label });

      expect(button).toHaveAttribute("data-format-state", state);
      if (state === "unavailable") {
        expect(button).not.toHaveAttribute("aria-pressed");
        expect(button).toBeEnabled();
      } else {
        expect(button).toHaveAttribute(
          "aria-pressed",
          state === "mixed" ? "mixed" : String(state === "active")
        );
      }
    }
  });

  it("preserves all existing formatting and insertion command handlers", () => {
    render(<TemplateMarkdownToolbar />);

    const buttons = [
      ["Bold", toolbarMock.commands.toggleBold],
      ["Italic", toolbarMock.commands.toggleItalic],
      ["Heading 1", toolbarMock.commands.toggleHeading1],
      ["Heading 2", toolbarMock.commands.toggleHeading2],
      ["Heading 3", toolbarMock.commands.toggleHeading3],
      ["Unordered list", toolbarMock.commands.toggleUnorderedList],
      ["Ordered list", toolbarMock.commands.toggleOrderedList],
      ["Insert link", toolbarMock.commands.insertLink],
      ["Insert image", toolbarMock.commands.insertImage],
    ] as const;

    for (const [label, command] of buttons) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(command).toHaveBeenCalledOnce();
    }

    for (const label of ["Bold", "Italic", "Insert link", "Insert image"]) {
      const button = screen.getByRole("button", { name: label });
      expect(button).not.toHaveAttribute("data-format-state");
      expect(button).not.toHaveAttribute("aria-pressed");
    }
  });
});
