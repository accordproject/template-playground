/**
 * The slice of the WebMCP API the playground uses, typed locally so the rest
 * of the app never touches it directly. The API keeps moving
 * (navigator.modelContext → document.modelContext → window.toolManager);
 * when it moves again, this is the only file that changes.
 *
 * Spec: https://webmachinelearning.github.io/webmcp/ (W3C CG draft).
 * Browsers: Chrome behind chrome://flags/#enable-webmcp-testing or an origin
 * trial, Edge behind an origin trial. Without one of those there is no API,
 * and the playground registers nothing.
 */

export interface ToolAnnotations {
  readOnlyHint?: boolean;
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
}

/** A playground tool, in the flat shape document.modelContext takes. */
export interface WebMcpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  annotations?: ToolAnnotations;
  /** Resolves to any JSON-serialisable value; the browser serialises it for the agent. */
  execute: (input: Record<string, unknown>, options: { signal: AbortSignal }) => Promise<unknown>;
}

/** Registers `tool` until `signal` aborts, whichever API the browser has. */
export type RegisterTool = (tool: WebMcpTool, signal: AbortSignal) => Promise<void>;

/** document.modelContext, as Chrome 159 ships it. */
interface ModelContext {
  registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => Promise<void>;
}

/**
 * window.toolManager, which the spec moved registration to on 14 Dec 2026
 * (webmachinelearning/webmcp#416). It takes the description, schemas and
 * annotations grouped under naturalLanguageProperties.
 */
interface ToolManager {
  registerTool: (
    tool: {
      name: string;
      naturalLanguageProperties: Pick<WebMcpTool, "title" | "description" | "inputSchema" | "outputSchema" | "annotations">;
      execute: WebMcpTool["execute"];
    },
    options?: { signal?: AbortSignal },
  ) => Promise<void>;
}

type WebMcpWindow = { toolManager?: Partial<ToolManager>; document?: { modelContext?: Partial<ModelContext> } };

/**
 * Returns a function that registers tools with the browser's WebMCP API, or
 * null when it has none. window.toolManager is preferred when both exist.
 * Feature detection only: no polyfill, so browsers without WebMCP see no
 * change at all.
 */
export function getToolRegistrar(
  win: WebMcpWindow | undefined = globalThis.window as unknown as WebMcpWindow | undefined,
): RegisterTool | null {
  const toolManager = win?.toolManager;
  if (typeof toolManager?.registerTool === "function") {
    const manager = toolManager as ToolManager;
    return ({ name, execute, ...naturalLanguageProperties }, signal) =>
      manager.registerTool({ name, naturalLanguageProperties, execute }, { signal });
  }
  const modelContext = win?.document?.modelContext;
  if (typeof modelContext?.registerTool === "function") {
    const context = modelContext as ModelContext;
    return (tool, signal) => context.registerTool(tool, { signal });
  }
  return null;
}
