import { test, expect } from '@playwright/test';

test.describe('Design v2 unconditional layout', () => {
  test('opens design v2 directly without any opt-out banner', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    await expect(page.locator('.nd-rail')).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('region', { name: 'About the new design' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Switch to classic' })).toHaveCount(0);
  });

  test('ignores and clears legacy classic opt-out storage keys', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('isDesignV2Enabled', 'false');
      localStorage.setItem('designV2NoticeSeen', 'true');
    });

    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    await expect(page.locator('.nd-rail')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.main-container')).toHaveCount(0);

    const keys = await page.evaluate(() => ({
      flag: localStorage.getItem('isDesignV2Enabled'),
      notice: localStorage.getItem('designV2NoticeSeen'),
    }));
    expect(keys).toEqual({ flag: null, notice: null });
  });
});
