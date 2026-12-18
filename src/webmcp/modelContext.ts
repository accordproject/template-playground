/**
 * The slice of the WebMCP API the playground uses, typed locally so the rest
 * of the app never touches it directly. The API has moved once already
 * (navigator.modelContext → document.modelContext); if it moves again, this
 * is the only file that changes.
 *
 * Spec: https://webmachinelearning.github.io/webmcp/ (W3C CG draft).
 * Browsers: Chrome behind an origin trial or
 * chrome://flags/#enable-webmcp-testing, Edge behind an origin trial.
 */

export interface ToolAnnotations {
  readOnlyHint?: boolean;
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
}

export interface ModelContextTool {
  name: string;
  title?: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: ToolAnnotations;
  /** Resolves to any JSON-serialisable value; the browser serialises it for the agent. */
  execute: (input: Record<string, unknown>, options: { signal: AbortSignal }) => Promise<unknown>;
}

export interface ModelContext {
  /** Aborting `signal` unregisters the tool. */
  registerTool: (tool: ModelContextTool, options?: { signal?: AbortSignal }) => Promise<void>;
}

/**
 * Returns the document's ModelContext when the browser exposes WebMCP, or
 * null. Feature detection only: no polyfill, so browsers without WebMCP see
 * no change at all.
 */
export function getModelContext(doc: Document | undefined = globalThis.document): ModelContext | null {
  const candidate = (doc as (Document & { modelContext?: Partial<ModelContext> }) | undefined)?.modelContext;
  return typeof candidate?.registerTool === "function" ? (candidate as ModelContext) : null;
}
