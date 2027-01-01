import { useEffect } from "react";
import useAppStore from "../../store/store";
import { hasUnsavedChangesForLeave } from "../../utils/templateChanges";

export const useUnsavedChangesGuard = (): void => {
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };

    let listening = false;
    const syncGuard = () => {
      const dirty = hasUnsavedChangesForLeave(useAppStore.getState());
      if (dirty === listening) return;
      if (dirty) window.addEventListener("beforeunload", handleBeforeUnload);
      else window.removeEventListener("beforeunload", handleBeforeUnload);
      listening = dirty;
    };

    syncGuard();
    const unsubscribe = useAppStore.subscribe(syncGuard);
    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);
};
