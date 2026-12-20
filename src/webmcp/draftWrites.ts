import useAppStore, {
  convertCiceroMark,
  currentRenderRevision,
  formatError,
  renderCiceroMark,
} from "../store/store";
import { RebuildSupersededError } from "../store/rebuildSandbox";
import { commitDraft, recordAgentChange } from "./agentChange";

/**
 * Checking and applying a draft change from the user's agent (RFC #1108,
 * option D, slice 2).
 *
 * Both take any of `{ text, model, data }`, lay them over the committed
 * draft and render the result in the rendering sandbox, away from the
 * user's own renders (`isolated`, see RebuildOptions). Check stops there.
 * Apply commits every field in one store update, and only if the draft
 * renders and the user did not change it meanwhile, so the user never sees
 * a half-applied change and an agent never overwrites their typing.
 *
 * Every failure is an ordinary result in apap's error envelope, not a
 * thrown exception, so the agent can read the code and fix its change.
 */

/** The draft fields an agent can write, named as in playground_get_draft. */
export type DraftField = "text" | "model" | "data";
export type DraftEdit = Partial<Record<DraftField, string>>;

export const DRAFT_FIELDS: readonly DraftField[] = ["text", "model", "data"];

/**
 * Upper bound for one field, in UTF-16 code units. Far above any real
 * template, and low enough that a runaway agent cannot freeze the page with
 * a huge render (the WebMCP spec suggests capping inputs).
 */
export const MAX_FIELD_LENGTH = 512 * 1024;

export type DraftErrorCode =
  /** The input is not a non-empty `{ text?, model?, data? }` of strings within the size cap. */
  | "INVALID_INPUT"
  /** TemplateMark that does not parse, or does not match the model. */
  | "TEXT_INVALID"
  /** A Concerto model that does not parse or validate. */
  | "MODEL_INVALID"
  /** Data that is not JSON, or not a valid instance of the @template concept. */
  | "DATA_INVALID"
  /** Any other render failure: a formula that throws, or the sandbox failing. */
  | "RENDER_FAILED"
  /** The user edited the draft while the change was being checked, or has unsaved typing in a field it writes. */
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
}

const draftError = (
  code: DraftErrorCode,
  message: string,
  details?: Record<string, unknown>,
): DraftError => ({ isError: true, error: { code, message, ...(details ? { details } : {}) } });

/** Reads `{ text?, model?, data? }`, refusing anything else. */
export function parseDraftEdit(input: unknown): DraftEdit | DraftError {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return draftError("INVALID_INPUT", "Pass an object with any of text, model and data.");
  }
  const unknownKeys = Object.keys(input).filter((key) => !DRAFT_FIELDS.includes(key as DraftField));
  if (unknownKeys.length > 0) {
    return draftError(
      "INVALID_INPUT",
      `Unknown field(s): ${unknownKeys.join(", ")}. Only text, model and data can be written; logic and the request cannot.`,
      { fields: unknownKeys },
    );
  }
  const edit: DraftEdit = {};
  for (const field of DRAFT_FIELDS) {
    const value = (input as Record<string, unknown>)[field];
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
  return edit;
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

/**
 * Which field a render error belongs to. The patterns follow the messages
 * validateBeforeRebuild, Concerto and the template engine produce, and the
 * Data step's errorPane; anything unrecognised is a render failure, not
 * blamed on a field.
 */
export function classifyRenderError(message: string): DraftErrorCode {
  if (/Invalid CTO model|@template decorator|^c:/im.test(message)) return "MODEL_INVALID";
  if (/grammar\.tem\.md/i.test(message)) return "TEXT_INVALID";
  if (/Invalid JSON data|Model violation|instance|\$class|required field/i.test(message)) return "DATA_INVALID";
  return "RENDER_FAILED";
}

/**
 * How many times a check is retried when a render of the user's replaced
 * its worker. Each retry waits for the user's renders to finish first, so
 * one retry is nearly always enough.
 */
const SUPERSEDED_RETRIES = 3;

type Rendered = { ok: true; markdown: string; html: string } | { ok: false; error: DraftError };

async function renderDraft(sources: Record<DraftField, string>, withHtml: boolean): Promise<Rendered> {
  for (let attempt = 0; ; attempt++) {
    try {
      const ciceroMark = await renderCiceroMark(sources.text, sources.model, sources.data, { isolated: true });
      const markdownTransform = import("@accordproject/markdown-transform");
      const [markdown, html] = await Promise.all([
        convertCiceroMark(ciceroMark, "markdown", markdownTransform),
        withHtml ? convertCiceroMark(ciceroMark, "html", markdownTransform) : Promise.resolve(""),
      ]);
      return { ok: true, markdown, html };
    } catch (error: unknown) {
      if (error instanceof RebuildSupersededError && attempt < SUPERSEDED_RETRIES) continue;
      const message = formatError(error);
      const code = classifyRenderError(message);
      const panel = { TEXT_INVALID: "text", MODEL_INVALID: "model", DATA_INVALID: "data" }[code as string];
      return { ok: false, error: draftError(code, message, panel ? { panel } : undefined) };
    }
  }
}

const changedFields = (edit: DraftEdit, base: Record<DraftField, string>): DraftField[] =>
  DRAFT_FIELDS.filter((field) => edit[field] !== undefined && edit[field] !== base[field]);

/** Renders the committed draft with `input` laid over it. Never touches the store. */
export async function checkDraft(input: unknown): Promise<DraftCheckResult | DraftError> {
  const edit = parseDraftEdit(input);
  if ("isError" in edit) return edit;
  const base = committedDraft();
  const rendered = await renderDraft({ ...base, ...edit }, false);
  if (!rendered.ok) return rendered.error;
  return { markdown: rendered.markdown, changed: changedFields(edit, base) };
}

/** Applies run one at a time, so two of them never interleave their checks and commits. */
let applyQueue: Promise<unknown> = Promise.resolve();

/**
 * Checks `input` like checkDraft, then commits it to the store in one
 * update, unless the user changed the draft meanwhile. Applies run one at a
 * time.
 */
export function applyDraft(input: unknown): Promise<DraftApplyResult | DraftError> {
  const run = applyQueue.then(() => applyNow(input));
  applyQueue = run.catch(() => undefined);
  return run;
}

async function applyNow(input: unknown): Promise<DraftApplyResult | DraftError> {
  const edit = parseDraftEdit(input);
  if ("isError" in edit) return edit;

  const typing = fieldsWithPendingEdits().filter((field) => edit[field] !== undefined);
  if (typing.length > 0) {
    return draftError(
      "DRAFT_CHANGED",
      `The user has unsaved typing in ${typing.join(", ")}. Read the draft again once they stop, and redo the change on top of it.`,
      { pendingEdits: typing },
    );
  }

  const revision = currentRenderRevision();
  const base = committedDraft();
  const changed = changedFields(edit, base);
  const rendered = await renderDraft({ ...base, ...edit }, true);
  if (!rendered.ok) return rendered.error;

  /*
   * The revision moves on every change to the text, model or data, even
   * one that is undone, so this also catches an edit and Undo made while
   * the draft rendered.
   */
  if (currentRenderRevision() !== revision) {
    return draftError(
      "DRAFT_CHANGED",
      "The user changed the draft while it was being checked. Nothing was applied; read the draft again and redo the change on top of it.",
    );
  }
  if (changed.length === 0) {
    return { markdown: rendered.markdown, changed, undoable: false };
  }

  const previous: DraftEdit = {};
  for (const field of changed) previous[field] = base[field];
  commitDraft(edit);
  // The preview shows the render just checked, at once; the rebuild below
  // supersedes any render of the old sources that is still in flight.
  useAppStore.setState({
    agreementHtml: rendered.html,
    agreementRevision: currentRenderRevision(),
    error: undefined,
  });
  recordAgentChange({ previous, fields: changed, revision: currentRenderRevision() });
  void useAppStore.getState().rebuild();
  return { markdown: rendered.markdown, changed, undoable: true };
}
