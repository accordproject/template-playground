import type { Sample } from "../samples";

export interface TemplateEditorSources {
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

export const hasUnsavedTemplateChanges = (
  sources: TemplateEditorSources,
  sample: Sample | undefined
): boolean =>
  !sample ||
  differsFromBaseline(sources, {
    editorValue: sample.TEMPLATE,
    editorModelCto: sample.MODEL,
    editorAgreementData: JSON.stringify(sample.DATA, null, 2),
    editorLogicTs: sample.LOGIC ?? "",
  });

/**
 * Dirty check for page-leave warnings: compares against the bundled sample when
 * present, or against the imported/shared baseline so untouched imports do not
 * falsely trigger a leave prompt.
 */
export const hasUnsavedChangesForLeave = (
  sources: TemplateEditorSources,
  sample: Sample | undefined,
  importedBaseline: TemplateEditorSources | null | undefined
): boolean => {
  if (sample) return hasUnsavedTemplateChanges(sources, sample);
  if (importedBaseline) return differsFromBaseline(sources, importedBaseline);
  return true;
};
