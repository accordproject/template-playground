import { describe, it, expect } from "vitest";
import {
  getHorizontalPanelSizes,
  type VisibleHorizontalPanels,
} from "../../utils/panelSizes";

const ALL_COMBINATIONS: VisibleHorizontalPanels[] = [];
for (let mask = 1; mask < 32; mask++) {
  ALL_COMBINATIONS.push({
    editors: Boolean(mask & 1),
    logic: Boolean(mask & 2),
    runner: Boolean(mask & 4),
    preview: Boolean(mask & 8),
    ai: Boolean(mask & 16),
  });
}

const sum = (sizes: Partial<Record<string, number>>) =>
  Object.values(sizes).reduce<number>((total, value) => total + (value ?? 0), 0);

describe("getHorizontalPanelSizes", () => {
  it.each(ALL_COMBINATIONS)("sums to 100 for %o", (visible) => {
    const sizes = getHorizontalPanelSizes(visible);
    expect(sum(sizes)).toBeCloseTo(100, 6);
  });

  it("only returns sizes for visible panels", () => {
    const sizes = getHorizontalPanelSizes({
      editors: true,
      logic: false,
      runner: false,
      preview: true,
      ai: false,
    });
    expect(Object.keys(sizes).sort()).toEqual(["editors", "preview"]);
    expect(sizes.editors).toBeCloseTo(62.5, 6);
    expect(sizes.preview).toBeCloseTo(37.5, 6);
  });

  it("keeps the AI panel on screen for the logic sample layout (editors + logic + runner + AI)", () => {
    const sizes = getHorizontalPanelSizes({
      editors: true,
      logic: true,
      runner: true,
      preview: false,
      ai: true,
    });
    expect(sum(sizes)).toBeCloseTo(100, 6);
    // Previously 35 + 35 + 30 + 30 = 130, which pushed the AI panel off screen.
    expect(sizes.ai).toBeCloseTo((30 * 100) / 130, 6);
    expect(sizes.ai).toBeLessThan(25);
  });

  it("returns an empty object when nothing is visible", () => {
    expect(
      getHorizontalPanelSizes({
        editors: false,
        logic: false,
        runner: false,
        preview: false,
        ai: false,
      }),
    ).toEqual({});
  });
});
