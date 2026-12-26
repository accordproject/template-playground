import { describe, it, expect } from "vitest";
import { RebuildStageError, generateCiceroMark, serializeRebuildError } from "../../sandbox/rebuildPipeline";
import { RebuildRenderError } from "../../store/rebuildSandbox";
import { validateBeforeRebuild } from "../../utils/validators";
import { formatError } from "../../store/store";
import { classifyRenderError, errorPosition } from "../../webmcp/draftWrites";

/*
 * The draft tools classify a render error by the step of the render that
 * failed. The other write tool tests stand in for the sandbox, so here the
 * real validators, Concerto and the template engine produce each error, and
 * it is reduced as the worker reduces it (serializeRebuildError, plus the
 * step) and handed over as rebuildInSandbox hands it to an isolated render.
 */

const MODEL = `namespace t@1.0.0
@template concept T {
  o String name
  o String nick optional
  o DateTime signed
}`;
const DATA = { $class: "t@1.0.0.T", name: "Ada", signed: "2024-01-01T00:00:00Z" };
const TEXT = "Hello {{name}}.";
const json = (value: unknown) => JSON.stringify(value);

/** What the draft tools receive: a validator's error as thrown, or a pipeline error as posted out of the sandbox. */
async function renderError(text: string, model: string, data: string): Promise<unknown> {
  try {
    await validateBeforeRebuild(text, model, data);
  } catch (error: unknown) {
    return error;
  }
  try {
    await generateCiceroMark(text, model, data);
  } catch (error: unknown) {
    if (!(error instanceof RebuildStageError)) throw error;
    return new RebuildRenderError(serializeRebuildError(error.cause), error.stage);
  }
  throw new Error("expected the render to fail");
}

describe("classifyRenderError, on errors the real engine produces", () => {
  it.each([
    ["a model that does not parse", TEXT, "namespace t@1.0.0\n@template concept T { o String", json(DATA), "MODEL_INVALID", "model"],
    ["a model with an undeclared type", TEXT, MODEL.replace("o String name", "o Strin name"), json(DATA), "MODEL_INVALID", "model"],
    ["a model without a @template concept", TEXT, "namespace t@1.0.0\nconcept T { o String name }", json({ $class: "t@1.0.0.T", name: "a" }), "MODEL_INVALID", "model"],
    ["data that is not JSON", TEXT, MODEL, "{", "DATA_INVALID", "data"],
    ["data without a $class", TEXT, MODEL, "[]", "DATA_INVALID", "data"],
    ["a field of the wrong type", TEXT, MODEL, json({ ...DATA, name: 42 }), "DATA_INVALID", "data"],
    ["a field the model does not have", TEXT, MODEL, json({ ...DATA, extra: 1 }), "DATA_INVALID", "data"],
    ["a DateTime that is not a date", TEXT, MODEL, json({ ...DATA, signed: "soon" }), "DATA_INVALID", "data"],
    ["a missing required field", TEXT, MODEL, json({ $class: DATA.$class, signed: DATA.signed }), "DATA_INVALID", "data"],
    ["a $class the model does not define", TEXT, MODEL, json({ ...DATA, $class: "t@1.0.0.X" }), "DATA_INVALID", "data"],
    ["a variable the model does not have", "Hello {{nope}}.", MODEL, json(DATA), "TEXT_INVALID", "text"],
    ["an optional field used without a guard", "Hello {{nick}}.", MODEL, json(DATA), "TEXT_INVALID", "text"],
    ["a formula that does not type-check", "Hello {{% return nope.x %}}.", MODEL, json(DATA), "TEXT_INVALID", "text"],
    ["a formula that throws when it runs", 'Hello {{% throw new Error("boom") %}}.', MODEL, json(DATA), "RENDER_FAILED", "text"],
  ])("puts %s down to %s", async (_case, text, model, data, code, panel) => {
    const error = await renderError(text, model, data);
    expect(classifyRenderError(error)).toEqual({ code, panel });
  }, 60_000);

  it("does not depend on class names, which production builds minify", async () => {
    const error = (await renderError(TEXT, MODEL, json({ ...DATA, name: 42 }))) as RebuildRenderError;
    expect(String(error.serialized)).toMatch(/^ValidationException:/);
    // As a minified bundle would post it.
    const minified = new RebuildRenderError(String(error.serialized).replace(/^ValidationException/, "t"), error.stage);
    expect(classifyRenderError(minified)).toEqual({ code: "DATA_INVALID", panel: "data" });
  }, 60_000);

  it("leaves an error it does not recognise unplaced", () => {
    expect(classifyRenderError(new Error("The rendering sandbox is not available"))).toEqual({ code: "RENDER_FAILED" });
  });
});

describe("errorPosition", () => {
  it("reads the position of a model or JSON syntax error", async () => {
    const text = (error: unknown) => formatError(error instanceof RebuildRenderError ? error.serialized : error);
    const model = text(await renderError(TEXT, "namespace t@1.0.0\n@template concept T { o String", json(DATA)));
    expect(errorPosition(model)).toEqual({ line: 2, column: expect.any(Number) as number });
    // A trailing comma: V8 gives a position for this one (not for every JSON error).
    const data = text(await renderError(TEXT, MODEL, '{\n  "name": "Ada",\n}'));
    expect(errorPosition(data)).toEqual({ line: 3, column: 1 });
  });

  it("leaves out the engine's -1 placeholders and a formula's position in generated code", async () => {
    const text = (error: unknown) => formatError(error instanceof RebuildRenderError ? error.serialized : error);
    expect(errorPosition(text(await renderError("Hello {{nope}}.", MODEL, json(DATA))))).toBeUndefined();
    expect(errorPosition(text(await renderError("Hi {{% return nope.x %}}.", MODEL, json(DATA))))).toBeUndefined();
  }, 60_000);
});
