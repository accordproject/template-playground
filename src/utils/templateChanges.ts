import { requestJsonForSample, type Sample } from "../samples";

type TemplateEditorSources = {
  editorValue: string;
  editorModelCto: string;
  editorAgreementData: string;
  editorLogicTs: string;
  requestJson: string;
};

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
