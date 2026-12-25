import { describe, it, expect, beforeEach, vi } from "vitest";
import useAppStore from "../../store/store";

/**
 * initContract / triggerContract keep a run-by-run history (executionHistory)
 * that the design-v2 Simulate step renders. These tests drive the store with a
 * mocked sandbox, the same way sandbox.test.tsx does.
 */
describe("useAppStore - executionHistory", () => {
  beforeEach(() => {
    useAppStore.setState({
      compiledLogicJs: "some_code",
      data: '{"$class": "org.acme.counter@1.0.0.CounterContract", "owner": "Alice", "maxCount": 10}',
      requestJson: '{"$class": "org.acme.counter@1.0.0.CounterRequest", "increment": 2}',
      executionState: "",
      executionEvents: "",
      executionResponse: "",
      executionChain: [],
      selectedChainIndex: -1,
      executionHistory: [],
      compilationErrors: [],
      isProblemPanelVisible: false,
      isTemplateStateful: true,
      isContractInitialized: false,
    });
  });

  it("initContract starts a fresh history with an 'init' run", async () => {
    useAppStore.setState({
      executionHistory: [{ id: "#1", method: "trigger" } as never],
      executeInSandbox: vi.fn().mockResolvedValue({ state: { count: 0, owner: "Alice" }, events: [] }),
    });

    await useAppStore.getState().initContract();

    const history = useAppStore.getState().executionHistory;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: "init",
      method: "init",
      request: { owner: "Alice", maxCount: 10 },
      response: { state: { count: 0, owner: "Alice" }, events: [] },
      stateBefore: null,
      stateAfter: { count: 0, owner: "Alice" },
      events: [],
      error: null,
    });
    expect(typeof history[0].durationMs).toBe("number");
    expect(new Date(history[0].executedAt).toString()).not.toBe("Invalid Date");
    expect(useAppStore.getState().executionResponse).toBe("");
  });

  it("initContract records a failed init with its error", async () => {
    useAppStore.setState({ executeInSandbox: vi.fn().mockRejectedValue(new Error("Init failed")) });

    await useAppStore.getState().initContract();

    const history = useAppStore.getState().executionHistory;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: "init", response: null, stateAfter: null, error: "Error: Init failed" });
  });

  it("triggerContract appends numbered runs with state before / after", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockResolvedValueOnce({
        result: { message: "count is now 2" },
        state: { count: 2 },
        events: [{ $class: "org.acme.counter@1.0.0.CounterUpdated" }],
      })
      .mockResolvedValueOnce({ result: { message: "count is now 4" }, state: { count: 4 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    await store.triggerContract();
    await store.triggerContract();

    const history = useAppStore.getState().executionHistory;
    expect(history.map((r) => r.id)).toEqual(["init", "#1", "#2"]);
    expect(history[1]).toMatchObject({
      method: "trigger",
      request: { increment: 2 },
      response: { message: "count is now 2" },
      stateBefore: { count: 0 },
      stateAfter: { count: 2 },
      events: [{ $class: "org.acme.counter@1.0.0.CounterUpdated" }],
      error: null,
    });
    expect(history[2]).toMatchObject({ stateBefore: { count: 2 }, stateAfter: { count: 4 } });
  });

  it("triggerContract keeps a failed run and leaves the state unchanged", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockRejectedValueOnce(new Error("Count 11 exceeds the maximum"));
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    await store.triggerContract();

    const state = useAppStore.getState();
    expect(state.executionHistory).toHaveLength(2);
    expect(state.executionHistory[1]).toMatchObject({
      id: "#1",
      response: null,
      stateBefore: { count: 0 },
      stateAfter: { count: 0 },
      events: [],
      error: "Error: Count 11 exceeds the maximum",
    });
    expect(state.executionState).toContain('"count": 0');
    expect(state.isProblemPanelVisible).toBe(true);
  });

  it("triggerContract records a request that is not valid JSON as a 'parse' run without calling the logic", async () => {
    const executeInSandbox = vi.fn().mockResolvedValueOnce({ state: { count: 0 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    useAppStore.setState({ requestJson: '{ "increment": 2 }}' });
    await store.triggerContract();

    const state = useAppStore.getState();
    expect(executeInSandbox).toHaveBeenCalledTimes(1);
    expect(state.executionHistory).toHaveLength(2);
    expect(state.executionHistory[1]).toMatchObject({
      id: "#1",
      stage: "parse",
      request: {},
      response: null,
      stateBefore: { count: 0 },
      stateAfter: { count: 0 },
    });
    expect(state.executionHistory[1].error).toMatch(/JSON/);
    expect(state.executionHistory[0].stage).toBe("run");
    expect(state.isProblemPanelVisible).toBe(true);
  });

  it("triggerContract numbers runs after failed ones too", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockRejectedValueOnce(new Error("nope"))
      .mockResolvedValueOnce({ result: {}, state: { count: 2 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    await store.triggerContract();
    await store.triggerContract();

    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual(["init", "#1", "#2"]);
  });

  it("triggerContract does not record anything when the contract is not initialised", async () => {
    await useAppStore.getState().triggerContract();
    expect(useAppStore.getState().executionHistory).toEqual([]);
  });

  it("clearExecutionHistory empties the list", () => {
    useAppStore.setState({ executionHistory: [{ id: "init" } as never] });
    useAppStore.getState().clearExecutionHistory();
    expect(useAppStore.getState().executionHistory).toEqual([]);
  });

  it("discardChainAfter truncates executionHistory and runs subsequent triggers from the kept step", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockResolvedValueOnce({ result: { message: "step 1" }, state: { count: 2 }, events: [] })
      .mockResolvedValueOnce({ result: { message: "step 2" }, state: { count: 4 }, events: [] })
      .mockResolvedValueOnce({ result: { message: "replayed" }, state: { count: 10 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    await store.triggerContract();
    await store.triggerContract();

    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual(["init", "#1", "#2"]);

    store.discardChainAfter(0);

    const afterDiscard = useAppStore.getState();
    expect(afterDiscard.executionChain).toHaveLength(1);
    expect(afterDiscard.executionHistory.map((r) => r.id)).toEqual(["init"]);
    expect(afterDiscard.selectedChainIndex).toBe(0);

    await store.triggerContract();

    const afterReplay = useAppStore.getState();
    expect(afterReplay.executionHistory.map((r) => r.id)).toEqual(["init", "#1"]);
    expect(afterReplay.executionHistory[1]).toMatchObject({
      stateBefore: { count: 0 },
      stateAfter: { count: 10 },
    });
  });

  it("discardChainAfter preserves earlier failed runs and drops later failed and successful runs", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockRejectedValueOnce(new Error("early failure"))
      .mockResolvedValueOnce({ result: { ok: 1 }, state: { count: 2 }, events: [] })
      .mockRejectedValueOnce(new Error("later failure"))
      .mockResolvedValueOnce({ result: { ok: 2 }, state: { count: 4 }, events: [] })
      .mockRejectedValueOnce(new Error("trailing failure"))
      .mockResolvedValueOnce({ result: { ok: 3 }, state: { count: 6 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    await store.triggerContract(); // #1 (failed)
    await store.triggerContract(); // #2 (Trigger 1)
    await store.triggerContract(); // #3 (failed)
    await store.triggerContract(); // #4 (Trigger 2)
    await store.triggerContract(); // #5 (failed)

    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual([
      "init",
      "#1",
      "#2",
      "#3",
      "#4",
      "#5",
    ]);

    // Keep Init (0) and Trigger 1 (1); drop #3, #4, #5
    store.discardChainAfter(1);

    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual(["init", "#1", "#2"]);

    // Next trigger gets #3 without colliding with #1 or #2
    await store.triggerContract();
    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual([
      "init",
      "#1",
      "#2",
      "#3",
    ]);
    expect(useAppStore.getState().executionHistory[3]).toMatchObject({
      stateBefore: { count: 2 },
      stateAfter: { count: 6 },
    });
  });

  it("discardChainAfter ignores negative or non-truncating indices", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockResolvedValueOnce({ result: {}, state: { count: 2 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();
    await store.triggerContract();

    store.discardChainAfter(-1);
    store.discardChainAfter(1);
    store.discardChainAfter(5);

    expect(useAppStore.getState().executionChain).toHaveLength(2);
    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual(["init", "#1"]);
  });

  it("editChainStepState updates stateAfter and init response in executionHistory", async () => {
    const initEvents = [{ $class: "org.acme.counter@1.0.0.InitEvent" }];
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: initEvents })
      .mockResolvedValueOnce({ result: { message: "after edit" }, state: { count: 101 }, events: [] });
    useAppStore.setState({ executeInSandbox });

    const store = useAppStore.getState();
    await store.initContract();

    expect(store.editChainStepState('{"count": 99}')).toBeNull();

    const afterInitEdit = useAppStore.getState();
    expect(afterInitEdit.executionHistory[0]).toMatchObject({
      id: "init",
      stateAfter: { count: 99 },
      response: { state: { count: 99 }, events: initEvents },
    });

    await store.triggerContract();
    expect(useAppStore.getState().executionHistory[1]).toMatchObject({
      id: "#1",
      stateBefore: { count: 99 },
      stateAfter: { count: 101 },
      response: { message: "after edit" },
    });

    expect(store.editChainStepState('{"count": 250}')).toBeNull();
    expect(useAppStore.getState().executionHistory[1]).toMatchObject({
      id: "#1",
      stateAfter: { count: 250 },
      response: { message: "after edit" },
    });
  });

  it("editChainStepState rejects malformed or non-object JSON without mutating history", async () => {
    useAppStore.setState({
      executeInSandbox: vi.fn().mockResolvedValueOnce({ state: { count: 0 }, events: [] }),
    });
    await useAppStore.getState().initContract();

    expect(useAppStore.getState().editChainStepState("{bad")).toBe("Enter valid JSON before saving.");
    expect(useAppStore.getState().editChainStepState("null")).toBe("Enter a JSON object before saving.");
    expect(useAppStore.getState().editChainStepState("[1, 2]")).toBe("Enter a JSON object before saving.");
    expect(useAppStore.getState().editChainStepState("42")).toBe("Enter a JSON object before saving.");

    expect(useAppStore.getState().executionHistory[0].stateAfter).toEqual({ count: 0 });
  });

  it("aligns history correctly when executionChain was restored from storage before new runs", async () => {
    // Simulate a page reload: 2 chain steps restored from localStorage, empty executionHistory
    useAppStore.setState({
      isContractInitialized: true,
      executionState: '{"count": 2}',
      selectedChainIndex: 1,
      executionChain: [
        { label: "Init", request: null, priorState: null, result: null, state: { count: 0 }, events: [], edited: false },
        { label: "Trigger 1", request: {}, priorState: { count: 0 }, result: {}, state: { count: 2 }, events: [], edited: false },
      ],
      executionHistory: [],
      executeInSandbox: vi.fn().mockResolvedValueOnce({
        result: { message: "post-reload" },
        state: { count: 4 },
        events: [],
      }),
    });

    const store = useAppStore.getState();
    await store.triggerContract(); // appends Trigger 2 to chain (index 2) and #1 to executionHistory (index 0)

    expect(store.editChainStepState('{"count": 40}')).toBeNull();
    expect(useAppStore.getState().executionHistory[0].stateAfter).toEqual({ count: 40 });

    // Discarding back to restored Init (index 0) clears post-reload executionHistory entries
    store.discardChainAfter(0);
    expect(useAppStore.getState().executionChain).toHaveLength(1);
    expect(useAppStore.getState().executionHistory).toEqual([]);
  });
});
