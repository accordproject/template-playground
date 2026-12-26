import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

interface Deferred {
  resolve: (value: { html: string }) => void;
  reject: (error: Error) => void;
}

const sandbox = vi.hoisted(() => ({
  calls: [] as Deferred[],
}));

vi.mock("../../store/rebuildSandbox", () => ({
  rebuildInSandbox: vi.fn(
    () =>
      new Promise<{ html: string }>((resolve, reject) => {
        sandbox.calls.push({ resolve, reject });
      }),
  ),
}));
vi.mock("../../utils/validators", () => ({
  validateBeforeRebuild: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@accordproject/markdown-transform", () => ({
  transform: vi.fn((json: { html: string }) => Promise.resolve(json.html)),
}));

import useAppStore, { currentRenderRevision } from "../../store/store";

const DEBOUNCE_MS = 500;

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
};

describe("useAppStore - rebuild renderSourceRevision guards", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sandbox.calls.length = 0;
    useAppStore.setState({
      templateMarkdown: "Template A",
      modelCto: "namespace a@1.0.0",
      data: '{"v":1}',
      agreementHtml: "<p>Initial</p>",
      agreementRevision: 0,
      error: undefined,
      isProblemPanelVisible: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("commits the latest render result and revision when nothing supersedes it", async () => {
    const rev = currentRenderRevision();
    const pending = useAppStore.getState().rebuild();

    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(1);
    sandbox.calls[0].resolve({ html: "<p>Template A</p>" });
    await pending;

    const state = useAppStore.getState();
    expect(state.agreementHtml).toBe("<p>Template A</p>");
    expect(state.agreementRevision).toBe(rev);
    expect(state.error).toBeUndefined();
  });

  it("ignores a stale rebuild success that resolves after a newer edit renders", async () => {
    const first = useAppStore.getState().rebuild();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(1);

    const second = useAppStore.getState().setTemplateMarkdown("Template B");
    const revB = currentRenderRevision();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(2);

    // Newer render finishes first.
    sandbox.calls[1].resolve({ html: "<p>Template B</p>" });
    await second;

    expect(useAppStore.getState().agreementHtml).toBe("<p>Template B</p>");
    expect(useAppStore.getState().agreementRevision).toBe(revB);

    // Older render settles afterwards and must be ignored.
    sandbox.calls[0].resolve({ html: "<p>Template A</p>" });
    await first;

    const state = useAppStore.getState();
    expect(state.agreementHtml).toBe("<p>Template B</p>");
    expect(state.agreementRevision).toBe(revB);
    expect(state.error).toBeUndefined();
  });

  it("ignores a stale rebuild error that rejects after a newer edit renders", async () => {
    const first = useAppStore.getState().setModelCto("namespace broken@1.0.0");
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(1);

    const second = useAppStore.getState().setModelCto("namespace fixed@1.0.0");
    const revFixed = currentRenderRevision();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(2);

    sandbox.calls[1].resolve({ html: "<p>Fixed</p>" });
    await second;

    sandbox.calls[0].reject(new Error("Stale model error"));
    await first;

    const state = useAppStore.getState();
    expect(state.agreementHtml).toBe("<p>Fixed</p>");
    expect(state.agreementRevision).toBe(revFixed);
    expect(state.error).toBeUndefined();
    expect(state.isProblemPanelVisible).toBe(false);
  });

  it("does not wipe a newer error when an older setData render finishes late", async () => {
    const first = useAppStore.getState().setData('{"v":2}');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(1);

    const second = useAppStore.getState().setData('{"v":3}');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(2);

    sandbox.calls[1].reject(new Error("Current data error"));
    await second;
    expect(useAppStore.getState().error).toBe("Error: Current data error");

    sandbox.calls[0].resolve({ html: "<p>Old data</p>" });
    await first;

    const state = useAppStore.getState();
    expect(state.error).toBe("Error: Current data error");
    expect(state.isProblemPanelVisible).toBe(true);
    expect(state.agreementHtml).toBe("<p>Initial</p>");
  });

  it("ignores a stale result even when sources were edited and reverted", async () => {
    const first = useAppStore.getState().rebuild();
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(sandbox.calls).toHaveLength(1);

    useAppStore.setState({ templateMarkdown: "Template A edited" });
    useAppStore.setState({ templateMarkdown: "Template A" });
    await flushMicrotasks();

    sandbox.calls[0].resolve({ html: "<p>Stale A</p>" });
    await first;

    const state = useAppStore.getState();
    expect(state.agreementHtml).toBe("<p>Initial</p>");
    expect(state.agreementRevision).toBe(0);
  });
});
