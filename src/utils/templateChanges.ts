import type { Sample } from "../samples";

type TemplateEditorSources = {
  editorValue: string;
  editorModelCto: string;
  editorAgreementData: string;
  editorLogicTs: string;
  requestJson: string;
};

/** The same request the sample loader places in the simulation editor. */
export const requestJsonForSample = (sample?: Pick<Sample, "REQUEST">): string =>
  JSON.stringify(sample?.REQUEST ?? {
    $class: "org.acme.counter@1.0.0.CounterRequest",
    increment: 1,
  }, null, 2);

export const hasUnsavedTemplateChanges = (
  sources: TemplateEditorSources,
  sample: Sample | undefined
): boolean =>
  !sample ||
  sources.editorValue !== sample.TEMPLATE ||
  sources.editorModelCto !== sample.MODEL ||
  sources.editorAgreementData !== JSON.stringify(sample.DATA, null, 2) ||
  sources.editorLogicTs !== (sample.LOGIC ?? "") ||
  sources.requestJson !== requestJsonForSample(sample);
