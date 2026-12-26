import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { ChainStep } from "../../store/store";

const CHAIN_STORAGE_KEY = "contractRunnerChain";

const loadFreshStore = async () => {
  vi.resetModules();
  const mod = await import("../../store/store");
  return mod.default;
};

describe("useAppStore - getInitialChain validation", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it.each([
    { label: "JSON null", raw: "null" },
    { label: "JSON object", raw: "{}" },
    { label: "JSON number", raw: "123" },
    { label: "JSON string", raw: '"hello"' },
    { label: "array containing null", raw: "[null]" },
    { label: "array containing empty object", raw: "[{}]" },
    {
      label: "array containing step with non-array events",
      raw: JSON.stringify([
        {
          label: "Init",
          request: null,
          priorState: null,
          result: null,
          state: {},
          events: "invalid",
          edited: false,
        },
      ]),
    },
    {
      label: "array containing step with null state",
      raw: JSON.stringify([
        {
          label: "Init",
          request: null,
          priorState: null,
          result: null,
          state: null,
          events: [],
          edited: false,
        },
      ]),
    },
  ])("falls back to empty chain and clears storage for $label", async ({ raw }) => {
    localStorage.setItem(CHAIN_STORAGE_KEY, raw);

    const useAppStore = await loadFreshStore();
    const state = useAppStore.getState();

    expect(state.executionChain).toEqual([]);
    expect(state.selectedChainIndex).toBe(-1);
    expect(state.executionState).toBe("");
    expect(state.executionEvents).toBe("");
    expect(state.executionResponse).toBe("");
    expect(localStorage.getItem(CHAIN_STORAGE_KEY)).toBeNull();
  });

  it("falls back to empty chain for invalid JSON syntax", async () => {
    localStorage.setItem(CHAIN_STORAGE_KEY, "{not-valid-json");

    const useAppStore = await loadFreshStore();
    const state = useAppStore.getState();

    expect(state.executionChain).toEqual([]);
    expect(state.selectedChainIndex).toBe(-1);
  });

  it("loads a valid persisted ChainStep array and syncs display fields", async () => {
    const validChain: ChainStep[] = [
      {
        label: "Init",
        request: null,
        priorState: null,
        result: null,
        state: { count: 0 },
        events: [{ $class: "org.acme.InitEvent" }],
        edited: false,
      },
      {
        label: "Trigger 1",
        request: { increment: 2 },
        priorState: { count: 0 },
        result: { message: "updated" },
        state: { count: 2 },
        events: [],
        edited: true,
      },
    ];
    localStorage.setItem(CHAIN_STORAGE_KEY, JSON.stringify(validChain));

    const useAppStore = await loadFreshStore();
    const state = useAppStore.getState();

    expect(state.executionChain).toEqual(validChain);
    expect(state.selectedChainIndex).toBe(1);
    expect(state.executionState).toBe(JSON.stringify({ count: 2 }, null, 2));
    expect(state.executionEvents).toBe("[]");
    expect(state.executionResponse).toBe(JSON.stringify({ message: "updated" }, null, 2));
    expect(localStorage.getItem(CHAIN_STORAGE_KEY)).toBe(JSON.stringify(validChain));
  });
});
