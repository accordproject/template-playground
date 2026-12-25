import { describe, expect, it } from "vitest";
import type { Sample } from "../../samples";
import { hasUnsavedTemplateChanges } from "../../utils/templateChanges";

const baseSample: Sample = {
  NAME: "Test Sample",
  MODEL: "namespace test@1.0.0\nconcept Data { o String name }",
  TEMPLATE: "Hello {{name}}",
  DATA: { $class: "test@1.0.0.Data", name: "Alice" },
};

const matchingSources = (sample: Sample) => ({
  editorValue: sample.TEMPLATE,
  editorModelCto: sample.MODEL,
  editorAgreementData: JSON.stringify(sample.DATA, null, 2),
  editorLogicTs: sample.LOGIC ?? "",
});

describe("hasUnsavedTemplateChanges", () => {
  it("returns true when sample is undefined", () => {
    expect(hasUnsavedTemplateChanges(matchingSources(baseSample), undefined)).toBe(true);
  });

  it("returns false when editor sources match a sample without logic", () => {
    expect(hasUnsavedTemplateChanges(matchingSources(baseSample), baseSample)).toBe(false);
  });

  it("returns false when editor sources match a sample with logic", () => {
    const logicSample: Sample = {
      ...baseSample,
      LOGIC: "export default class TestLogic {}",
    };

    expect(hasUnsavedTemplateChanges(matchingSources(logicSample), logicSample)).toBe(false);
  });

  it("returns true when template markdown has been modified", () => {
    const sources = {
      ...matchingSources(baseSample),
      editorValue: "Updated {{name}}",
    };

    expect(hasUnsavedTemplateChanges(sources, baseSample)).toBe(true);
  });

  it("returns true when model CTO has been modified", () => {
    const sources = {
      ...matchingSources(baseSample),
      editorModelCto: `${baseSample.MODEL}\n// edited`,
    };

    expect(hasUnsavedTemplateChanges(sources, baseSample)).toBe(true);
  });

  it("returns true when agreement JSON data has been modified", () => {
    const sources = {
      ...matchingSources(baseSample),
      editorAgreementData: JSON.stringify({ $class: "test@1.0.0.Data", name: "Bob" }, null, 2),
    };

    expect(hasUnsavedTemplateChanges(sources, baseSample)).toBe(true);
  });

  it("returns true when logic is added to a sample without logic", () => {
    const sources = {
      ...matchingSources(baseSample),
      editorLogicTs: "export default class AddedLogic {}",
    };

    expect(hasUnsavedTemplateChanges(sources, baseSample)).toBe(true);
  });

  it("returns true when logic differs from a sample with logic", () => {
    const logicSample: Sample = {
      ...baseSample,
      LOGIC: "export default class TestLogic {}",
    };
    const sources = {
      ...matchingSources(logicSample),
      editorLogicTs: "",
    };

    expect(hasUnsavedTemplateChanges(sources, logicSample)).toBe(true);
  });
});
