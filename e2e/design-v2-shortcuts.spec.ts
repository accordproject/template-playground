import { test, expect, type Page } from '@playwright/test';

/**
 * Design v2 keyboard shortcuts with the real Monaco editor, which the unit
 * tests stand in for. Only keys that behave the same on every platform are
 * pressed inside the editor (on a Mac, Option+arrows move by word there).
 */
test.use({
  storageState: {
    cookies: [],
    origins: [
      { origin: 'http://localhost:5173', localStorage: [{ name: 'designV2NoticeSeen', value: 'true' }] },
    ],
  },
});

const currentStep = (page: Page) => page.locator('.nd-stepper-cards [aria-current="step"]');

const openTextStep = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Start building/ }).click();
  await page.getByRole('button', { name: 'Start with Consulting Agreement' }).click();

  const editor = page.getByRole('region', { name: 'Text' }).locator('.monaco-editor');
  await expect(editor).toBeVisible({ timeout: 30000 });
  return editor;
};

test.describe('Design v2 keyboard shortcuts', () => {
  test('move between steps, starting from inside the editor', async ({ page }) => {
    const editor = await openTextStep(page);
    await editor.locator('.view-line').first().click();

    await page.keyboard.press('Alt+Digit3');
    await expect(currentStep(page)).toContainText('Data');

    await page.keyboard.press('Alt+ArrowRight');
    await expect(currentStep(page)).toContainText('Logic');

    // This template has no logic, so Simulate is passed over.
    await page.keyboard.press('Alt+ArrowRight');
    await expect(currentStep(page)).toContainText('Deploy');
  });

  test('Alt+P previews and returns to the caret without the mouse', async ({ page }) => {
    const editor = await openTextStep(page);
    await editor.locator('.view-line').first().click();
    await page.keyboard.press('End');
    const preview = page.getByRole('region', { name: 'Preview' });

    await page.keyboard.press('Alt+KeyP');
    await expect(preview).toBeVisible();
    // The hidden editor must not take this.
    await page.keyboard.type('UNSEEN');

    await page.keyboard.press('Alt+KeyP');
    await expect(preview).toHaveCount(0);
    await expect(editor.locator('textarea')).toBeFocused();
    await page.keyboard.type('SEEN');

    await expect(editor.locator('.view-lines')).toContainText('SEEN');
    await expect(editor.locator('.view-lines')).not.toContainText('UNSEEN');
  });

  test('are listed in the header, except at phone widths', async ({ page }) => {
    await openTextStep(page);
    const button = page.getByRole('button', { name: 'Shortcuts' });

    await button.click();
    await expect(page.getByText('Keyboard shortcuts')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(button).toBeHidden();
  });
});
