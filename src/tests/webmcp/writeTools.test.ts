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
const compile = vi.hoisted(() => ({ ensureLogicCompiles: vi.fn() }));
vi.mock("../../components/designV2/useCompileOnArrival", () => compile);
vi.mock("@accordproject/markdown-transform", () => ({
  transform: vi.fn((json: { text: string }, _from: string, targets: string[]) =>
    Promise.resolve(`${targets[targets.length - 1]}:${json.text}`),
  ),
}));

import useAppStore from "../../store/store";
import { RebuildRenderError, RebuildSupersededError } from "../../store/rebuildSandbox";
import { playgroundTools, readDraft } from "../../webmcp/tools";
import { registerPlaygroundTools } from "../../webmcp/register";
import type { WebMcpTool } from "../../webmcp/modelContext";
import { MAX_FIELD_LENGTH, draftRevision } from "../../webmcp/draftWrites";
import { undoAgentChange, useAgentChangeStore } from "../../webmcp/agentChange";

const MODEL = "namespace hello@1.0.0\n@template concept Hello { o String name }";
const DATA = '{"$class":"hello@1.0.0.Hello","name":"Ada"}';
const TEXT = "Hello {{name}}.";

/**
 * Calls a tool. apply_draft gets the current revision, as an agent that has
 * just read the draft would pass, unless the input says otherwise.
 */
const run = (name: string, input: Record<string, unknown>, signal = new AbortController().signal) => {
  const tool = playgroundTools.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  const withRevision =
    name === "playground_apply_draft" && !("revision" in input) ? { ...input, revision: draftRevision() } : input;
  return tool.execute(withRevision, { signal }) as Promise<Record<string, unknown>>;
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
  compile.ensureLogicCompiles.mockReset().mockResolvedValue("ok");
  useAgentChangeStore.setState({ change: null });
  useAppStore.setState({
    templateMarkdown: TEXT,
    editorValue: TEXT,
    modelCto: MODEL,
    editorModelCto: MODEL,
    data: DATA,
    editorAgreementData: DATA,
    logicTs: "",
    editorLogicTs: "",
    compilationErrors: [],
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
    sandbox.queue.push(() =>
      Promise.reject(new RebuildRenderError("TemplateException: Unknown property: nmae File text/grammar.tem.md line -1 column -1", "text")),
    );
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

  it("reports a formula that throws as RENDER_FAILED in the text, even when the error carries the data", async () => {
    sandbox.queue.push(() =>
      Promise.reject(
        new RebuildRenderError('Error: Caught error {"message":"boom","data":{"$class":"hello@1.0.0.Hello","name":"Ada"}}', "formula"),
      ),
    );
    const result = await run("playground_check_draft", { text: "Hi {{% throw new Error('boom') %}}." });
    expect(result).toMatchObject({ isError: true, error: { code: "RENDER_FAILED", details: { panel: "text" } } });
  });

  it("gives the line and column of a model syntax error", async () => {
    const result = await run("playground_check_draft", { model: "namespace t@1.0.0\n@template concept T { o String" });
    expect(result).toMatchObject({
      isError: true,
      error: { code: "MODEL_INVALID", details: { panel: "model", line: 2, column: expect.any(Number) as number } },
    });
  });

  it("reports DRAFT_CHANGED, not a render failure, when the user's renders keep pushing it off the worker", async () => {
    for (let i = 0; i < 4; i++) sandbox.queue.push(() => Promise.reject(new RebuildSupersededError()));
    const result = await run("playground_check_draft", { text: "Hi." });
    expect(result).toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
  });

  it("refuses with DRAFT_CHANGED when given a revision the draft has moved past", async () => {
    const revision = readDraft().revision;
    useAppStore.setState({ data: DATA.replace("Ada", "Grace") });
    const result = await run("playground_check_draft", { text: "Hi.", revision });
    expect(result).toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(sandbox.calls).toEqual([]);
  });

  it("refuses with DRAFT_CHANGED when the user edits while it renders", async () => {
    const render = deferredRender();
    const pending = run("playground_check_draft", { text: "Hi." });
    await render.started;
    useAppStore.setState({ data: DATA.replace("Ada", "Grace") });
    render.release();
    await expect(pending).resolves.toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
  });

  it("refuses with DRAFT_CHANGED instead of a stale render error when the user edits while a failing render is in flight", async () => {
    let rejectRender!: (err: unknown) => void;
    let markStarted!: () => void;
    const started = new Promise<void>((r) => (markStarted = r));
    sandbox.queue.push(
      () =>
        new Promise((_resolve, reject) => {
          rejectRender = reject;
          markStarted();
        }),
    );
    const pending = run("playground_check_draft", { text: "Hi {{unknown}}." });
    await started;
    useAppStore.setState({ data: DATA.replace("Ada", "Grace") });
    rejectRender(new RebuildRenderError({ message: "Unknown variable" }, "text"));
    await expect(pending).resolves.toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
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
    ["a revision that is not a string", { text: "Hi.", revision: 3 }],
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

    expect(result).toEqual({
      markdown: `markdown:${text}`,
      changed: ["text", "model", "data"],
      undoable: true,
      revision: draftRevision(),
    });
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

  it("refuses an apply without the revision the agent read", async () => {
    const result = await run("playground_apply_draft", { text: "Agent's text.", revision: undefined });
    expect(result).toMatchObject({ isError: true, error: { code: "INVALID_INPUT", details: { field: "revision" } } });
    expect(committed().text).toBe(TEXT);
  });

  it("does not blame the user when the agent reuses a revision its own change moved past", async () => {
    const { revision } = readDraft();
    await run("playground_apply_draft", { text: "First.", revision });
    const result = await run("playground_apply_draft", { text: "Second.", revision });
    expect(result).toMatchObject({
      isError: true,
      error: { code: "DRAFT_CHANGED", message: expect.stringContaining("or an earlier change of yours") as string },
    });
    expect(committed().text).toBe("First.");
  });

  it("refuses with DRAFT_CHANGED, without rendering, when the user edited after the agent read the draft", async () => {
    // The editors commit on every keystroke, so there is no unsaved typing to catch: only the revision tells.
    const { revision } = readDraft();
    useAppStore.setState({ templateMarkdown: "The user's text.", editorValue: "The user's text." });
    const result = await run("playground_apply_draft", { data: DATA.replace("Ada", "Grace"), revision });
    expect(result).toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(sandbox.calls).toEqual([]);
    expect(committed()).toEqual({ text: "The user's text.", model: MODEL, data: DATA });
  });

  it("rejects, and changes nothing, when the call is cancelled while it renders", async () => {
    const render = deferredRender();
    const controller = new AbortController();
    const pending = run("playground_apply_draft", { text: "Agent's text." }, controller.signal);
    await render.started;
    controller.abort();
    render.release();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(committed().text).toBe(TEXT);
    expect(useAgentChangeStore.getState().change).toBeNull();
    expect(rebuild).not.toHaveBeenCalled();
  });

  it("changes nothing when the tools are withdrawn mid-apply (the user switched to classic)", async () => {
    const registered = new Map<string, WebMcpTool>();
    const registration = new AbortController();
    await registerPlaygroundTools((tool) => {
      registered.set(tool.name, tool);
      return Promise.resolve();
    }, registration.signal);

    const render = deferredRender();
    const pending = registered
      .get("playground_apply_draft")!
      .execute({ text: "Agent's text.", revision: draftRevision() }, { signal: new AbortController().signal });
    await render.started;
    registration.abort();
    render.release();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(committed().text).toBe(TEXT);
  });

  it("compiles the logic again when it changes the model of a template with logic", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    compile.ensureLogicCompiles.mockImplementation(() => {
      useAppStore.setState({
        compilationErrors: [
          { message: "Property 'name' does not exist on type 'Hello'.", line: 4, column: 20 },
          { message: "Execution Error: an older run" },
        ],
      });
      return Promise.resolve("failed");
    });
    const result = await run("playground_apply_draft", { model: MODEL.replace("String name", "String fullName"), data: DATA.replace('"name"', '"fullName"') });
    expect(compile.ensureLogicCompiles).toHaveBeenCalledTimes(1);
    expect(result.logicErrors).toEqual([{ message: "Property 'name' does not exist on type 'Hello'.", line: 4, column: 20 }]);
  });

  it("refuses with DRAFT_CHANGED when the template is replaced while the model change compiles", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    const replacement = {
      text: "Another template.",
      model: "namespace other@1.0.0\n@template concept Other { o String x }",
      data: '{"$class":"other@1.0.0.Other","x":"y"}',
    };
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      useAppStore.setState({
        templateMarkdown: replacement.text,
        editorValue: replacement.text,
        modelCto: replacement.model,
        editorModelCto: replacement.model,
        data: replacement.data,
        editorAgreementData: replacement.data,
        logicTs: "",
        editorLogicTs: "",
      });
      return Promise.resolve("cancelled");
    });

    const result = await run("playground_apply_draft", { model: MODEL.replace("String name", "String fullName") });

    expect(result).toMatchObject({
      isError: true,
      error: { code: "DRAFT_CHANGED", details: { revision: draftRevision() } },
    });
    expect(committed()).toEqual(replacement);
    expect(useAgentChangeStore.getState().change).toBeNull();
  });

  it("clears the agent change when a replacement with the same sources cancels the compile", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      useAppStore.setState({ sampleName: "Another template" });
      return Promise.resolve("cancelled");
    });

    const result = await run("playground_apply_draft", { model: MODEL.replace("String name", "String fullName") });

    expect(result).toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(useAgentChangeStore.getState().change).toBeNull();
  });

  it("takes the change back when the call is cancelled while the logic compiles", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    const controller = new AbortController();
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve("ok");
    });
    const model = MODEL.replace("String name", "String fullName");
    const pending = run("playground_apply_draft", { model, data: DATA.replace('"name"', '"fullName"') }, controller.signal);

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(committed()).toEqual({ text: TEXT, model: MODEL, data: DATA });
    expect(useAgentChangeStore.getState().change).toBeNull();
    // Compiled again for the model put back.
    expect(compile.ensureLogicCompiles).toHaveBeenCalledTimes(2);
  });

  it("keeps the change when the call is cancelled during the compile but the user has edited on top of it", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    const controller = new AbortController();
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      useAppStore.setState({ templateMarkdown: "The user's text." });
      controller.abort();
      return Promise.resolve("ok");
    });
    const model = MODEL.replace("String name", "String fullName");
    const pending = run("playground_apply_draft", { model }, controller.signal);

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(committed()).toEqual({ text: "The user's text.", model, data: DATA });
  });

  it("says the change was undone when the user clicks Undo while the logic compiles", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      expect(undoAgentChange()).toBe(true);
      return Promise.resolve("ok");
    });
    const model = MODEL.replace("String name", "String fullName");
    const result = await run("playground_apply_draft", { model });

    expect(result).toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED", details: { undone: true, revision: draftRevision() } } });
    expect(committed()).toEqual({ text: TEXT, model: MODEL, data: DATA });
  });

  it("still succeeds when the user edits on top of the change while the logic compiles", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      useAppStore.setState({ templateMarkdown: "The user's text." });
      return Promise.resolve("ok");
    });
    const model = MODEL.replace("String name", "String fullName");
    const result = await run("playground_apply_draft", { model });

    expect(result).toMatchObject({ changed: ["model"], logicErrors: [] });
    expect(result.revision).not.toBe(draftRevision());
  });

  it("keeps the change when the call is cancelled during the compile but the user is typing in it", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    const controller = new AbortController();
    const model = MODEL.replace("String name", "String fullName");
    compile.ensureLogicCompiles.mockImplementationOnce(() => {
      useAppStore.setState({ editorModelCto: `${model}\n// typing` });
      controller.abort();
      return Promise.resolve("ok");
    });
    const pending = run("playground_apply_draft", { model }, controller.signal);

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(useAppStore.getState().editorModelCto).toBe(`${model}\n// typing`);
    expect(committed().model).toBe(model);
  });

  it("refuses a revision read before the page was reloaded", async () => {
    // currentRenderRevision() restarts on reload; the page id in the revision does not repeat.
    const [, counter] = draftRevision().split(".");
    const result = await run("playground_apply_draft", { text: "Hi.", revision: `otherpage.${counter}` });
    expect(result).toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(sandbox.calls).toEqual([]);
  });

  it("loads on a plain-HTTP origin, where crypto.randomUUID is missing", async () => {
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    vi.resetModules();
    try {
      const fresh = await import("../../webmcp/draftWrites");
      expect(fresh.draftRevision(3)).toMatch(/^[0-9a-f]{8}\.3$/);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("does not compile the logic for a change that leaves the model alone, or a template without logic", async () => {
    await run("playground_apply_draft", { model: MODEL.replace("String name", "String fullName"), data: DATA.replace('"name"', '"fullName"') });
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    const result = await run("playground_apply_draft", { text: "Hi {{fullName}}." });
    expect(compile.ensureLogicCompiles).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty("logicErrors");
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

  it("refuses with DRAFT_CHANGED instead of a stale render error when the user edits while a failing render is in flight", async () => {
    let rejectRender!: (err: unknown) => void;
    let markStarted!: () => void;
    const started = new Promise<void>((r) => (markStarted = r));
    sandbox.queue.push(
      () =>
        new Promise((_resolve, reject) => {
          rejectRender = reject;
          markStarted();
        }),
    );
    const pending = run("playground_apply_draft", { text: "Hi {{unknown}}." });
    await started;
    useAppStore.setState({ data: DATA.replace("Ada", "Grace"), editorAgreementData: DATA.replace("Ada", "Grace") });
    rejectRender(new RebuildRenderError({ message: "Unknown variable" }, "text"));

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

  it("refuses, and keeps the typing, when the user starts typing in the field while it renders", async () => {
    const render = deferredRender();
    const pending = run("playground_apply_draft", { text: "Agent's text." });
    await render.started;
    // Only the editor changes: typing is committed after a pause, so the revision has not moved.
    useAppStore.setState({ editorValue: "Hello {{name}}, typing" });
    render.release();

    await expect(pending).resolves.toMatchObject({
      isError: true,
      error: { code: "DRAFT_CHANGED", details: { pendingEdits: ["text"] } },
    });
    expect(useAppStore.getState().editorValue).toBe("Hello {{name}}, typing");
    expect(committed().text).toBe(TEXT);
  });

  it("applies, and keeps the typing, when the user types in a field the change leaves alone", async () => {
    const render = deferredRender();
    const pending = run("playground_apply_draft", { text: "Agent's text." });
    await render.started;
    useAppStore.setState({ editorAgreementData: `${DATA} ` });
    render.release();

    await expect(pending).resolves.toMatchObject({ changed: ["text"] });
    expect(useAppStore.getState().editorAgreementData).toBe(`${DATA} `);
  });

  it("runs one apply at a time, and refuses a second made on the draft the first replaced", async () => {
    const first = deferredRender();
    const a = run("playground_apply_draft", { text: "First." });
    const b = run("playground_apply_draft", { data: DATA.replace("Ada", "Grace") });
    await first.started;
    // The second has not started rendering against the old draft.
    expect(sandbox.calls).toHaveLength(1);
    first.release();

    await expect(a).resolves.toMatchObject({ changed: ["text"] });
    await expect(b).resolves.toMatchObject({ isError: true, error: { code: "DRAFT_CHANGED" } });
    expect(committed()).toEqual({ text: "First.", model: MODEL, data: DATA });
  });

  it("takes the revision the previous apply returned, so an agent can chain changes", async () => {
    const first = await run("playground_apply_draft", { text: "First." });
    const second = await run("playground_apply_draft", { data: DATA.replace("Ada", "Grace"), revision: first.revision });
    expect(second).toMatchObject({ changed: ["data"] });
    expect(committed()).toEqual({ text: "First.", model: MODEL, data: DATA.replace("Ada", "Grace") });
  });

  it("does nothing, and offers no Undo, when the change is already there", async () => {
    const result = await run("playground_apply_draft", { text: TEXT });
    expect(result).toEqual({ markdown: `markdown:${TEXT}`, changed: [], undoable: false, revision: draftRevision() });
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

  it("undoes every change the agent made since the user last touched the draft", async () => {
    await run("playground_apply_draft", { text: "Agent's text." });
    await run("playground_apply_draft", { data: DATA.replace("Ada", "Grace") });
    await run("playground_apply_draft", { text: "Agent's second text." });
    expect(useAgentChangeStore.getState().change?.fields).toEqual(["text", "data"]);

    expect(undoAgentChange()).toBe(true);
    expect(committed()).toEqual({ text: TEXT, model: MODEL, data: DATA });
  });

  it("starts a new change, and keeps the user's edit, after the user edits between two applies", async () => {
    await run("playground_apply_draft", { text: "Agent's text." });
    useAppStore.setState({ data: DATA.replace("Ada", "Grace"), editorAgreementData: DATA.replace("Ada", "Grace") });
    await run("playground_apply_draft", { text: "Agent's second text." });
    expect(useAgentChangeStore.getState().change).toMatchObject({ fields: ["text"], previous: { text: "Agent's text." } });

    expect(undoAgentChange()).toBe(true);
    expect(committed()).toEqual({ text: "Agent's text.", model: MODEL, data: DATA.replace("Ada", "Grace") });
  });

  it("compiles the logic again when it puts a model back", async () => {
    useAppStore.setState({ logicTs: "export class Logic {}", editorLogicTs: "export class Logic {}" });
    await run("playground_apply_draft", { model: MODEL.replace("String name", "String fullName"), data: DATA.replace('"name"', '"fullName"') });
    compile.ensureLogicCompiles.mockClear();

    expect(undoAgentChange()).toBe(true);
    expect(committed().model).toBe(MODEL);
    expect(compile.ensureLogicCompiles).toHaveBeenCalledTimes(1);
  });

  it("is withdrawn once the user edits, so it never discards their edit", async () => {
    await run("playground_apply_draft", { text: "Agent's text." });
    useAppStore.setState({ templateMarkdown: "Agent's text, edited.", editorValue: "Agent's text, edited." });

    expect(useAgentChangeStore.getState().change).toBeNull();
    expect(undoAgentChange()).toBe(false);
    expect(committed().text).toBe("Agent's text, edited.");
  });
});
