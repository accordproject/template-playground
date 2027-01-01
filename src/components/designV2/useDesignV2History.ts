import { useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType, type Location } from "react-router-dom";
import type { DesignV2View } from "../../types/designV2.types";

export const useDesignV2History = (
  view: DesignV2View,
  isSkipped: (target: DesignV2View) => boolean,
  navigate: (target: DesignV2View, onBlocked: () => void) => void
) => {
  const location: Location<unknown> = useLocation();
  const route = useNavigate();
  const action = useNavigationType();
  const entries = useRef([{ key: location.key, view }]);
  const position = useRef(0);
  const pushing = useRef(false);
  const previousView = useRef(view);

  useEffect(() => {
    const changed = previousView.current !== view;
    previousView.current = view;
    const steps = entries.current;
    const from = position.current;
    const current = steps[from];

    if (current.key === location.key) {
      if (changed && current.view !== view) {
        const { pathname, search, hash, state } = location;
        pushing.current = true;
        route({ pathname, search, hash }, { state });
      }
      return;
    }

    const pushedStep = pushing.current && action === "PUSH";
    pushing.current = false;
    if (pushedStep) {
      steps.length = from + 1;
      steps.push({ key: location.key, view });
      position.current = from + 1;
      return;
    }

    const target = steps.findIndex((entry) => entry.key === location.key);
    if (target === -1) {
      entries.current = [{ key: location.key, view }];
      position.current = 0;
      return;
    }

    const direction = Math.sign(target - from);
    let next = target;
    while (steps[next] && isSkipped(steps[next].view)) next += direction;
    if (next !== target) {
      route((steps[next] ? next : from) - target);
      return;
    }

    position.current = target;
    navigate(steps[target].view, () => route(from - target));
  }, [action, location, view, isSkipped, navigate, route]);
};
