import { useCallback, useEffect, useRef } from "react";
import { STEP_ID, STEPS, type DesignV2View } from "../../types/designV2.types";

const VIEW_ORDER: readonly DesignV2View[] = ["welcome", ...STEPS.map((step) => step.id)];

const isDesignV2View = (value: unknown): value is DesignV2View =>
  VIEW_ORDER.includes(value as DesignV2View);

const stepOrderOf = (view: DesignV2View): number => VIEW_ORDER.indexOf(view);

const buildHistoryState = (view: DesignV2View): Record<string, unknown> => {
  const currentState =
    window.history.state && typeof window.history.state === "object"
      ? (window.history.state as Record<string, unknown>)
      : {};
  return { ...currentState, designV2View: view };
};

export interface UseDesignV2HistoryOptions {
  view: DesignV2View;
  isSkipped: (target: DesignV2View) => boolean;
  onPopStateView: (target: DesignV2View) => void;
}

/**
 * Synchronizes `designV2Store.view` with browser history so Back/Forward
 * moves between Design V2 steps instead of leaving the playground.
 */
export const useDesignV2History = ({
  view,
  isSkipped,
  onPopStateView,
}: UseDesignV2HistoryOptions): ((target: DesignV2View) => void) => {
  const lastHistoryViewRef = useRef<DesignV2View>(view);
  const onPopStateRef = useRef(onPopStateView);
  const isSkippedRef = useRef(isSkipped);

  useEffect(() => {
    onPopStateRef.current = onPopStateView;
    isSkippedRef.current = isSkipped;
  }, [onPopStateView, isSkipped]);

  const recordHistoryView = useCallback((target: DesignV2View): void => {
    lastHistoryViewRef.current = target;
  }, []);

  useEffect(() => {
    const existing = (window.history.state as { designV2View?: unknown } | null)?.designV2View;
    if (!isDesignV2View(existing)) {
      window.history.replaceState(buildHistoryState(lastHistoryViewRef.current), "", window.location.href);
    }
  }, []);

  useEffect(() => {
    if (view === lastHistoryViewRef.current) return;
    lastHistoryViewRef.current = view;
    window.history.pushState(buildHistoryState(view), "", window.location.href);
  }, [view]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent): void => {
      const rawTarget = (event.state as { designV2View?: unknown } | null)?.designV2View;
      if (!isDesignV2View(rawTarget)) return;

      let target = rawTarget;
      if (isSkippedRef.current(target)) {
        const direction = stepOrderOf(lastHistoryViewRef.current) > stepOrderOf(target) ? -1 : 1;
        const rawIndex = stepOrderOf(target);
        let fallback: DesignV2View | undefined;
        for (let i = rawIndex + direction; i >= 0 && i < VIEW_ORDER.length; i += direction) {
          if (!isSkippedRef.current(VIEW_ORDER[i])) {
            fallback = VIEW_ORDER[i];
            break;
          }
        }
        if (!fallback) return;
        target = fallback;
        window.history.replaceState(buildHistoryState(target), "", window.location.href);
      }

      if (target !== STEP_ID.simulate) {
        lastHistoryViewRef.current = target;
      }
      onPopStateRef.current(target);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  return recordHistoryView;
};
