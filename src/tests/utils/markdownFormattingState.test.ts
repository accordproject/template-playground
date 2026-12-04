import { describe, expect, it } from "vitest";
import * as markdownTemplate from "@accordproject/markdown-template";
import * as formattingStateModule from "../../utils/markdownFormattingState";

type FormattingStatus = "active" | "inactive" | "mixed" | "unavailable";

interface FormattingState {
  heading1: FormattingStatus;
  heading2: FormattingStatus;
  heading3: FormattingStatus;
  unorderedList: FormattingStatus;
  orderedList: FormattingStatus;
}

interface ParserToken {
  type: string;
  tag?: string;
  markup?: string;
  map?: number[];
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

const parse = (source: string): ParserToken[] =>
  templateMarkUtilities.templateToTokens(source);

const stateAt = (source: string, line: number): FormattingState =>
  getFormattingState(source, { startLine: line, endLine: line });

const allUnavailable: FormattingState = {
  heading1: "unavailable",
  heading2: "unavailable",
  heading3: "unavailable",
  unorderedList: "unavailable",
  orderedList: "unavailable",
};

const allInactive: FormattingState = {
  heading1: "inactive",
  heading2: "inactive",
  heading3: "inactive",
  unorderedList: "inactive",
  orderedList: "inactive",
};

const getFormattingState = (
  formattingStateModule as unknown as {
    getFormattingState: (
      source: string,
      selectedLines: { startLine: number; endLine: number }
    ) => FormattingState;
  }
).getFormattingState;

describe("getFormattingState", () => {
  describe("ATX headings", () => {
    it.each([
      { source: "# H1", line: 0, state: "heading1" },
      { source: "## H2", line: 0, state: "heading2" },
      { source: "### H3", line: 0, state: "heading3" },
    ] as const)("classifies $source", ({ source, line, state }) => {
      const heading = parse(source).find((token) => token.type === "heading_open");
      expect(heading?.tag).toBe(state.replace("heading", "h"));
      expect(heading?.markup).toBe("#".repeat(Number(state.slice(-1))));
      expect(stateAt(source, line)).toEqual({
        ...allInactive,
        [state]: "active",
      });
    });

    it.each([
      {
        source: "- # Heading",
        line: 0,
        state: "heading1",
        listState: "unorderedList",
        listToken: "bullet_list_open",
      },
      {
        source: "* ## Heading",
        line: 0,
        state: "heading2",
        listState: "unorderedList",
        listToken: "bullet_list_open",
      },
      {
        source: "1. ### Heading",
        line: 0,
        state: "heading3",
        listState: "orderedList",
        listToken: "ordered_list_open",
      },
      {
        source: "- parent\n  1. ## Nested heading",
        line: 1,
        state: "heading2",
        listState: "orderedList",
        listToken: "ordered_list_open",
      },
      {
        source: "1. parent\n   - ### Nested heading",
        line: 1,
        state: "heading3",
        listState: "unorderedList",
        listToken: "bullet_list_open",
      },
    ] as const)(
      "marks $state unavailable inside a list while preserving its type for $source",
      ({ source, line, state, listState, listToken }) => {
        expect(
          parse(source).some(
            (token) => token.type === listToken && token.map?.[0] === line
          )
        ).toBe(true);
        expect(stateAt(source, line)).toEqual({
          ...allInactive,
          [state]: "unavailable",
          [listState]: "active",
        });
      }
    );

    it("keeps the affected heading unavailable in mixed selections while aggregating list state", () => {
      const source = "- # Nested\n# Normal\nplain";
      expect(getFormattingState(source, { startLine: 0, endLine: 1 })).toEqual({
        ...allInactive,
        heading1: "unavailable",
        unorderedList: "mixed",
      });
    });

    it("does not classify H4 as H1, H2, or H3", () => {
      const source = "#### H4";
      expect(parse(source).some((token) => token.type === "heading_open" && token.tag === "h4")).toBe(true);
      expect(stateAt(source, 0)).toEqual(allInactive);
    });

    it.each([
      {
        source: "```markdown\n# inside fence\n```",
        line: 1,
        codeToken: "fence",
      },
      {
        source: "    # inside indented code",
        line: 0,
        codeToken: "code_block",
      },
    ])("does not classify heading-like code: $source", ({ source, line, codeToken }) => {
      expect(parse(source).some((token) => token.type === codeToken)).toBe(true);
      expect(parse(source).some((token) => token.type === "heading_open")).toBe(false);
      expect(stateAt(source, line)).toEqual(allInactive);
    });
  });

  describe("lists", () => {
    it.each(["-", "*", "+"])("classifies %s as an unordered list marker", (marker) => {
      const source = `${marker} item`;
      expect(parse(source).some((token) => token.type === "bullet_list_open")).toBe(true);
      expect(stateAt(source, 0)).toEqual({
        ...allInactive,
        unorderedList: "active",
      });
    });

    it.each(["1. item", "2) item"])("classifies %s as an ordered list marker", (source) => {
      expect(parse(source).some((token) => token.type === "ordered_list_open")).toBe(true);
      expect(stateAt(source, 0)).toEqual({
        ...allInactive,
        orderedList: "active",
      });
    });

    it("does not classify a ten-digit ordered prefix as a list", () => {
      const source = "1234567890. item";
      expect(parse(source).some((token) => token.type === "ordered_list_open")).toBe(false);
      expect(stateAt(source, 0)).toEqual(allInactive);
    });

    it.each([
      { source: "-", markerType: "bullet_list_open" },
      { source: "2)", markerType: "ordered_list_open" },
    ])("classifies an empty list item: $source", ({ source, markerType }) => {
      const tokens = parse(source);
      expect(tokens.some((token) => token.type === markerType)).toBe(true);

      const ast = templateMarkUtilities.tokensToUntypedTemplateMarkFragment(tokens);
      expect(ast.nodes[0]?.nodes[0]?.nodes[0]?.nodes).toEqual([]);

      expect(stateAt(source, 0)).toEqual({
        ...allInactive,
        [markerType === "bullet_list_open" ? "unorderedList" : "orderedList"]: "active",
      });
    });

    it("classifies nested lists by the innermost list type on each item line", () => {
      const source = "- parent\n  - child\n  1. nested ordered";
      const tokens = parse(source);
      expect(tokens.some((token) => token.type === "bullet_list_open" && token.level === 2)).toBe(true);
      expect(tokens.some((token) => token.type === "ordered_list_open" && token.map?.[0] === 2)).toBe(true);

      expect(stateAt(source, 0).unorderedList).toBe("active");
      expect(stateAt(source, 1).unorderedList).toBe("active");
      expect(stateAt(source, 2)).toEqual({
        ...allInactive,
        orderedList: "active",
      });
    });

    it("does not treat an ordinary blank line inside a list range as a list item", () => {
      const source = "- first\n\n- second";
      const tokens = parse(source);
      expect(tokens.some((token) => token.type === "bullet_list_open" && token.map?.[0] === 0 && token.map?.[1] === 3)).toBe(true);
      expect(tokens.some((token) => token.type === "list_item_open" && token.map?.[0] === 1)).toBe(false);
      expect(stateAt(source, 1).unorderedList).toBe("inactive");
    });

    it("does not classify a continuation line as a new list item", () => {
      const source = "- first\n  continuation\n- second";
      const tokens = parse(source);
      expect(tokens.some((token) => token.type === "list_item_open" && token.map?.[0] === 0 && token.map?.[1] === 2)).toBe(true);
      expect(tokens.some((token) => token.type === "list_item_open" && token.map?.[0] === 1)).toBe(false);
      expect(stateAt(source, 1).unorderedList).toBe("inactive");
      expect(getFormattingState(source, { startLine: 0, endLine: 1 }).unorderedList).toBe("mixed");
    });
  });

  describe("unsupported syntax", () => {
    it.each([
      { source: "> # quoted heading", endLine: 0 },
      { source: "> - quoted bullet", endLine: 0 },
      { source: "> 2) quoted ordered item", endLine: 0 },
      { source: "Title\n=======", endLine: 1 },
      { source: "Title\n-------", endLine: 1 },
    ])("returns unavailable for $source", ({ source, endLine }) => {
      expect(getFormattingState(source, { startLine: 0, endLine })).toEqual(allUnavailable);
    });

    it("verifies setext headings are parsed as headings but remain unavailable to this feature", () => {
      const tokens = parse("Title\n=======");
      expect(tokens.some((token) => token.type === "heading_open" && token.tag === "h1" && token.markup === "=")).toBe(true);
      expect(getFormattingState("Title\n=======", { startLine: 0, endLine: 1 })).toEqual(allUnavailable);
    });
  });

  describe("selection aggregation", () => {
    it("returns mixed states across headings, paragraphs, lists, and blank lines", () => {
      const source = "# H1\nparagraph\n- item\n\n## H2\n1. ordered";
      const tokens = parse(source);
      expect(tokens.some((token) => token.type === "heading_open" && token.tag === "h1")).toBe(true);
      expect(tokens.some((token) => token.type === "bullet_list_open")).toBe(true);
      expect(tokens.some((token) => token.type === "ordered_list_open")).toBe(true);

      expect(getFormattingState(source, { startLine: 0, endLine: 5 })).toEqual({
        heading1: "mixed",
        heading2: "mixed",
        heading3: "inactive",
        unorderedList: "mixed",
        orderedList: "mixed",
      });
    });

    it("classifies a cursor using the same zero-based line as start and end", () => {
      const source = "# H1\n- item\n1. ordered";
      expect(stateAt(source, 0)).toEqual({
        ...allInactive,
        heading1: "active",
      });
      expect(stateAt(source, 1)).toEqual({
        ...allInactive,
        unorderedList: "active",
      });
      expect(stateAt(source, 2)).toEqual({
        ...allInactive,
        orderedList: "active",
      });
    });
  });
});
