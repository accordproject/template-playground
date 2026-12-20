import { describe, it, expect, vi, beforeEach } from "vitest";

/*
 * The draft write tools against the real store and the real validators. Only
 * the rendering sandbox and markdown-transform are stood in for: the sandbox
 * echoes the sources it was given (or what a test queues), and the
 * transform labels its output with the target format.
 */
const sandbox = vi.hoisted(() => ({
  /** Outcomes the next renders take, in order; once empty, a render echoes its sources. */
  queue: [] as Array<(sources: { template: string; model: string; data: string }) => Promise<unknown>>,
  calls: [] as Array<{ template: string; isolated: boolean }>,
}));

vi.mock("../../store/rebuildSandbox", async (importActual) => {
  const actual = await importActual<typeof import("../../store/rebuildSandbox")>();
  return {
    ...actual,
    rebuildInSandbox: vi.fn((template: string, model: string, data: string, options?: { isolated?: boolean }) => {
      sandbox.calls.push({ template, isolated: options?.isolated === true });
      const next = sandbox.queue.shift();
      return next ? next({ template, model, data }) : Promise.resolve({ text: template });
    }),
  };
});
vi.mock("@accordproject/markdown-transform", () => ({
  transform: vi.fn((json: { text: string }, _from: string, targets: string[]) =>
    Promise.resolve(`${targets[targets.length - 1]}:${json.text}`),
  ),
}));

import useAppStore from "../../store/store";
import { RebuildSupersededError } from "../../store/rebuildSandbox";
import { playgroundTools } from "../../webmcp/tools";
import { MAX_FIELD_LENGTH } from "../../webmcp/draftWrites";
import { undoAgentChange, useAgentChangeStore } from "../../webmcp/agentChange";

const MODEL = "namespace hello@1.0.0\n@template concept Hello { o String name }";
const DATA = '{"$class":"hello@1.0.0.Hello","name":"Ada"}';
const TEXT = "Hello {{name}}.";

const run = (name: string, input: Record<string, unknown>) => {
  const tool = playgroundTools.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.execute(input, { signal: new AbortController().signal }) as Promise<Record<string, unknown>>;
};

/** A render the test settles by hand, to change the draft while it is in flight. */
function deferredRender() {
  let release!: () => void;
  const started = new Promise<void>((resolveStarted) => {
    sandbox.queue.push(
      ({ template }) =>
        new Promise((resolve) => {
          release = () => resolve({ text: template });
          resolveStarted();
        }),
    );
  });
  return { started, release: () => release() };
}

const committed = () => {
  const s = useAppStore.getState();
  return { text: s.templateMarkdown, model: s.modelCto, data: s.data };
};

const rebuild = vi.fn(() => Promise.resolve());

beforeEach(() => {
  sandbox.queue = [];
  sandbox.calls = [];
  rebuild.mockClear();
  useAgentChangeStore.setState({ change: null });
  useAppStore.setState({
    templateMarkdown: TEXT,
    editorValue: TEXT,
    modelCto: MODEL,
    editorModelCto: MODEL,
    data: DATA,
    editorAgreementData: DATA,
    agreementHtml: "html:old",
    error: undefined,
    rebuild,
  });
});

describe("playground_check_draft", () => {
  it("renders the change in isolation and leaves the draft alone", async () => {
    const result = await run("playground_check_draft", { text: "Hi {{name}}!" });
    expect(result).toEqual({ markdown: "markdown:Hi {{name}}!", changed: ["text"] });
    expect(sandbox.calls).toEqual([{ template: "Hi {{name}}!", isolated: true }]);
    expect(committed()).toEqual({ text: TEXT, model: MODEL, data: DATA });
    expect(useAgentChangeStore.getState().change).toBeNull();
  });

  it("does not list a field that equals the committed one", async () => {
    const result = await run("playground_check_draft", { text: TEXT, data: DATA });
    expect(result.changed).toEqual([]);
  });

  it("reports a model that does not parse as MODEL_INVALID", async () => {
    const result = await run("playground_check_draft", { model: "namespace broken@1.0.0\nconcept {" });
    expect(result).toMatchObject({ isError: true, error: { code: "MODEL_INVALID", details: { panel: "model" } } });
    expect(sandbox.calls).toEqual([]);
  });

  it("reports data that is not JSON as DATA_INVALID", async () => {
    const result = await run("playground_check_draft", { data: "{ name: Ada" });
    expect(result).toMatchObject({ isError: true, error: { code: "DATA_INVALID", details: { panel: "data" } } });
  });

  it("blames the text for a TemplateMark error from the engine", async () => {
    sandbox.queue.push(() => Promise.reject("Error: text/grammar.tem.md line 1: unknown variable 'nmae'"));
    const result = await run("playground_check_draft", { text: "Hello {{nmae}}." });
    expect(result).toMatchObject({ isError: true, error: { code: "TEXT_INVALID", details: { panel: "text" } } });
  });

  it("reports a failure it cannot place as RENDER_FAILED, without a panel", async () => {
    sandbox.queue.push(() => Promise.reject(new Error("The rendering sandbox is not available")));
    const result = await run("playground_check_draft", { text: "Hi." });
    expect(result).toEqual({
      isError: true,
      error: { code: "RENDER_FAILED", message: "Error: The rendering sandbox is not available" },
    });
  });

  it("tries again when a render of the user's pushes it off the worker", async () => {
    sandbox.queue.push(() => Promise.reject(new RebuildSupersededError()));
    const result = await run("playground_check_draft", { text: "Hi." });
    expect(result).toEqual({ markdown: "markdown:Hi.", changed: ["text"] });
    expect(sandbox.calls).toHaveLength(2);
  });

  it.each([
    ["nothing", {}],
    ["a field it cannot write", { logic: "class X {}" }],
    ["a field that is not a string", { data: { name: "Ada" } }],
    ["a field over the size cap", { text: "x".repeat(MAX_FIELD_LENGTH + 1) }],
  ])("refuses %s as INVALID_INPUT", async (_case, input) => {
    const result = await run("playground_check_draft", input);
    expect(result).toMatchObject({ isError: true, error: { code: "INVALID_INPUT" } });
    expect(sandbox.calls).toEqual([]);
  });
});

describe("playground_apply_draft", () => {
  it("commits every field in one store update, editors included", async () => {
    const updates: string[][] = [];
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      const changed = (["templateMarkdown", "modelCto", "data"] as const).filter((k) => state[k] !== previous[k]);
      if (changed.length > 0) updates.push(changed);
    });
    const model = MODEL.replace("String name", "String fullName");
    const data = DATA.replace('"name"', '"fullName"');
    const text = "Hello {{fullName}}.";

    const result = await run("playground_apply_draft", { text, model, data });
    unsubscribe();

    expect(result).toEqual({ markdown: `markdown:${text}`, changed: ["text", "model", "data"], undoable: true });
    expect(updates).toEqual([["templateMarkdown", "modelCto", "data"]]);
    const s = useAppStore.getState();
    expect([s.editorValue, s.editorModelCto, s.editorAgreementData]).toEqual([text, model, data]);
    expect(s.agreementHtml).toBe(`html:${text}`);
    expect(rebuild).toHaveBeenCalledTimes(1);
  });

  it("changes nothing when the draft does not render", async () => {
    const result = await run("playground_apply_draft", { text: "Hi.", data: "not json" });
    expect(result).toMatchObject({ isError: true, error: { code: "DATA_INVALID" } });
    expect(committed()).toEqual({ text: TEXT, model: MODEL, data: DATA });
    expect(useAgentChangeStore.getState().change).toBeNull();
  });

  it("refuses with DRAFT_CHANGED when the user edits while it renders", async () => {
    const render = deferredRender();
    const pending = run("playground_apply_draft", { text: "Agent's text." });
    await render.started;
    useAppStore.setState({ data: DATA.replace("Ada", "Grace"), editorAgreementData: DATA.replace("Ada", "Grace") });
    render.release();

    await expect(pending).resolves.toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(committed().text).toBe(TEXT);
    expect(committed().data).toContain("Grace");
  });

  it("refuses with DRAFT_CHANGED even when the user's edit was undone meanwhile", async () => {
    const render = deferredRender();
    const pending = run("playground_apply_draft", { text: "Agent's text." });
    await render.started;
    useAppStore.setState({ templateMarkdown: "typed" });
    useAppStore.setState({ templateMarkdown: TEXT });
    render.release();

    await expect(pending).resolves.toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(committed().text).toBe(TEXT);
  });

  it("refuses a field the user has unsaved typing in, without rendering", async () => {
    useAppStore.setState({ editorModelCto: `${MODEL}\n// typing` });
    const result = await run("playground_apply_draft", { model: MODEL.replace("String name", "String fullName") });
    expect(result).toMatchObject({
      isError: true,
      error: { code: "DRAFT_CHANGED", details: { pendingEdits: ["model"] } },
    });
    expect(sandbox.calls).toEqual([]);
  });

  it("runs one apply at a time, each on top of the one before", async () => {
    const first = deferredRender();
    const a = run("playground_apply_draft", { text: "First." });
    const b = run("playground_apply_draft", { data: DATA.replace("Ada", "Grace") });
    await first.started;
    // The second has not started rendering against the old draft.
    expect(sandbox.calls).toHaveLength(1);
    first.release();

    await expect(a).resolves.toMatchObject({ changed: ["text"] });
    await expect(b).resolves.toMatchObject({ changed: ["data"] });
    expect(committed()).toEqual({ text: "First.", model: MODEL, data: DATA.replace("Ada", "Grace") });
  });

  it("does nothing, and offers no Undo, when the change is already there", async () => {
    const result = await run("playground_apply_draft", { text: TEXT });
    expect(result).toEqual({ markdown: `markdown:${TEXT}`, changed: [], undoable: false });
    expect(useAgentChangeStore.getState().change).toBeNull();
    expect(rebuild).not.toHaveBeenCalled();
  });
});

describe("undoing an applied change", () => {
  it("puts back exactly what the agent replaced", async () => {
    await run("playground_apply_draft", { text: "Agent's text.", data: DATA.replace("Ada", "Grace") });
    expect(useAgentChangeStore.getState().change?.fields).toEqual(["text", "data"]);

    expect(undoAgentChange()).toBe(true);
    expect(committed()).toEqual({ text: TEXT, model: MODEL, data: DATA });
    expect(useAppStore.getState().editorValue).toBe(TEXT);
    expect(useAgentChangeStore.getState().change).toBeNull();
  });

  it("is withdrawn once the user edits, so it never discards their edit", async () => {
    await run("playground_apply_draft", { text: "Agent's text." });
    useAppStore.setState({ templateMarkdown: "Agent's text, edited.", editorValue: "Agent's text, edited." });

    expect(useAgentChangeStore.getState().change).toBeNull();
    expect(undoAgentChange()).toBe(false);
    expect(committed().text).toBe("Agent's text, edited.");
  });
});
