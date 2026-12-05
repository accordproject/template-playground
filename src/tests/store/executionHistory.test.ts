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
      executionHistory: [],
      compilationErrors: [],
      isProblemPanelVisible: false,
      isTemplateStateful: true,
      isContractInitialized: false,
      error: undefined,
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

  // The model and data are validated whenever they change; a failure is left in `error` (see setData / rebuild)
  it.each([
    ["data", "Invalid JSON data: Expected double-quoted property name in JSON at position 20"],
    ["model", "Invalid CTO model: Expected \"}\" but found end of input"],
  ])("initContract with a %s error keeps the last run and does not call the logic", async (_kind, error) => {
    const executeInSandbox = vi.fn().mockResolvedValueOnce({ state: { count: 0 }, events: [] });
    useAppStore.setState({ executeInSandbox });
    await useAppStore.getState().initContract();
    const before = useAppStore.getState();

    useAppStore.setState({ error });
    await useAppStore.getState().initContract();

    const state = useAppStore.getState();
    expect(executeInSandbox).toHaveBeenCalledTimes(1);
    expect(state.executionHistory).toEqual(before.executionHistory);
    expect(state.executionChain).toEqual(before.executionChain);
    expect(state.isContractInitialized).toBe(true);
    expect(state.compilationErrors).toEqual([]);
  });

  it.each([
    ["data", "Invalid JSON data: Expected double-quoted property name in JSON at position 20"],
    ["model", "Invalid CTO model: Expected \"}\" but found end of input"],
  ])("triggerContract with a %s error records nothing and does not call the logic", async (_kind, error) => {
    const executeInSandbox = vi.fn().mockResolvedValueOnce({ state: { count: 0 }, events: [] });
    useAppStore.setState({ executeInSandbox });
    await useAppStore.getState().initContract();

    useAppStore.setState({ error });
    await useAppStore.getState().triggerContract();

    const state = useAppStore.getState();
    expect(executeInSandbox).toHaveBeenCalledTimes(1);
    expect(state.executionHistory.map((r) => r.id)).toEqual(["init"]);
    expect(state.compilationErrors).toEqual([]);
  });

  it("triggerContract still runs when only the text has an error", async () => {
    const executeInSandbox = vi
      .fn()
      .mockResolvedValueOnce({ state: { count: 0 }, events: [] })
      .mockResolvedValueOnce({ result: {}, state: { count: 2 }, events: [] });
    useAppStore.setState({ executeInSandbox });
    await useAppStore.getState().initContract();

    useAppStore.setState({ error: "Unexpected token in text/grammar.tem.md at line 3" });
    await useAppStore.getState().triggerContract();

    expect(executeInSandbox).toHaveBeenCalledTimes(2);
    expect(useAppStore.getState().executionHistory.map((r) => r.id)).toEqual(["init", "#1"]);
  });

  it("clearExecutionHistory empties the list", () => {
    useAppStore.setState({ executionHistory: [{ id: "init" } as never] });
    useAppStore.getState().clearExecutionHistory();
    expect(useAppStore.getState().executionHistory).toEqual([]);
  });
});
