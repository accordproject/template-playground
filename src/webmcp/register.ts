import { useEffect } from "react";
import { getModelContext, type ModelContext } from "./modelContext";
import { playgroundTools } from "./tools";

/**
 * Registers the playground's tools on `modelContext` until `signal` aborts.
 * A tool the browser refuses (for example a name another script on the page
 * already registered) is skipped; the others still register.
 */
export function registerPlaygroundTools(modelContext: ModelContext, signal: AbortSignal): Promise<void> {
  return Promise.all(
    playgroundTools.map((tool) =>
      modelContext.registerTool(tool, { signal }).catch((error: unknown) => {
        if (signal.aborted) return;
        console.warn(`[WebMCP] could not register ${tool.name}:`, error);
      }),
    ),
  ).then(() => undefined);
}

/**
 * Exposes the playground tools to the user's agent while the calling
 * component is mounted, in browsers that implement WebMCP. Elsewhere it does
 * nothing.
 */
export function useWebMcpTools(): void {
  useEffect(() => {
    const modelContext = getModelContext();
    if (!modelContext) return;
    const controller = new AbortController();
    void registerPlaygroundTools(modelContext, controller.signal);
    return () => controller.abort();
  }, []);
}
