import useAppStore from "../store/store";
import useDesignV2Store from "../store/designV2Store";
import { STEP_KEY } from "../types/designV2.types";
import { AGENT_INSTRUCTIONS } from "../agent-context";
import type { ModelContextTool } from "./modelContext";

/**
 * In-page WebMCP tools for the Design V2 playground (RFC #1108, option D).
 *
 * The tools act on the one unsaved draft open in the page, so their names say
 * "draft" and carry a `playground_` prefix. That keeps them distinct from
 * apap's MCP tools (getTemplate, trigger-agreement, ...), which act on stored
 * records by ID, when an agent has both connected. snake_case because several
 * agent APIs only accept [a-zA-Z0-9_-] in tool names.
 *
 * This first slice is read-only. Writes (check/apply) and scratch logic runs
 * follow in their own changes.
 */

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false } as const;

/** Draft fields, each named after the file it becomes when the template is saved as a folder. */
const DRAFT_FIELDS = {
  text: "text/grammar.tem.md (TemplateMark)",
  model: "model/*.cto (Concerto)",
  data: "sample.json (an instance of the @template concept)",
  logic: "logic/logic.ts (optional TypeScript)",
  request: "request.json (the next request Simulate sends)",
} as const;

export type DraftPanel = Exclude<keyof typeof DRAFT_FIELDS, "request">;

export interface DraftSnapshot {
  name: string;
  /** Committed sources: what the preview renders and Simulate runs. */
  text: string;
  model: string;
  data: string;
  logic: string;
  request: string;
  /** Contract state after the latest run, as JSON text; empty before init. */
  state: string;
  /** Panels whose editor holds typing not yet committed, so the sources above are about to change. */
  pendingEdits: DraftPanel[];
  /** The step the user is on: "welcome" or a step key such as "text" or "simulate". */
  step: string;
  /** Why the draft does not render right now, or null when it does. */
  renderError: string | null;
  /** Logic compiler diagnostics from the latest compile. */
  logicErrors: { message: string; line?: number; column?: number }[];
}

export function readDraft(): DraftSnapshot {
  const app = useAppStore.getState();
  const view = useDesignV2Store.getState().view;
  const pendingEdits: DraftPanel[] = [];
  if (app.editorValue !== app.templateMarkdown) pendingEdits.push("text");
  if (app.editorModelCto !== app.modelCto) pendingEdits.push("model");
  if (app.editorAgreementData !== app.data) pendingEdits.push("data");
  if (app.editorLogicTs !== app.logicTs) pendingEdits.push("logic");
  return {
    name: app.sampleName,
    text: app.templateMarkdown,
    model: app.modelCto,
    data: app.data,
    logic: app.logicTs,
    request: app.requestJson,
    state: app.executionState,
    pendingEdits,
    step: view === "welcome" ? view : STEP_KEY[view],
    renderError: app.error ?? null,
    logicErrors: app.compilationErrors.map(({ message, line, column }) => ({ message, line, column })),
  };
}

export const playgroundTools: ModelContextTool[] = [
  {
    name: "playground_get_draft",
    title: "Read the template draft",
    description:
      "Returns the Accord Project template open in the playground: TemplateMark text, Concerto model, JSON data, TypeScript logic, the next Simulate request and the current contract state, plus the step the user is on, why the draft does not render (if it doesn't) and any logic compiler errors. Read this before proposing a change. Call playground_get_guide first if you are new to Accord Project templates.",
    inputSchema: NO_INPUT,
    annotations: { readOnlyHint: true },
    execute: () => Promise.resolve(readDraft()),
  },
  {
    name: "playground_get_guide",
    title: "Read the template authoring guide",
    description:
      "Returns the Accord Project authoring guide (the AGENTS.md the playground writes into saved templates), how each draft field maps to a template file, and where to get the Accord Project agent skills.",
    inputSchema: NO_INPUT,
    annotations: { readOnlyHint: true },
    execute: () => Promise.resolve({ guide: AGENT_INSTRUCTIONS, draftFields: DRAFT_FIELDS }),
  },
];
