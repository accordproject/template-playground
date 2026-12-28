import useAppStore, {
  convertCiceroMark,
  currentRenderRevision,
  formatError,
  renderCiceroMark,
} from "../store/store";
import { RebuildRenderError, RebuildSupersededError } from "../store/rebuildSandbox";
import type { RebuildErrorStage } from "../constants/rebuildSandbox";
import { pendingLogic } from "../editors/logicSource";
import { ensureLogicCompiles } from "../components/designV2/useCompileOnArrival";
import { commitDraft, recordAgentChange, useAgentChangeStore } from "./agentChange";
import { compileErrors, type LogicDiagnostic } from "./logicErrors";

/**
 * Checking and applying a draft change from the user's agent (RFC #1108,
 * option D, slice 2).
 *
 * Both take any of `{ text, model, data }`, lay them over the committed
 * draft and render the result in the rendering sandbox, away from the
 * user's own renders (`isolated`, see RebuildOptions). Check stops there.
 * Apply commits every field in one store update, and only if the draft
 * renders and is still the one the agent read (`revision`, from
 * playground_get_draft), so the user never sees a half-applied change and an
 * agent never overwrites an edit it has not seen.
 *
 * Every failure is an ordinary result in apap's error envelope, not a
 * thrown exception, so the agent can read the code and fix its change. The
 * one exception is a cancelled call, which rejects with the signal's reason
 * and changes nothing.
 */

/** The draft fields an agent can write, named as in playground_get_draft. */
export type DraftField = "text" | "model" | "data";
export type DraftEdit = Partial<Record<DraftField, string>>;

export const DRAFT_FIELDS: readonly DraftField[] = ["text", "model", "data"];

/**
 * Names this page load. currentRenderRevision() restarts at 0 on every
 * load, so a revision read before a reload could match a different draft
 * after it; prefixing the page's id means it never does. Made with
 * getRandomValues because randomUUID is missing on plain-HTTP origins, and
 * this module loads with Design V2 whether or not the browser has WebMCP.
 */
const PAGE_ID = globalThis.crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, "0");

/** The revision an agent sees for the draft's render revision `n` (the current one by default). */
export const draftRevision = (n: number = currentRenderRevision()): string => `${PAGE_ID}.${n}`;

/**
 * Upper bound for one field, in UTF-16 code units. Far above any real
 * template, and low enough that a runaway agent cannot freeze the page with
 * a huge render (the WebMCP spec suggests capping inputs).
 */
export const MAX_FIELD_LENGTH = 512 * 1024;

export type DraftErrorCode =
  /** The input is not `{ text?, model?, data?, revision? }` with at least one field, of strings within the size cap. */
  | "INVALID_INPUT"
  /** TemplateMark that does not parse or does not match the model, or a formula that does not compile. */
  | "TEXT_INVALID"
  /** A Concerto model that does not parse or validate, or has no @template concept. */
  | "MODEL_INVALID"
  /** Data that is not JSON, or not a valid instance of the @template concept. */
  | "DATA_INVALID"
  /** Any other render failure: a formula that throws when it runs, or the sandbox failing. */
  | "RENDER_FAILED"
  /** The draft is not the revision the agent read (the user or an earlier apply changed it), the user changed it while the change was checked, the template was replaced while its logic compiled, or the user undid the change before the call answered. */
  | "DRAFT_CHANGED";

export interface DraftError {
  isError: true;
  error: { code: DraftErrorCode; message: string; details?: Record<string, unknown> };
}

export interface DraftCheckResult {
  /** The agreement the draft renders, as Markdown. */
  markdown: string;
  /** The fields the input changed (a field equal to the committed one is not listed). */
  changed: DraftField[];
}

export interface DraftApplyResult extends DraftCheckResult {
  /** Whether the user can undo the change from the playground. False when nothing changed. */
  undoable: boolean;
  /** The draft's revision after the change, for the next apply. */
  revision: string;
  /**
   * Present when the change touched the model and the draft has logic: the
   * logic is compiled again against the new model, and these are its errors
   * (empty when it compiles), so Simulate never runs logic built for the old one.
   */
  logicErrors?: LogicDiagnostic[];
}

const draftError = (
  code: DraftErrorCode,
  message: string,
  details?: Record<string, unknown>,
): DraftError => ({ isError: true, error: { code, message, ...(details ? { details } : {}) } });

const draftChanged = (details?: Record<string, unknown>) =>
  draftError(
    "DRAFT_CHANGED",
    "The draft is no longer the revision you read: the user edited it, or an earlier change of yours did. Nothing was applied; call playground_get_draft again and redo the change on top of what is there now.",
    details,
  );

interface ParsedEdit {
  edit: DraftEdit;
  /** The revision the agent read, when it passed one. */
  revision?: string;
}

/** Reads `{ text?, model?, data?, revision? }`, refusing anything else. */
export function parseDraftEdit(input: unknown, { requireRevision = false } = {}): ParsedEdit | DraftError {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return draftError("INVALID_INPUT", "Pass an object with any of text, model and data.");
  }
  const record = input as Record<string, unknown>;
  const unknownKeys = Object.keys(record).filter((key) => key !== "revision" && !DRAFT_FIELDS.includes(key as DraftField));
  if (unknownKeys.length > 0) {
    return draftError(
      "INVALID_INPUT",
      `Unknown field(s): ${unknownKeys.join(", ")}. Only text, model and data can be written; logic and the request cannot.`,
      { fields: unknownKeys },
    );
  }
  const { revision } = record;
  if (revision === undefined ? requireRevision : typeof revision !== "string" || revision === "") {
    return draftError(
      "INVALID_INPUT",
      "Pass revision: the revision playground_get_draft returned, so a change is never applied over an edit you have not seen.",
      { field: "revision" },
    );
  }
  const edit: DraftEdit = {};
  for (const field of DRAFT_FIELDS) {
    const value = record[field];
    if (value === undefined) continue;
    if (typeof value !== "string") {
      return draftError(
        "INVALID_INPUT",
        `${field} must be a string${field === "data" ? " of JSON text" : ""}.`,
        { panel: field },
      );
    }
    if (value.length > MAX_FIELD_LENGTH) {
      return draftError("INVALID_INPUT", `${field} is longer than ${MAX_FIELD_LENGTH} characters.`, {
        panel: field,
        limit: MAX_FIELD_LENGTH,
      });
    }
    edit[field] = value;
  }
  if (Object.keys(edit).length === 0) {
    return draftError("INVALID_INPUT", "Pass at least one of text, model and data.");
  }
  return { edit, ...(revision === undefined ? {} : { revision: revision as string }) };
}

/** The committed draft, which the preview renders. */
export function committedDraft(): Record<DraftField, string> {
  const { templateMarkdown, modelCto, data } = useAppStore.getState();
  return { text: templateMarkdown, model: modelCto, data };
}

/** Fields whose editor holds typing that is not committed yet. */
function fieldsWithPendingEdits(): DraftField[] {
  const app = useAppStore.getState();
  const pending: DraftField[] = [];
  if (app.editorValue !== app.templateMarkdown) pending.push("text");
  if (app.editorModelCto !== app.modelCto) pending.push("model");
  if (app.editorAgreementData !== app.data) pending.push("data");
  return pending;
}

/** The error for an apply that would replace typing not committed yet, if it would. */
function typingInFields(edit: DraftEdit): DraftError | undefined {
  const typing = fieldsWithPendingEdits().filter((field) => edit[field] !== undefined);
  if (typing.length === 0) return undefined;
  return draftError(
    "DRAFT_CHANGED",
    `The user has unsaved typing in ${typing.join(", ")}. Read the draft again once they stop, and redo the change on top of it.`,
    { pendingEdits: typing },
  );
}

export interface RenderErrorClass {
  code: DraftErrorCode;
  /** The field at fault, when it is known. */
  panel?: DraftField;
}

/** The code for each step the rendering worker reports as failed (see RebuildErrorStage). */
const STAGE_CLASSES: Record<RebuildErrorStage, RenderErrorClass> = {
  model: { code: "MODEL_INVALID", panel: "model" },
  text: { code: "TEXT_INVALID", panel: "text" },
  data: { code: "DATA_INVALID", panel: "data" },
  // A formula that compiled but threw when it ran: not invalid text, but the text holds it.
  formula: { code: "RENDER_FAILED", panel: "text" },
};

/**
 * Errors the validators throw in the page, before the render reaches the
 * sandbox. Their prefixes are fixed strings, so they survive minification.
 */
const VALIDATOR_ERRORS: Array<[RegExp, RenderErrorClass]> = [
  [/^Error: Invalid CTO model\b/, STAGE_CLASSES.model],
  [/^Error: Invalid JSON data\b/, STAGE_CLASSES.data],
];

/** The leading text of an error as the validators throw it or the sandbox posts it (see serializeRebuildError). */
function errorHead(error: unknown): string {
  if (typeof error === "string") return error;
  if (Array.isArray(error)) return error.length > 0 ? errorHead(error[0]) : "";
  if (error instanceof Error) return String(error);
  if (error && typeof error === "object") {
    const { message, renderedMessage } = error as { message?: unknown; renderedMessage?: unknown };
    if (typeof message === "string") return message;
    if (typeof renderedMessage === "string") return renderedMessage;
  }
  return String(error);
}

/**
 * Which field a render error belongs to. A failure in the sandbox carries
 * the step that failed, which the worker works out from where the error
 * was thrown and with instanceof, never from class names: production builds
 * minify those ("ValidationException" becomes a letter or two). The
 * validators' errors are recognised by their prefix. Anything else is a
 * render failure, not blamed on a field.
 */
export function classifyRenderError(error: unknown): RenderErrorClass {
  if (error instanceof RebuildRenderError) {
    return error.stage ? STAGE_CLASSES[error.stage] : { code: "RENDER_FAILED" };
  }
  const head = errorHead(error).trimStart();
  return VALIDATOR_ERRORS.find(([pattern]) => pattern.test(head))?.[1] ?? { code: "RENDER_FAILED" };
}

/**
 * The 1-based position in the field at fault, when the message gives one
 * ("line 2 column 31"). The engine's "line -1 column -1" and a formula's
 * position in generated code ("line 801, col 10") are left out.
 */
export function errorPosition(message: string): { line: number; column: number } | undefined {
  const match = /\bline (\d+),? column (\d+)/i.exec(message);
  if (!match) return undefined;
  const [line, column] = [Number(match[1]), Number(match[2])];
  return line > 0 && column > 0 ? { line, column } : undefined;
}

/**
 * How many times a render is retried when a render of the user's replaced
 * its worker. Each retry waits for the user's renders to finish first, so
 * one retry is nearly always enough; running out means the user is typing.
 */
const SUPERSEDED_RETRIES = 3;

type Rendered = { ok: true; markdown: string; html: string } | { ok: false; error: DraftError };

async function renderDraft(
  sources: Record<DraftField, string>,
  withHtml: boolean,
  signal?: AbortSignal,
): Promise<Rendered> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      const ciceroMark = await renderCiceroMark(sources.text, sources.model, sources.data, { isolated: true });
      const markdownTransform = import("@accordproject/markdown-transform");
      const [markdown, html] = await Promise.all([
        convertCiceroMark(ciceroMark, "markdown", markdownTransform),
        withHtml ? convertCiceroMark(ciceroMark, "html", markdownTransform) : Promise.resolve(""),
      ]);
      return { ok: true, markdown, html };
    } catch (error: unknown) {
      if (error instanceof RebuildSupersededError) {
        if (attempt < SUPERSEDED_RETRIES) continue;
        // The user's own renders kept taking the worker: they are editing.
        return { ok: false, error: draftChanged() };
      }
      const message = formatError(error instanceof RebuildRenderError ? error.serialized : error);
      const { code, panel } = classifyRenderError(error);
      const details = { ...(panel ? { panel } : {}), ...errorPosition(message) };
      return { ok: false, error: draftError(code, message, Object.keys(details).length > 0 ? details : undefined) };
    }
  }
}

const changedFields = (edit: DraftEdit, base: Record<DraftField, string>): DraftField[] =>
  DRAFT_FIELDS.filter((field) => edit[field] !== undefined && edit[field] !== base[field]);

/**
 * Renders the committed draft with `input` laid over it. Never touches the
 * store. With a revision, fails with DRAFT_CHANGED if the draft is not that
 * revision; without one, it checks against the draft as it is.
 */
export async function checkDraft(input: unknown, signal?: AbortSignal): Promise<DraftCheckResult | DraftError> {
  const parsed = parseDraftEdit(input);
  if ("isError" in parsed) return parsed;
  const revision = currentRenderRevision();
  if (parsed.revision !== undefined && parsed.revision !== draftRevision(revision)) {
    return draftChanged({ revision: draftRevision(revision) });
  }
  const base = committedDraft();
  const rendered = await renderDraft({ ...base, ...parsed.edit }, false, signal);
  signal?.throwIfAborted();
  if (!rendered.ok) return rendered.error;
  // The draft it was laid over is gone, so the result says nothing about the draft now.
  if (currentRenderRevision() !== revision) return draftChanged({ revision: draftRevision() });
  return { markdown: rendered.markdown, changed: changedFields(parsed.edit, base) };
}

/** Applies run one at a time, so two of them never interleave their checks and commits. */
let applyQueue: Promise<unknown> = Promise.resolve();

/**
 * Checks `input` like checkDraft, then commits it to the store in one
 * update, unless the draft is not the revision the agent read, the user
 * changed it meanwhile, or `signal` aborted. Applies run one at a time.
 */
export function applyDraft(input: unknown, signal?: AbortSignal): Promise<DraftApplyResult | DraftError> {
  const run = applyQueue.then(() => applyNow(input, signal));
  applyQueue = run.catch(() => undefined);
  return run;
}

async function applyNow(input: unknown, signal?: AbortSignal): Promise<DraftApplyResult | DraftError> {
  signal?.throwIfAborted();
  const parsed = parseDraftEdit(input, { requireRevision: true });
  if ("isError" in parsed) return parsed;
  const { edit } = parsed;

  const revision = currentRenderRevision();
  if (parsed.revision !== draftRevision(revision)) return draftChanged({ revision: draftRevision(revision) });

  const typing = typingInFields(edit);
  if (typing) return typing;

  const base = committedDraft();
  const changed = changedFields(edit, base);
  const rendered = await renderDraft({ ...base, ...edit }, true, signal);
  // A call cancelled while it rendered (or the tools withdrawn, see register.ts) commits nothing.
  signal?.throwIfAborted();
  if (!rendered.ok) return rendered.error;

  /*
   * The revision moves on every change to the text, model or data, even
   * one that is undone, so this also catches an edit and Undo made while
   * the draft rendered.
   */
  if (currentRenderRevision() !== revision) return draftChanged({ revision: draftRevision() });
  // Typing does not move the revision until it is committed, so look again: the user may have started while it rendered.
  const typingSince = typingInFields(edit);
  if (typingSince) return typingSince;
  if (changed.length === 0) {
    return { markdown: rendered.markdown, changed, undoable: false, revision: draftRevision(revision) };
  }

  /*
   * While nothing else has touched the draft since the agent's previous
   * change, this one joins it: Undo then puts back the draft as it was
   * before either, not just before the latest.
   */
  const earlier = useAgentChangeStore.getState().change;
  const joined = earlier && earlier.revision === revision ? earlier.previous : {};
  const previous: DraftEdit = { ...joined };
  for (const field of changed) if (!(field in previous)) previous[field] = base[field];

  commitDraft(edit);
  const committedRevision = currentRenderRevision();
  // The preview shows the render just checked, at once; the rebuild below
  // supersedes any render of the old sources that is still in flight.
  useAppStore.setState({ agreementHtml: rendered.html, agreementRevision: committedRevision, error: undefined });
  recordAgentChange({
    previous,
    fields: DRAFT_FIELDS.filter((field) => field in previous),
    revision: committedRevision,
  });
  void useAppStore.getState().rebuild();

  const result: DraftApplyResult = {
    markdown: rendered.markdown,
    changed,
    undoable: true,
    revision: draftRevision(committedRevision),
  };
  if (changed.includes("model") && pendingLogic(useAppStore.getState().editorLogicTs) !== null) {
    // The logic is type-checked against the model; without this, Simulate would keep running logic built for the old one.
    const compiled = await ensureLogicCompiles();
    if (signal?.aborted) {
      /*
       * Cancelled while the logic compiled: the call has not answered, so
       * the change is taken back, as if it had been cancelled before the
       * commit. If the user has edited on top of it meanwhile, or is typing
       * in it, it is theirs now and stays.
       */
      const own: DraftEdit = {};
      for (const field of changed) own[field] = base[field];
      if (currentRenderRevision() === committedRevision && !typingInFields(own)) {
        commitDraft(own);
        recordAgentChange(earlier && earlier.revision === revision ? { ...earlier, revision: currentRenderRevision() } : null);
        void useAppStore.getState().rebuild();
        void ensureLogicCompiles();
      }
      signal.throwIfAborted();
    }
    if (compiled === "cancelled") {
      // The template was replaced while its logic compiled; the change went with the old template.
      recordAgentChange(null);
      return draftChanged({ revision: draftRevision() });
    }
    // The user clicked Undo while the logic compiled, so the change is not there to report as applied.
    const now = committedDraft();
    if (
      currentRenderRevision() !== committedRevision &&
      changed.every((field) => now[field] === previous[field]) &&
      changed.some((field) => now[field] !== edit[field])
    ) {
      return draftError(
        "DRAFT_CHANGED",
        "The change was applied, but the user undid it. Ask the user before trying it again, and call playground_get_draft first.",
        { undone: true, revision: draftRevision() },
      );
    }
    result.logicErrors = compileErrors(useAppStore.getState().compilationErrors);
  }
  return result;
}
