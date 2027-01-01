import { Factory, ModelManager, Serializer } from "@accordproject/concerto-core";
import { TemplateCompilationError, TemplateMarkInterpreter } from "@accordproject/template-engine";
import { TemplateException, TemplateMarkTransformer } from "@accordproject/markdown-template";
import { loadBundledModels } from "../utils/modelCache";
import type { RebuildErrorStage, SerializedRebuildError } from "../constants/rebuildSandbox";

/**
 * A render failure, with the step that failed (see RebuildErrorStage).
 * generateCiceroMark throws it with the original error as `cause`.
 */
export class RebuildStageError extends Error {
  constructor(
    readonly stage: RebuildErrorStage | undefined,
    readonly cause: unknown,
  ) {
    super("Rendering failed");
    this.name = "RebuildStageError";
  }
}

/** The leading text of an error, guarded: a thrown value may be hostile. */
function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    return "";
  }
}

/*
 * Some errors belong to another field than the step that throws them. Their
 * messages are matched, not their classes: messages survive minification.
 */
const MODEL_MESSAGES = /@template decorator/;
const DATA_MESSAGES = /^Template data must be of type/;
const TEXT_MESSAGES = /^Optional properties used without guards/;
const FORMULA_MESSAGES = /^Caught error/;

/**
 * Which field an error from a step is due to. Classes are compared with
 * instanceof, which holds in a minified bundle; their names do not.
 */
function stageOf(step: "model" | "text" | "data" | "generate", error: unknown): RebuildErrorStage | undefined {
  const message = messageOf(error);
  if (MODEL_MESSAGES.test(message)) return "model";
  if (step !== "generate") return step;
  if (DATA_MESSAGES.test(message)) return "data";
  if (error instanceof TemplateCompilationError || error instanceof TemplateException || TEXT_MESSAGES.test(message)) {
    return "text";
  }
  if (FORMULA_MESSAGES.test(message)) return "formula";
  return undefined;
}

async function step<T>(name: "model" | "text" | "data" | "generate", run: () => T | Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error: unknown) {
    throw new RebuildStageError(stageOf(name, error), error);
  }
}

/**
 * Renders a TemplateMark template against its model and data, producing a
 * CiceroMark document as plain JSON.
 *
 * This is the part of the rebuild that evaluates user-authored code: the
 * Template Engine compiles and runs `{{% ... %}}` formulas with
 * `new Function`. It must therefore only ever run inside the rendering
 * sandbox worker (`rebuild.worker.ts`), never on the main thread. The
 * conversion from CiceroMark to HTML runs no user code and stays in the
 * page (see `rebuild()` in `store.ts`).
 *
 * @param template - TemplateMark markdown source
 * @param model - Concerto CTO model source
 * @param dataString - JSON data, as a string
 * @returns the CiceroMark document as JSON
 * @throws RebuildStageError, with what the transformer or engine threw as its cause
 */
export async function generateCiceroMark(
  template: string,
  model: string,
  dataString: string,
): Promise<unknown> {
  const modelManager = await step("model", () => {
    const manager = new ModelManager({ offline: true });
    /*
     * Preload the bundled Accord Project models so imports like
     * `https://models.accordproject.org/accordproject/contract@0.2.0.cto`
     * resolve from the bundle without a network round-trip. Combined with
     * offline:true, any namespace not in the bundle will fail validation
     * rather than triggering a network fetch.
     */
    loadBundledModels(manager, model);
    manager.addCTOModel(model, undefined, true);
    return manager;
  });
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
  const engine = await step("model", () => new TemplateMarkInterpreter(modelManager as any, {}));
  const templateMarkDom = await step("text", () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call
    const templateMarkTransformer = new TemplateMarkTransformer();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call
    return templateMarkTransformer.fromMarkdownTemplate(
      { content: template },
      modelManager,
      "contract",
      { verbose: false },
    ) as object;
  });
  /*
   * generate() validates the data first, the same way; doing it here as its
   * own step lets a data error be told from a template error.
   */
  const data = await step("data", () => {
    const parsed = JSON.parse(dataString) as Record<string, unknown>;
    new Serializer(new Factory(modelManager), modelManager, {}).fromJSON(parsed, {});
    return parsed;
  });
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument
  const ciceroMark = await step("generate", () => engine.generate(templateMarkDom, data));
  // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call
  return ciceroMark.toJSON() as unknown;
}

/**
 * Reduces an error thrown by the rendering pipeline to plain data that can
 * cross the `postMessage` boundary.
 *
 * Engine and Concerto errors are often class instances with non-cloneable
 * members, so they cannot be posted as-is. The shape produced here mirrors
 * exactly what `formatError()` in `store.ts` reads (`code`, `errors`,
 * `renderedMessage`, arrays and strings), so the Problems panel shows the
 * same text as it did when rendering ran in the page.
 */
export function serializeRebuildError(error: unknown): SerializedRebuildError {
  if (typeof error === "string") return error;
  if (Array.isArray(error)) {
    return error.map((entry) => serializeRebuildError(entry));
  }
  if (error && typeof error === "object" && "code" in error) {
    const obj = error as {
      code?: unknown;
      errors?: unknown;
      renderedMessage?: unknown;
      message?: unknown;
    };
    return {
      code: toCloneable(obj.code),
      errors: obj.errors === undefined ? undefined : serializeRebuildError(obj.errors),
      renderedMessage: toCloneable(obj.renderedMessage),
      message: typeof obj.message === "string" ? obj.message : undefined,
    };
  }
  // `formatError` stringifies everything else, so do the same here.
  return String(error);
}

function toCloneable(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  switch (typeof value) {
    case "string":
    case "number":
    case "boolean":
      return value;
    default:
      return String(value);
  }
}
