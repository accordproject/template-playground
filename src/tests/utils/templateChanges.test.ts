import { describe, expect, it } from "vitest";
import type { Sample } from "../../samples";
import { hasUnsavedTemplateChanges } from "../../utils/templateChanges";

const sample: Sample = {
  NAME: "Greeting",
  TEMPLATE: "Hello {{name}}",
  MODEL: "namespace test@1.0.0\n\nasset Greeting identified by id { o String id }",
  DATA: { name: "Ada", nested: { active: true } },
  LOGIC: "module.exports = class Greeting extends TemplateLogic {};",
};

const editorSourcesFor = (source: Sample) => ({
  editorValue: source.TEMPLATE,
  editorModelCto: source.MODEL,
  editorAgreementData: JSON.stringify(source.DATA, null, 2),
  editorLogicTs: source.LOGIC ?? "",
});

describe("hasUnsavedTemplateChanges", () => {
  it("treats a missing sample as unsaved", () => {
    expect(hasUnsavedTemplateChanges(editorSourcesFor(sample), undefined)).toBe(true);
  });

  it("returns false for untouched sources when the sample has logic", () => {
    expect(hasUnsavedTemplateChanges(editorSourcesFor(sample), sample)).toBe(false);
  });

  it("returns false for untouched sources when the sample has no logic", () => {
    const sampleWithoutLogic: Sample = { ...sample };
    delete sampleWithoutLogic.LOGIC;

    expect(hasUnsavedTemplateChanges(editorSourcesFor(sampleWithoutLogic), sampleWithoutLogic)).toBe(false);
  });

  it.each([
    ["template", { editorValue: `${sample.TEMPLATE} (edited)` }],
    ["model", { editorModelCto: `${sample.MODEL}\n// edited` }],
    ["agreement data", { editorAgreementData: JSON.stringify({ ...sample.DATA, name: "Grace" }, null, 2) }],
    ["logic", { editorLogicTs: `${editorSourcesFor(sample).editorLogicTs}\n// edited` }],
  ])("detects a single-field edit to %s", (_field, edit) => {
    expect(hasUnsavedTemplateChanges({ ...editorSourcesFor(sample), ...edit }, sample)).toBe(true);
  });

  it("treats added logic as unsaved for a sample without logic", () => {
    const sampleWithoutLogic: Sample = { ...sample };
    delete sampleWithoutLogic.LOGIC;

    expect(
      hasUnsavedTemplateChanges({ ...editorSourcesFor(sampleWithoutLogic), editorLogicTs: "// added" }, sampleWithoutLogic),
    ).toBe(true);
  });
});
