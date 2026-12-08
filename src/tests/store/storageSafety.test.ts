import { describe, it, expect, afterEach, vi } from "vitest";
import { LLMMode } from "../../ai-assistant/llmProviders";

describe("useAppStore - localStorage safety", () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage");

  afterEach(() => {
    vi.resetModules();
    if (originalDescriptor) {
      Object.defineProperty(window, "localStorage", originalDescriptor);
    }
  });

  it("initializes defaults and updates state when window.localStorage throws SecurityError", async () => {
    vi.resetModules();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Access is denied for this document.", "SecurityError");
      },
    });

    const { default: useAppStore } = await import("../../store/store");
    const state = useAppStore.getState();

    expect(state.backgroundColor).toBe("#ffffff");
    expect(state.textColor).toBe("#121212");
    expect(state.showLineNumbers).toBe(true);
    expect(state.llmExecutionMode).toBe(LLMMode.Disabled);

    expect(() => {
      useAppStore.getState().toggleDarkMode();
      useAppStore.getState().setShowLineNumbers(false);
      useAppStore.getState().setLLMExecutionMode(LLMMode.Fallback);
      useAppStore.getState().setEditorsVisible(false);
    }).not.toThrow();

    const updated = useAppStore.getState();
    expect(updated.backgroundColor).toBe("#121212");
    expect(updated.showLineNumbers).toBe(false);
    expect(updated.llmExecutionMode).toBe(LLMMode.Fallback);
    expect(updated.isEditorsVisible).toBe(false);
  });

  it("initializes defaults and updates state when window.localStorage is undefined", async () => {
    vi.resetModules();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: undefined,
    });

    const { default: useAppStore } = await import("../../store/store");

    expect(() => {
      useAppStore.getState().toggleDarkMode();
      useAppStore.getState().setShowLineNumbers(false);
      useAppStore.getState().setLLMExecutionMode(LLMMode.Force);
    }).not.toThrow();

    const updated = useAppStore.getState();
    expect(updated.backgroundColor).toBe("#121212");
    expect(updated.showLineNumbers).toBe(false);
    expect(updated.llmExecutionMode).toBe(LLMMode.Force);
  });
});
