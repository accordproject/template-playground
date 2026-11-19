import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { getModelContext, type ModelContext } from "../../webmcp/modelContext";
import { registerPlaygroundTools, useWebMcpTools } from "../../webmcp/register";
import { playgroundTools } from "../../webmcp/tools";

/** A stand-in for document.modelContext that records which tools are registered. */
function fakeModelContext(refuse: string[] = []) {
  const registered = new Set<string>();
  const modelContext: ModelContext = {
    registerTool: vi.fn((tool, options) => {
      if (refuse.includes(tool.name)) return Promise.reject(new DOMException("duplicate", "InvalidStateError"));
      registered.add(tool.name);
      options?.signal?.addEventListener("abort", () => registered.delete(tool.name));
      return Promise.resolve();
    }),
  };
  return { modelContext, registered };
}

const setDocumentModelContext = (value: unknown) =>
  Object.defineProperty(document, "modelContext", { value, configurable: true });

afterEach(() => {
  delete (document as { modelContext?: unknown }).modelContext;
  vi.restoreAllMocks();
});

describe("getModelContext", () => {
  it("is null when the browser has no WebMCP", () => {
    expect(getModelContext()).toBeNull();
  });

  it("is null when modelContext has no registerTool", () => {
    setDocumentModelContext({});
    expect(getModelContext()).toBeNull();
  });

  it("returns document.modelContext when it can register tools", () => {
    const { modelContext } = fakeModelContext();
    setDocumentModelContext(modelContext);
    expect(getModelContext()).toBe(modelContext);
  });
});

describe("registerPlaygroundTools", () => {
  it("registers every tool and unregisters them all when the signal aborts", async () => {
    const { modelContext, registered } = fakeModelContext();
    const controller = new AbortController();
    await registerPlaygroundTools(modelContext, controller.signal);
    expect([...registered]).toEqual(playgroundTools.map((t) => t.name));
    controller.abort();
    expect(registered.size).toBe(0);
  });

  it("still registers the other tools when the browser refuses one", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { modelContext, registered } = fakeModelContext(["playground_get_guide"]);
    await registerPlaygroundTools(modelContext, new AbortController().signal);
    expect([...registered]).toEqual(["playground_get_draft"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("playground_get_guide"), expect.anything());
  });
});

describe("useWebMcpTools", () => {
  it("does nothing in a browser without WebMCP", () => {
    expect(() => renderHook(() => useWebMcpTools()).unmount()).not.toThrow();
  });

  it("registers the tools on mount and removes them on unmount", async () => {
    const { modelContext, registered } = fakeModelContext();
    setDocumentModelContext(modelContext);
    const { unmount } = renderHook(() => useWebMcpTools());
    await vi.waitFor(() => expect(registered.size).toBe(playgroundTools.length));
    unmount();
    expect(registered.size).toBe(0);
  });
});
