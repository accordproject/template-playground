import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChainStep } from "../../store/store";

const CHAIN_STORAGE_KEY = "contractRunnerChain";
const COUNTER = "Counter Contract (with Logic)";

/** The store as a page load creates it: a new module that reads localStorage. */
const loadPage = async () => {
  vi.resetModules();
  return (await import("../../store/store")).default;
};

type Store = Awaited<ReturnType<typeof loadPage>>;

/** Runs init() and one trigger() on the store's template, with the sandbox stubbed. */
const runContract = async (store: Store) => {
  store.setState({
    compiledLogicJs: "return class {};",
    isTemplateStateful: true,
    executeInSandbox: vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockResolvedValueOnce({ result: { ok: true }, state: { count: 2 }, events: [] }),
  });
  await store.getState().initContract();
  await store.getState().triggerContract();
  expect(store.getState().executionChain).toHaveLength(2);
};

const expectNoChain = (store: Store) => {
  const state = store.getState();
  expect(state.executionChain).toEqual([]);
  expect(state.selectedChainIndex).toBe(-1);
  expect(state.isContractInitialized).toBe(false);
  expect(state.executionState).toBe("");
  expect(state.executionResponse).toBe("");
  expect(localStorage.getItem(CHAIN_STORAGE_KEY)).toBeNull();
};

describe("useAppStore - execution chain after a reload", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("discards the chain of another template", async () => {
    const before = await loadPage();
    const counter = before.getState().samples.find((sample) => sample.NAME === COUNTER)!;
    before.setState({
      templateMarkdown: counter.TEMPLATE,
      modelCto: counter.MODEL,
      data: JSON.stringify(counter.DATA, null, 2),
      logicTs: counter.LOGIC ?? "",
    });
    await runContract(before);
    expect(localStorage.getItem(CHAIN_STORAGE_KEY)).not.toBeNull();

    expectNoChain(await loadPage());
  });

  it("restores the chain when the template is unchanged", async () => {
    const before = await loadPage();
    await runContract(before);

    const state = (await loadPage()).getState();
    expect(state.executionChain).toEqual(before.getState().executionChain);
    expect(state.selectedChainIndex).toBe(1);
    expect(state.isContractInitialized).toBe(true);
    expect(JSON.parse(state.executionState)).toEqual({ count: 2 });
  });

  it.each(["templateMarkdown", "modelCto", "data", "logicTs"] as const)(
    "discards the chain when only %s differs",
    async (source) => {
      const before = await loadPage();
      before.setState({ [source]: `${before.getState()[source]} ` });
      await runContract(before);

      expectNoChain(await loadPage());
    }
  );

  it("discards a chain saved without its template by an earlier version", async () => {
    const step: ChainStep = {
      label: "Init",
      request: null,
      priorState: null,
      result: null,
      state: { count: 0 },
      events: [],
      edited: false,
    };
    localStorage.setItem(CHAIN_STORAGE_KEY, JSON.stringify([step]));

    expectNoChain(await loadPage());
  });
});
