import type { Sample } from "../samples";

interface TemplateEditorSources {
  editorValue: string;
  editorModelCto: string;
  editorAgreementData: string;
  editorLogicTs: string;
}

const differsFromBaseline = (
  sources: TemplateEditorSources,
  baseline: TemplateEditorSources
): boolean =>
  sources.editorValue !== baseline.editorValue ||
  sources.editorModelCto !== baseline.editorModelCto ||
  sources.editorAgreementData !== baseline.editorAgreementData ||
  sources.editorLogicTs !== baseline.editorLogicTs;

export const sampleEditorSources = (sample: Sample): TemplateEditorSources => ({
  editorValue: sample.TEMPLATE,
  editorModelCto: sample.MODEL,
  editorAgreementData: JSON.stringify(sample.DATA, null, 2),
  editorLogicTs: sample.LOGIC ?? "",
});

export const hasUnsavedTemplateChanges = (
  sources: TemplateEditorSources,
  sample: Sample | undefined
): boolean => !sample || differsFromBaseline(sources, sampleEditorSources(sample));

export type EditorSources = TemplateEditorSources & { requestJson: string };

export const hasUnsavedChangesForLeave = (
  state: EditorSources & { editorBaseline: EditorSources }
): boolean =>
  state.requestJson !== state.editorBaseline.requestJson ||
  differsFromBaseline(state, state.editorBaseline);
