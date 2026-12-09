import { useEffect } from "react";
import useAppStore from "../../store/store";
import { hasUnsavedChangesForLeave } from "../../utils/templateChanges";

/**
 * Registers a `beforeunload` confirmation prompt only while the active
 * template has unsaved editor changes, removing it on clean state or unmount.
 */
export const useUnsavedChangesGuard = (): void => {
  const sampleName = useAppStore((s) => s.sampleName);
  const samples = useAppStore((s) => s.samples);
  const importedBaseline = useAppStore((s) => s.importedBaseline);
  const editorValue = useAppStore((s) => s.editorValue);
  const editorModelCto = useAppStore((s) => s.editorModelCto);
  const editorAgreementData = useAppStore((s) => s.editorAgreementData);
  const editorLogicTs = useAppStore((s) => s.editorLogicTs);

  const currentSample = samples.find((sample) => sample.NAME === sampleName);
  const isDirty = hasUnsavedChangesForLeave(
    { editorValue, editorModelCto, editorAgreementData, editorLogicTs },
    currentSample,
    importedBaseline
  );

  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty]);
};

