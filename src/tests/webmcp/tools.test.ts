import { describe, it, expect, beforeEach, vi } from "vitest";
import useAppStore, { SourcesChangedError, currentRenderRevision } from "../../store/store";
import useDesignV2Store from "../../store/designV2Store";
import { AGENT_INSTRUCTIONS } from "../../agent-context";
import { getDraft, playgroundTools, readDraft } from "../../webmcp/tools";
import { draftRevision } from "../../webmcp/draftWrites";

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
    // The preview has rendered the current sources.
    useAppStore.setState({ agreementRevision: currentRenderRevision() });
    useDesignV2Store.setState({ view: 2 });
  });

  it("uses distinct snake_case names that agent APIs accept", () => {
    const names = playgroundTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^playground_[a-z_]+$/);
  });

  it("marks every tool read-only except apply_draft, which is consequential", () => {
    for (const t of playgroundTools) {
      if (t.name === "playground_apply_draft") {
        expect(t.annotations).toEqual({ consequentialHint: true, untrustedContentHint: true });
      } else {
        expect(t.annotations?.readOnlyHint).toBe(true);
      }
    }
  });

  it("declares an output schema whose required fields every result has", async () => {
    for (const t of playgroundTools) {
      const result = (await run(t.name)) as Record<string, unknown>;
      // check and apply answer either a result or an error envelope; the call here, with no input, is an error.
      const branches = (t.outputSchema.oneOf as Record<string, unknown>[] | undefined) ?? [t.outputSchema];
      const matches = branches.filter((branch) =>
        ((branch.required as string[] | undefined) ?? []).every((key) => key in result),
      );
      expect(matches.length).toBeGreaterThan(0);
    }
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
        runError: null,
        revision: draftRevision(),
      });
    });

    it("is marked as returning untrusted content, since a shared link can fill the draft", () => {
      expect(tool("playground_get_draft").annotations).toEqual({ readOnlyHint: true, untrustedContentHint: true });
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

    it("keeps run failures out of logicErrors and reports the latest as runError", () => {
      useAppStore.setState({
        compilationErrors: [
          { message: "';' expected", line: 3, column: 7 },
          { message: "Execution Error: Contract must be initialized before triggering." },
        ],
      });
      const draft = readDraft();
      expect(draft.logicErrors).toEqual([{ message: "';' expected", line: 3, column: 7 }]);
      expect(draft.runError).toBe("Contract must be initialized before triggering.");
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

  describe("getDraft", () => {
    const renderWith = (impl: () => Promise<string>) => {
      const renderAgreement = vi.fn(impl);
      useAppStore.setState({ renderAgreement });
      return renderAgreement;
    };

    it("uses the preview's result when it is of the current sources", async () => {
      const renderAgreement = renderWith(() => Promise.resolve(""));
      expect((await getDraft()).renderError).toBeNull();
      expect(renderAgreement).not.toHaveBeenCalled();
    });

    it("renders the draft when an edit has not reached the preview yet", async () => {
      useAppStore.setState({ templateMarkdown: "Hello {{nope}}." });
      renderWith(() => Promise.reject(new Error("Unknown property 'nope'")));
      expect(readDraft().renderError).toBeNull();
      expect((await getDraft()).renderError).toBe("Unknown property 'nope'");
    });

    it("renders the draft again rather than repeat an error that may be of older sources", async () => {
      useAppStore.setState({ error: "Unknown property 'nope'" });
      renderWith(() => Promise.resolve("Hello Ada."));
      expect((await getDraft()).renderError).toBeNull();
    });

    it("renders again when the user edits the draft during the render", async () => {
      useAppStore.setState({ templateMarkdown: "Hello {{name}}!" });
      let calls = 0;
      const renderAgreement = renderWith(() =>
        ++calls === 1 ? Promise.reject(new SourcesChangedError()) : Promise.resolve("Hello Ada!"),
      );
      const draft = await getDraft();
      expect(renderAgreement).toHaveBeenCalledTimes(2);
      expect(draft.renderError).toBeNull();
    });

    it("rejects when the call is cancelled", async () => {
      useAppStore.setState({ templateMarkdown: "Hello {{name}}!" });
      renderWith(() => Promise.resolve(""));
      const controller = new AbortController();
      controller.abort();
      await expect(getDraft(controller.signal)).rejects.toThrow();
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
