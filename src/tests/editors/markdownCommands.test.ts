import { describe, expect, it, vi } from "vitest";
import { editor as MonacoEditorNS } from "monaco-editor";
import * as markdownTemplate from "@accordproject/markdown-template";
import { createMarkdownCommands } from "../../editors/editorsContainer/markdownCommands";
import { getInclusiveLineRangeFromSelection } from "../../utils/markdownEditorUtils";

interface ParserToken {
  type: string;
  level?: number;
}

interface TemplateNode {
  nodes: TemplateNode[];
}

interface TemplateDocument {
  nodes: TemplateNode[];
}

interface TemplateMarkUtilities {
  templateToTokens: (source: string) => ParserToken[];
  tokensToUntypedTemplateMarkFragment: (
    tokens: ParserToken[]
  ) => TemplateDocument;
}

const templateMarkUtilities = (
  markdownTemplate as unknown as {
    templatemarkutil: TemplateMarkUtilities;
  }
).templatemarkutil;

interface CommandHarness {
  commands: ReturnType<typeof createMarkdownCommands>;
  lines: string[];
}

function createCommandHarness(
  source: string,
  selectedRange?: {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  }
): CommandHarness {
  const lines = source.split(/\r?\n/);
  const endLineNumber = lines.length;
  const model = {
    getLineContent: (lineNumber: number) => lines[lineNumber - 1],
  };
  const selection = selectedRange ?? {
    startLineNumber: 1,
    startColumn: 1,
    endLineNumber,
    endColumn: (lines[endLineNumber - 1] ?? "").length + 1,
  };
  const editorMock = {
    getModel: () => model,
    getSelection: () => selection,
    executeEdits: vi.fn(
      (_source: string, edits: MonacoEditorNS.IIdentifiedSingleEditOperation[]) => {
        for (const edit of edits) {
          lines[edit.range.startLineNumber - 1] = edit.text ?? "";
        }
        return true;
      }
    ),
    focus: vi.fn(),
  };
  const editorRef = {
    current: editorMock as unknown as MonacoEditorNS.IStandaloneCodeEditor,
  };

  return {
    commands: createMarkdownCommands(editorRef),
    lines,
  };
}

function listOpenTokens(source: string): Array<{ type: string; level?: number }> {
  return templateMarkUtilities
    .templateToTokens(source)
    .filter((token) => token.type === "bullet_list_open" || token.type === "ordered_list_open")
    .map((token) => ({ type: token.type, level: token.level }));
}

describe("markdown list commands", () => {
  it.each([
    { source: "-\titem", expected: "item" },
    { source: "  -\titem", expected: "  item" },
    { source: "  -\t", expected: "  " },
  ])("removes a tab-separated unordered marker from $source", ({ source, expected }) => {
    const { commands, lines } = createCommandHarness(source);
    expect(
      templateMarkUtilities
        .templateToTokens(source)
        .some((token) => token.type === "list_item_open")
    ).toBe(true);

    commands.toggleUnorderedList();

    expect(lines).toEqual([expected]);
  });

  it.each(["*", "+"])("normalizes %s item to a hyphen, then removes it on the next click", (marker) => {
    const { commands, lines } = createCommandHarness(`${marker} item`);

    commands.toggleUnorderedList();
    expect(lines).toEqual(["- item"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([{ type: "bullet_list_open", level: 0 }]);

    commands.toggleUnorderedList();
    expect(lines).toEqual(["item"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([]);
  });

  it("normalizes a parenthesis ordered item to period numbering, then removes it", () => {
    const { commands, lines } = createCommandHarness("2) item");

    commands.toggleOrderedList();
    expect(lines).toEqual(["1. item"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([{ type: "ordered_list_open", level: 0 }]);

    commands.toggleOrderedList();
    expect(lines).toEqual(["item"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([]);
  });

  it("replaces list markers when switching between unordered and ordered", () => {
    const unordered = createCommandHarness("+ item");
    unordered.commands.toggleOrderedList();
    expect(unordered.lines).toEqual(["1. item"]);
    expect(listOpenTokens(unordered.lines.join("\n"))).toEqual([
      { type: "ordered_list_open", level: 0 },
    ]);

    const ordered = createCommandHarness("2) item");
    ordered.commands.toggleUnorderedList();
    expect(ordered.lines).toEqual(["- item"]);
    expect(listOpenTokens(ordered.lines.join("\n"))).toEqual([
      { type: "bullet_list_open", level: 0 },
    ]);
  });

  it("normalizes mixed unordered selections without nesting existing lists", () => {
    const { commands, lines } = createCommandHarness("* alpha\n+ beta\nparagraph");

    commands.toggleUnorderedList();
    expect(lines).toEqual(["- alpha", "- beta", "- paragraph"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([
      { type: "bullet_list_open", level: 0 },
    ]);

    commands.toggleUnorderedList();
    expect(lines).toEqual(["alpha", "beta", "paragraph"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([]);
  });

  it("creates and removes an empty unordered item", () => {
    const { commands, lines } = createCommandHarness("*");

    commands.toggleUnorderedList();
    expect(lines).toEqual(["- "]);
    const tokens = templateMarkUtilities.templateToTokens(lines.join("\n"));
    expect(tokens.some((token) => token.type === "list_item_open")).toBe(true);
    expect(
      templateMarkUtilities.tokensToUntypedTemplateMarkFragment(tokens).nodes[0]?.nodes[0]?.nodes[0]?.nodes
    ).toEqual([]);

    commands.toggleUnorderedList();
    expect(lines).toEqual([""]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([]);
  });

  it("creates and removes an empty ordered item", () => {
    const { commands, lines } = createCommandHarness("2)");

    commands.toggleOrderedList();
    expect(lines).toEqual(["1. "]);
    const tokens = templateMarkUtilities.templateToTokens(lines.join("\n"));
    expect(tokens.some((token) => token.type === "list_item_open")).toBe(true);
    expect(
      templateMarkUtilities.tokensToUntypedTemplateMarkFragment(tokens).nodes[0]?.nodes[0]?.nodes[0]?.nodes
    ).toEqual([]);

    commands.toggleOrderedList();
    expect(lines).toEqual([""]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([]);
  });

  it("uses sequential numbering when applying an ordered list to a mixed selection", () => {
    const { commands, lines } = createCommandHarness("2) first\nparagraph");

    commands.toggleOrderedList();
    expect(lines).toEqual(["1. first", "2. paragraph"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([
      { type: "ordered_list_open", level: 0 },
    ]);

    commands.toggleOrderedList();
    expect(lines).toEqual(["first", "paragraph"]);
    expect(listOpenTokens(lines.join("\n"))).toEqual([]);
  });

  it("does not strip a ten-digit prefix that TemplateMark parses as paragraph text", () => {
    const source = "1234567890. item";
    expect(
      templateMarkUtilities
        .templateToTokens(source)
        .some((token) => token.type === "ordered_list_open")
    ).toBe(false);

    const { commands, lines } = createCommandHarness(source);
    commands.toggleOrderedList();
    expect(lines).toEqual(["1. 1234567890. item"]);

    commands.toggleOrderedList();
    expect(lines).toEqual([source]);
  });

  it("excludes a final line when a non-collapsed selection ends at its start", () => {
    const { commands, lines } = createCommandHarness("first\nsecond", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 2,
      endColumn: 1,
    });

    commands.toggleUnorderedList();

    expect(lines).toEqual(["- first", "second"]);
  });

  it("includes the final line when a selection ends after its content", () => {
    const { commands, lines } = createCommandHarness("first\nsecond", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 2,
      endColumn: 7,
    });

    commands.toggleOrderedList();

    expect(lines).toEqual(["1. first", "2. second"]);
  });

  it("uses the current line for a collapsed cursor", () => {
    const { commands, lines } = createCommandHarness("first\nsecond", {
      startLineNumber: 2,
      startColumn: 1,
      endLineNumber: 2,
      endColumn: 1,
    });

    commands.toggleUnorderedList();

    expect(lines).toEqual(["first", "- second"]);
  });
});

describe("inclusive line range conversion", () => {
  it("returns zero-based inclusive lines for Monaco end-exclusive selections", () => {
    expect(
      getInclusiveLineRangeFromSelection({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 2,
        endColumn: 1,
      })
    ).toEqual({ startLine: 0, endLine: 0 });

    expect(
      getInclusiveLineRangeFromSelection({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 2,
        endColumn: 7,
      })
    ).toEqual({ startLine: 0, endLine: 1 });

    expect(
      getInclusiveLineRangeFromSelection({
        startLineNumber: 2,
        startColumn: 1,
        endLineNumber: 2,
        endColumn: 1,
      })
    ).toEqual({ startLine: 1, endLine: 1 });
  });
});
