import { useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType, type Location } from "react-router-dom";
import type { DesignV2View } from "../../types/designV2.types";

type StepEntry = {
  root: string;
  depth: number;
  view: DesignV2View;
};

export const useDesignV2History = (
  view: DesignV2View,
  isSkipped: (target: DesignV2View) => boolean,
  navigate: (target: DesignV2View, onBlocked: () => void) => void
) => {
  const location = useLocation() as Location<{ designV2?: StepEntry } | null>;
  const route = useNavigate();
  const action = useNavigationType();
  const entry = location.state?.designV2;
  const depth = entry?.depth ?? 0;
  const root = entry?.root ?? location.key;
  const start = useRef({ root, depth, view });
  const end = useRef(depth);
  const previous = useRef({ key: location.key, depth, view });

  useEffect(() => {
    const { key, pathname, search, hash, state } = location;
    const from = previous.current;
    previous.current = { key, depth, view };

    const target = depth === start.current.depth ? start.current.view : entry?.view;
    if (key === from.key) {
      if (view !== from.view && view !== target) {
        const designV2 = { root, depth: depth + 1, view };
        route({ pathname, search, hash }, { state: { ...state, designV2 } });
      }
      return;
    }

    if (action === "PUSH" && entry && root === start.current.root) {
      end.current = depth;
      return;
    }
    if (root !== start.current.root || depth > end.current || action !== "POP") {
      start.current = { root, depth, view };
      end.current = depth;
      return;
    }

    if (depth < start.current.depth) {
      if (depth > 0) {
        route(-depth);
      } else {
        start.current = { root, depth, view };
        end.current = depth;
        route(-1);
      }
      return;
    }

    if (target === undefined) return;
    if (isSkipped(target)) {
      const direction = Math.sign(depth - from.depth);
      const atBoundary = depth === end.current || depth === start.current.depth;
      route(atBoundary ? from.depth - depth : direction);
      return;
    }

    navigate(target, () => route(from.depth - depth));
  }, [action, location, entry, depth, root, view, isSkipped, navigate, route]);
};
