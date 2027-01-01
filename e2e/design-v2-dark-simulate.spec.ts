import { test, expect } from '@playwright/test';

/**
 * Design v2 in dark mode: the Simulate borders must not keep their
 * light-theme colours (#1463).
 */
test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: 'http://localhost:5173',
        localStorage: [
          { name: 'hasVisited', value: 'true' },
          { name: 'isDesignV2Enabled', value: 'true' },
          { name: 'theme', value: 'dark' },
        ],
      },
    ],
  },
});

// Light theme uses #c8ebda and #a9c6cb here; dark mode must override both.
const DARK_OK_BORDER = 'rgb(44, 81, 67)'; // #2c5143
const DARK_RUN_HOVER_BORDER = 'rgb(77, 119, 125)'; // --nd-card-line-hover in dark mode
const DARK_FAILED_BORDER = 'rgb(99, 56, 59)'; // #63383b

const borderColor = (locator: import('@playwright/test').Locator) =>
  locator.evaluate((el) => getComputedStyle(el).borderTopColor);

test.describe('Design v2 Simulate in dark mode', () => {
  test('result pane and run hover use dark borders, and failed runs stay red', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.nd-rail')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.locator('.nd-hero-actions button').first().click();
    await page.getByRole('button', { name: 'Start with Late Payment Penalty' }).click();
    await page.locator('.nd-stepper-cards').getByRole('button', { name: /Simulate/ }).click();

    await page.getByRole('button', { name: /Start the contract/ }).click();
    const okPane = page.locator('.nd-sim-pane-ok');
    await expect(okPane).toBeVisible({ timeout: 30000 });
    await expect.poll(() => borderColor(okPane)).toBe(DARK_OK_BORDER);

    await page.getByRole('button', { name: /Send/ }).click();
    const runs = page.getByRole('list', { name: 'Runs' }).locator('.nd-run');
    await expect(runs).toHaveCount(2, { timeout: 30000 });

    const inactiveRun = runs.and(page.locator(':not(.nd-run-active)')).first();
    await inactiveRun.hover();
    // The border animates for 160ms, so poll until it settles.
    await expect.poll(() => borderColor(inactiveRun)).toBe(DARK_RUN_HOVER_BORDER);

    // A failed run keeps its red border on hover.
    const requestEditor = page.locator('.nd-sim-request-editor .monaco-editor');
    await requestEditor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('{ not json');
    await page.getByRole('button', { name: /Send/ }).click();
    await expect(runs).toHaveCount(3, { timeout: 30000 });

    const failedRun = runs.and(page.locator('.nd-run-failed'));
    await expect(failedRun).toHaveCount(1);
    await runs.first().click();
    await expect(failedRun).not.toHaveClass(/nd-run-active/);
    await failedRun.hover();
    // It starts red, so wait for the 160ms border transition before reading it.
    await page.waitForTimeout(500);
    expect(await borderColor(failedRun)).toBe(DARK_FAILED_BORDER);
  });
});
