import { describe, it, expect, vi, beforeEach } from "vitest";

/*
 * Renders for the preview can finish out of order: templates without code
 * share a worker, and an agent's change publishes its own checked render
 * while the user's may still be in flight. Only the outcome for the current
 * sources may reach the preview.
 */
interface InFlight {
  template: string;
  resolve: (json: unknown) => void;
  reject: (error: Error) => void;
}
const sandbox = vi.hoisted(() => ({ renders: [] as InFlight[] }));

// Without the debounce, each call renders at once, so two can be in flight.
vi.mock("ts-debounce", () => ({ debounce: (fn: unknown) => fn }));
vi.mock("../../store/rebuildSandbox", () => ({
  rebuildInSandbox: vi.fn(
    (template: string) =>
      new Promise((resolve, reject) => {
        sandbox.renders.push({ template, resolve, reject });
      }),
  ),
}));
vi.mock("../../utils/validators", () => ({ validateBeforeRebuild: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@accordproject/markdown-transform", () => ({
  transform: vi.fn((json: { html: string }) => Promise.resolve(json.html)),
}));

import useAppStore, { currentRenderRevision } from "../../store/store";

const inFlight = (count: number) => vi.waitFor(() => expect(sandbox.renders).toHaveLength(count));
const preview = () => {
  const { agreementHtml, agreementRevision, error } = useAppStore.getState();
  return { agreementHtml, agreementRevision, error };
};

const STARTS: Array<[string, () => Promise<void>]> = [
  ["rebuild", () => useAppStore.getState().rebuild()],
  ["setTemplateMarkdown", () => useAppStore.getState().setTemplateMarkdown("older text")],
  ["setModelCto", () => useAppStore.getState().setModelCto("namespace older@1.0.0")],
  ["setData", () => useAppStore.getState().setData('{"older":true}')],
];

describe("publishing a render to the preview", () => {
  beforeEach(() => {
    sandbox.renders = [];
    useAppStore.setState({
      templateMarkdown: "A",
      modelCto: "namespace a@1.0.0",
      data: "{}",
      agreementHtml: "",
      error: undefined,
      isProblemPanelVisible: false,
    });
  });

  it.each(STARTS)("%s publishes the render of the current sources", async (_name, start) => {
    const done = start();
    await inFlight(1);
    sandbox.renders[0].resolve({ html: "current" });
    await done;
    expect(preview()).toEqual({
      agreementHtml: "current",
      agreementRevision: currentRenderRevision(),
      error: undefined,
    });
  });

  it.each(STARTS)("%s reports a failed render of the current sources", async (_name, start) => {
    const done = start();
    await inFlight(1);
    sandbox.renders[0].reject(new Error("bad template"));
    await done;
    expect(preview().error).toContain("bad template");
    expect(useAppStore.getState().isProblemPanelVisible).toBe(true);
  });

  it.each(STARTS)("%s drops its HTML when a newer render has already published", async (_name, start) => {
    const older = start();
    await inFlight(1);
    const newer = useAppStore.getState().setTemplateMarkdown("newer text");
    await inFlight(2);
    sandbox.renders[1].resolve({ html: "newer" });
    await newer;
    const published = preview();

    sandbox.renders[0].resolve({ html: "older" });
    await older;
    expect(preview()).toEqual(published);
    expect(published.agreementHtml).toBe("newer");
  });

  it.each(STARTS)("%s drops its error when a newer render has already published", async (_name, start) => {
    const older = start();
    await inFlight(1);
    const newer = useAppStore.getState().setTemplateMarkdown("newer text");
    await inFlight(2);
    sandbox.renders[1].resolve({ html: "newer" });
    await newer;

    sandbox.renders[0].reject(new Error("older sources are broken"));
    await older;
    expect(preview()).toMatchObject({ agreementHtml: "newer", error: undefined });
    expect(useAppStore.getState().isProblemPanelVisible).toBe(false);
  });
});
