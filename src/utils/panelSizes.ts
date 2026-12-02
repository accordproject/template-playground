export interface VisibleHorizontalPanels {
  editors: boolean;
  logic: boolean;
  runner: boolean;
  preview: boolean;
  ai: boolean;
}

export type HorizontalPanelId = keyof VisibleHorizontalPanels;

/** Share given to the AI Assistant panel when it is open, before normalising. */
export const AI_PANEL_WEIGHT = 30;

/**
 * Default horizontal panel sizes (percentages) for the visible panels.
 *
 * The base proportions for editors/logic/runner/preview are the ones the
 * playground has always used. The AI panel is added with a fixed weight and
 * every visible panel is then scaled so the total is exactly 100. Without this
 * normalisation, a logic sample with the AI panel open sums to 130%, and the
 * overflow pushes the AI panel (and its close button) off the right edge.
 *
 * Hidden panels are omitted from the result.
 */
export function getHorizontalPanelSizes(
  visible: VisibleHorizontalPanels,
): Partial<Record<HorizontalPanelId, number>> {
  const sideBySide = visible.preview || visible.runner;
  const base: Partial<Record<HorizontalPanelId, number>> = {};

  if (visible.editors) {
    base.editors = visible.logic
      ? (sideBySide ? 35 : 50)
      : (sideBySide ? 62.5 : 100);
  }
  if (visible.logic) {
    base.logic = visible.editors
      ? (sideBySide ? 35 : 50)
      : (sideBySide ? 50 : 100);
  }
  if (visible.runner) {
    base.runner = visible.logic
      ? (visible.editors ? 30 : 50)
      : (visible.editors ? 37.5 : 100);
  }
  if (visible.preview) {
    base.preview = visible.logic
      ? (visible.editors ? 30 : 50)
      : (visible.editors ? 37.5 : 100);
  }
  if (visible.ai) {
    base.ai = AI_PANEL_WEIGHT;
  }

  const total = Object.values(base).reduce((sum, value) => sum + value, 0);
  if (total === 0) return {};

  const result: Partial<Record<HorizontalPanelId, number>> = {};
  for (const key of Object.keys(base) as HorizontalPanelId[]) {
    result[key] = ((base[key] ?? 0) * 100) / total;
  }
  return result;
}
