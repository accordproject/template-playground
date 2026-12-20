import { useEffect } from "react";
import { getToolRegistrar, type RegisterTool } from "./modelContext";
import { playgroundTools } from "./tools";

/**
 * Registers the playground's tools with `register` until `signal` aborts.
 * A tool the browser refuses (for example a name another script on the page
 * already registered) is skipped; the others still register.
 */
export function registerPlaygroundTools(register: RegisterTool, signal: AbortSignal): Promise<void> {
  return Promise.all(
    playgroundTools.map((tool) =>
      register(tool, signal).catch((error: unknown) => {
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
    const register = getToolRegistrar();
    if (!register) return;
    const controller = new AbortController();
    void registerPlaygroundTools(register, controller.signal);
    return () => controller.abort();
  }, []);
}
