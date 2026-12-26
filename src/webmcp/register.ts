import { useEffect } from "react";
import { getToolRegistrar, type RegisterTool, type WebMcpTool } from "./modelContext";
import { playgroundTools } from "./tools";

/**
 * A signal that aborts when either `a` or `b` does, with that one's reason.
 * `release` stops following them; without it, a long-lived source would keep
 * a listener for every signal ever made from it.
 */
function eitherSignal(a: AbortSignal, b: AbortSignal): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController();
  const abort = (event: Event) => controller.abort((event.target as AbortSignal).reason);
  for (const source of [a, b]) {
    if (source.aborted) controller.abort(source.reason);
    else source.addEventListener("abort", abort, { once: true });
  }
  return {
    signal: controller.signal,
    release: () => {
      for (const source of [a, b]) source.removeEventListener("abort", abort);
    },
  };
}

/**
 * `tool`, with each call also cancelled when `registration` aborts: once the
 * tools are withdrawn (the user switched to the classic playground), a call
 * still in flight must not change the draft behind a page that no longer
 * shows the notice to undo it.
 */
const boundTo = (tool: WebMcpTool, registration: AbortSignal): WebMcpTool => ({
  ...tool,
  execute: async (input, { signal }) => {
    const either = eitherSignal(signal, registration);
    try {
      return await tool.execute(input, { signal: either.signal });
    } finally {
      either.release();
    }
  },
});

/**
 * Registers the playground's tools with `register` until `signal` aborts,
 * which also cancels their calls in flight. A tool the browser refuses (for
 * example a name another script on the page already registered) is skipped;
 * the others still register.
 */
export function registerPlaygroundTools(register: RegisterTool, signal: AbortSignal): Promise<void> {
  return Promise.all(
    playgroundTools.map((tool) =>
      register(boundTo(tool, signal), signal).catch((error: unknown) => {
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
