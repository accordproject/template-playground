import { test, expect } from '@playwright/test';

/**
 * Design v2 at a tablet width. Between 601px and 900px the six step cards
 * don't fit on one row at full size, so they used to wrap into an uneven
 * second row. They should stay on a single row.
 */
test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 700, height: 900 },
});

test.describe('Design v2 at tablet widths', () => {
  test('the step bar keeps all six steps on one row', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Got it' }).click();
    await page.getByRole('button', { name: /Start building/ }).click();

    const steps = page.locator('.nd-stepper-cards .nd-step');
    await expect(steps).toHaveCount(6);

    const tops = await steps.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(1);
  });
});
