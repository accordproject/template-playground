import { describe, it, expect, beforeEach } from "vitest";
import useAppStore from "../../store/store";
import useDesignV2Store from "../../store/designV2Store";
import { AGENT_INSTRUCTIONS } from "../../agent-context";
import { playgroundTools, readDraft } from "../../webmcp/tools";

const tool = (name: string) => {
  const found = playgroundTools.find((t) => t.name === name);
  if (!found) throw new Error(`no tool ${name}`);
  return found;
};
const run = (name: string) => tool(name).execute({}, { signal: new AbortController().signal });

const SOURCES = {
  sampleName: "Late Delivery",
  templateMarkdown: "Hello {{name}}.",
  editorValue: "Hello {{name}}.",
  modelCto: "namespace hello@1.0.0\n@template concept Hello { o String name }",
  editorModelCto: "namespace hello@1.0.0\n@template concept Hello { o String name }",
  data: '{"$class":"hello@1.0.0.Hello","name":"Ada"}',
  editorAgreementData: '{"$class":"hello@1.0.0.Hello","name":"Ada"}',
  logicTs: "",
  editorLogicTs: "",
  requestJson: '{"$class":"hello@1.0.0.Request"}',
  executionState: '{"count":1}',
  error: undefined,
  compilationErrors: [],
};

describe("playground WebMCP tools", () => {
  beforeEach(() => {
    useAppStore.setState(SOURCES);
    useDesignV2Store.setState({ view: 2 });
  });

  it("uses distinct snake_case names that agent APIs accept", () => {
    const names = playgroundTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^playground_[a-z_]+$/);
  });

  it("marks every tool in this slice read-only", () => {
    for (const t of playgroundTools) expect(t.annotations?.readOnlyHint).toBe(true);
  });

  it("returns only JSON-serialisable values", async () => {
    for (const t of playgroundTools) {
      const result = await run(t.name);
      expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    }
  });

  describe("playground_get_draft", () => {
    it("returns the committed sources, the request, the state and the step", async () => {
      await expect(run("playground_get_draft")).resolves.toEqual({
        name: "Late Delivery",
        text: SOURCES.templateMarkdown,
        model: SOURCES.modelCto,
        data: SOURCES.data,
        logic: "",
        request: SOURCES.requestJson,
        state: '{"count":1}',
        pendingEdits: [],
        step: "text",
        renderError: null,
        logicErrors: [],
      });
    });

    it("names the panels whose editor has typing not yet committed", () => {
      useAppStore.setState({ editorValue: "Hello {{name}}!", editorLogicTs: "export {}" });
      expect(readDraft().pendingEdits).toEqual(["text", "logic"]);
    });

    it("reports why the draft does not render and the logic diagnostics", () => {
      useAppStore.setState({
        error: "Unknown variable 'nmae'",
        compilationErrors: [{ message: "';' expected", line: 3, column: 7, length: 1 }],
      });
      const draft = readDraft();
      expect(draft.renderError).toBe("Unknown variable 'nmae'");
      expect(draft.logicErrors).toEqual([{ message: "';' expected", line: 3, column: 7 }]);
    });

    it("reports the welcome view by name", () => {
      useDesignV2Store.setState({ view: "welcome" });
      expect(readDraft().step).toBe("welcome");
    });

    it("does not change the store", async () => {
      const before = useAppStore.getState();
      await run("playground_get_draft");
      expect(useAppStore.getState()).toBe(before);
    });
  });

  describe("playground_get_guide", () => {
    it("returns the same AGENTS.md text the folder export writes, and the file each field maps to", async () => {
      const result = (await run("playground_get_guide")) as { guide: string; draftFields: Record<string, string> };
      expect(result.guide).toBe(AGENT_INSTRUCTIONS);
      expect(Object.keys(result.draftFields)).toEqual(["text", "model", "data", "logic", "request"]);
    });
  });
});
