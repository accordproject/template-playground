import { test, expect, type Page } from '@playwright/test';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function sourceText(page: Page) {
  // Read the full document, including anything Monaco has virtualized away.
  await page.locator('.nd-view-text').getByRole('button', { name: /copy/i }).click();
  return page.evaluate(() => navigator.clipboard.readText());
}

for (const selection of ['Payment due ', ' Payment due', ' Payment due ']) {
  for (const button of ['Bold', 'Italic']) {
    test(`${button} preserves boundary spaces in ${JSON.stringify(selection)}`, async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('isDesignV2Enabled', 'true');
        localStorage.setItem('hasVisited', 'true');
      });
      await page.goto('/');
      await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30_000 });
      await page.getByRole('button', { name: /Start building/ }).click();
      await page.getByRole('button', { name: 'Start with Consulting Agreement', exact: true }).click();
      const editor = page.locator('.nd-view-text .monaco-editor');
      await expect(editor).toBeVisible({ timeout: 30_000 });
      await editor.click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type(selection);
      await page.keyboard.press('Control+a');
      await page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: button, exact: true }).click();

      const marker = button === 'Bold' ? '**' : '*';
      const leading = selection.startsWith(' ') ? ' ' : '';
      const trailing = selection.endsWith(' ') ? ' ' : '';
      const formatted = `${leading}${marker}Payment due${marker}${trailing}`;
      await expect.poll(() => sourceText(page)).toBe(formatted);

      await editor.locator('textarea').focus();
      await page.keyboard.press('Control+z');
      await expect.poll(() => sourceText(page)).toBe(selection);
      await editor.locator('textarea').focus();
      await page.keyboard.press('Control+Shift+z');
      await expect.poll(() => sourceText(page)).toBe(formatted);

      await page.getByText('Preview', { exact: true }).click();
      const preview = page.getByRole('region', { name: 'Preview', exact: true });
      // The preview initially retains the previous agreement while rebuilding.
      await expect(preview.locator('.nd-preview-page')).toHaveText('Payment due', { timeout: 60_000 });
      await expect(preview.locator(button === 'Bold' ? 'strong' : 'em')).toHaveText('Payment due', { timeout: 60_000 });
      await expect(preview.locator('li')).toHaveCount(0);
    });
  }
}
