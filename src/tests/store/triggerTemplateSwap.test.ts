import { describe, it, expect, beforeEach, vi } from "vitest";
import useAppStore, { type ChainStep } from "../../store/store";
import { SAMPLES } from "../../samples";

const initStep: ChainStep = {
  label: "Init",
  request: null,
  priorState: null,
  result: null,
  state: {},
  events: [],
  edited: false,
};

describe("useAppStore - triggerContract when the template is replaced mid-run", () => {
  beforeEach(() => {
    useAppStore.setState({
      compiledLogicJs: "some_code",
      data: "{}",
      requestJson: "{}",
      executionState: "{}",
      executionHistory: [],
      executionChain: [initStep],
      selectedChainIndex: 0,
      isTemplateStateful: true,
      isContractInitialized: true,
      compilationErrors: [],
      isProblemPanelVisible: false,
      rebuild: vi.fn().mockResolvedValue(undefined),
    });
  });

  it("does not add the old template's trigger to the new template's chain", async () => {
    useAppStore.setState({
      executeInSandbox: vi.fn().mockImplementation(async () => {
        // Loading a sample replaces the template (and clears the chain) while the run is in flight.
        await useAppStore.getState().loadSample(SAMPLES[0].NAME);
        return { result: { ok: true }, state: { count: 1 }, events: [] };
      }),
    });

    await useAppStore.getState().triggerContract();

    const state = useAppStore.getState();
    expect(state.executionChain).toEqual([]);
    expect(state.executionHistory).toEqual([]);
    expect(state.executingOperation).toBeNull();
  });

  it("does not report the old template's failed trigger in the new template", async () => {
    useAppStore.setState({
      executeInSandbox: vi.fn().mockImplementation(async () => {
        await useAppStore.getState().loadSample(SAMPLES[0].NAME);
        throw new Error("Trigger failed");
      }),
    });

    await useAppStore.getState().triggerContract();

    const state = useAppStore.getState();
    expect(state.executionHistory).toEqual([]);
    expect(state.compilationErrors).toEqual([]);
    expect(state.isProblemPanelVisible).toBe(false);
    expect(state.executingOperation).toBeNull();
  });
});
