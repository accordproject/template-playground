import { message } from "antd";
import useAppStore from "../../store/store";
import type { Sample } from "../../samples";
import { FILE_RESET, LOGIC, MODEL_DATA, TEXT } from "./constants";

type AppState = ReturnType<typeof useAppStore.getState>;

/** The source files with a "↺ reset" action. */
export type ResettableFile = "model" | "data" | "text" | "logic";

interface Source {
  file: string;
  current: (s: AppState) => string;
  imported: (s: AppState) => string | null;
  bundled: (sample: Sample) => string;
  /** Writes the content back the way an edit of that file would. */
  restore: (s: AppState, content: string) => void;
}

const SOURCES: Record<ResettableFile, Source> = {
  model: {
    file: MODEL_DATA.model.file,
    current: (s) => s.editorModelCto,
    imported: (s) => s.importedModelCto,
    bundled: (sample) => sample.MODEL,
    restore: (s, content) => {
      s.setEditorModelCto(content);
      void s.setModelCto(content);
    },
  },
  data: {
    file: MODEL_DATA.data.file,
    current: (s) => s.editorAgreementData,
    imported: (s) => s.importedData,
    bundled: (sample) => JSON.stringify(sample.DATA, null, 2),
    restore: (s, content) => {
      s.setEditorAgreementData(content);
      void s.setData(content);
    },
  },
  text: {
    file: TEXT.file,
    current: (s) => s.editorValue,
    imported: (s) => s.importedTemplateMarkdown,
    bundled: (sample) => sample.TEMPLATE,
    restore: (s, content) => {
      s.setEditorValue(content);
      void s.setTemplateMarkdown(content);
    },
  },
  logic: {
    file: LOGIC.file,
    current: (s) => s.editorLogicTs,
    imported: (s) => s.importedLogicTs,
    bundled: (sample) => sample.LOGIC ?? "",
    // Commits and compiles, which also supersedes a compile still running.
    restore: (s, content) => void s.setLogicTs(content),
  },
};

/* Monaco unifies line endings and drops a BOM once a file is edited, so those alone are not a change. */
const comparable = (content: string) => content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

/**
 * The "↺ reset" action of one source file: puts back what the current template
 * started with (the bundled sample's file, or the imported one as it arrived)
 * and leaves the other files alone.
 */
export const useFileReset = (file: ResettableFile) => {
  const source = SOURCES[file];
  // An import never resets to a bundled sample, even one that shares its name.
  const sample = useAppStore((s) =>
    s.importedData === null ? s.samples.find((candidate) => candidate.NAME === s.sampleName) : undefined
  );
  const imported = useAppStore(source.imported);
  const current = useAppStore(source.current);
  const original = sample ? source.bundled(sample) : (imported ?? undefined);

  const reset = () => {
    if (original === undefined) return;
    source.restore(useAppStore.getState(), original);
    void message.success(FILE_RESET.done(source.file, sample?.NAME));
  };

  return {
    /** Undefined when the template has nothing to reset to. */
    original,
    canReset: original !== undefined && comparable(original) !== comparable(current),
    title: original === undefined ? undefined : FILE_RESET.title(source.file, sample?.NAME),
    reset,
  };
};
