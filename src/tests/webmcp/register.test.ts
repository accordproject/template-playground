import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { getToolRegistrar, type WebMcpTool } from "../../webmcp/modelContext";
import { registerPlaygroundTools, useWebMcpTools } from "../../webmcp/register";
import { playgroundTools } from "../../webmcp/tools";

type Registered = Map<string, Record<string, unknown>>;

/** A registerTool that records what is registered, and drops it when the signal aborts. */
function fakeRegisterTool(registered: Registered, refuse: string[] = []) {
  return vi.fn((tool: Record<string, unknown> & { name: string }, options?: { signal?: AbortSignal }) => {
    if (refuse.includes(tool.name)) return Promise.reject(new DOMException("duplicate", "InvalidStateError"));
    registered.set(tool.name, tool);
    options?.signal?.addEventListener("abort", () => registered.delete(tool.name));
    return Promise.resolve();
  });
}

/** document.modelContext, as Chrome 159 ships it. */
function fakeModelContext(refuse: string[] = []) {
  const registered: Registered = new Map();
  return { modelContext: { registerTool: fakeRegisterTool(registered, refuse) }, registered };
}

/** window.toolManager, as the spec has it since webmachinelearning/webmcp#416. */
function fakeToolManager() {
  const registered: Registered = new Map();
  return { toolManager: { registerTool: fakeRegisterTool(registered) }, registered };
}

const setOn = (target: object, key: string, value: unknown) =>
  Object.defineProperty(target, key, { value, configurable: true });

afterEach(() => {
  delete (document as { modelContext?: unknown }).modelContext;
  delete (window as { toolManager?: unknown }).toolManager;
  vi.restoreAllMocks();
});

const signal = () => new AbortController().signal;
const sampleTool: WebMcpTool = {
  name: "sample",
  title: "Sample",
  description: "A sample tool.",
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
  annotations: { readOnlyHint: true },
  execute: () => Promise.resolve(null),
};

describe("getToolRegistrar", () => {
  it("is null when the browser has no WebMCP", () => {
    expect(getToolRegistrar()).toBeNull();
  });

  it("is null when neither API can register tools", () => {
    setOn(document, "modelContext", {});
    setOn(window, "toolManager", {});
    expect(getToolRegistrar()).toBeNull();
  });

  it("registers on document.modelContext with the tool as it is", async () => {
    const { modelContext, registered } = fakeModelContext();
    setOn(document, "modelContext", modelContext);
    await getToolRegistrar()?.(sampleTool, signal());
    expect(registered.get("sample")).toBe(sampleTool);
  });

  it("registers on window.toolManager with the metadata under naturalLanguageProperties", async () => {
    const { toolManager, registered } = fakeToolManager();
    setOn(window, "toolManager", toolManager);
    await getToolRegistrar()?.(sampleTool, signal());
    expect(registered.get("sample")).toEqual({
      name: "sample",
      naturalLanguageProperties: {
        title: "Sample",
        description: "A sample tool.",
        inputSchema: { type: "object" },
        outputSchema: { type: "object" },
        annotations: { readOnlyHint: true },
      },
      execute: sampleTool.execute,
    });
  });

  it("prefers window.toolManager when the browser has both", async () => {
    const manager = fakeToolManager();
    const context = fakeModelContext();
    setOn(window, "toolManager", manager.toolManager);
    setOn(document, "modelContext", context.modelContext);
    await getToolRegistrar()?.(sampleTool, signal());
    expect(manager.registered.has("sample")).toBe(true);
    expect(context.registered.size).toBe(0);
  });
});

describe("registerPlaygroundTools", () => {
  it("registers every tool and unregisters them all when the signal aborts", async () => {
    const { modelContext, registered } = fakeModelContext();
    setOn(document, "modelContext", modelContext);
    const controller = new AbortController();
    await registerPlaygroundTools(getToolRegistrar()!, controller.signal);
    expect([...registered.keys()]).toEqual(playgroundTools.map((t) => t.name));
    controller.abort();
    expect(registered.size).toBe(0);
  });

  it("still registers the other tools when the browser refuses one", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { modelContext, registered } = fakeModelContext(["playground_get_guide"]);
    setOn(document, "modelContext", modelContext);
    await registerPlaygroundTools(getToolRegistrar()!, signal());
    expect([...registered.keys()]).toEqual(
      playgroundTools.map((t) => t.name).filter((name) => name !== "playground_get_guide"),
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("playground_get_guide"), expect.anything());
  });
});

describe("useWebMcpTools", () => {
  it("does nothing in a browser without WebMCP", () => {
    expect(() => renderHook(() => useWebMcpTools()).unmount()).not.toThrow();
  });

  it.each([
    ["document.modelContext", () => {
      const { modelContext, registered } = fakeModelContext();
      setOn(document, "modelContext", modelContext);
      return registered;
    }],
    ["window.toolManager", () => {
      const { toolManager, registered } = fakeToolManager();
      setOn(window, "toolManager", toolManager);
      return registered;
    }],
  ])("registers the tools on %s on mount and removes them on unmount", async (_api, install) => {
    const registered = install();
    const { unmount } = renderHook(() => useWebMcpTools());
    await vi.waitFor(() => expect(registered.size).toBe(playgroundTools.length));
    unmount();
    expect(registered.size).toBe(0);
  });
});
