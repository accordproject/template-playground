import { test, expect } from '@playwright/test';

test.describe('Share Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });
    await page.getByRole('button', { name: /Start building/ }).click();
    await page.getByRole('button', { name: 'Start with Consulting Agreement', exact: true }).click();
    await page.getByRole('button', { name: /Deploy/ }).click();
  });

  test('should copy shareable link to clipboard and load template from shared URL', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const shareCard = page.getByRole('region', { name: 'Share link' });
    await shareCard.getByRole('button', { name: 'Copy link' }).click();

    await expect(page.getByText('Link copied')).toBeVisible({ timeout: 5000 });

    const shareableLink = await page.evaluate(() => navigator.clipboard.readText());
    expect(shareableLink, 'Shareable link should be a non-empty string').toBeTruthy();

    const url = new URL(shareableLink);
    const hashParams = new URLSearchParams(url.hash.slice(1));
    const dataParam = hashParams.get('data');
    expect(dataParam, `URL should contain a "data" parameter in hash. Received URL: "${shareableLink}"`).toBeTruthy();

    await page.goto(`/#data=${dataParam}`);
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    await page.getByText('Preview', { exact: true }).click();
    await expect(page.locator('.nd-preview-page')).toBeVisible({ timeout: 30000 });
  });
});
