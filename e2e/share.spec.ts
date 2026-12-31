import { test, expect } from '@playwright/test';

test.describe('Share Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });
    await page.getByRole('button', { name: /Start building/ }).click();
    // Share a non-default template so loading the share link is distinguishable from the default sample.
    await page.getByRole('button', { name: 'Start with Residential Lease', exact: true }).click();
    await expect(page.locator('.nd-header-sample-name')).toHaveText('Residential Lease', { timeout: 30000 });
    await page.getByRole('button', { name: /Deploy/ }).click();
  });

  test('should copy shareable link to clipboard and load template from shared URL', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const shareCard = page.getByRole('article', { name: 'Share link' });
    await shareCard.getByRole('button', { name: 'Copy link' }).click();

    await expect(page.getByText('Link copied')).toBeVisible({ timeout: 5000 });

    const shareableLink = await page.evaluate(() => navigator.clipboard.readText());
    expect(shareableLink, 'Shareable link should be a non-empty string').toBeTruthy();

    const url = new URL(shareableLink);
    expect(url.hash.startsWith('#data='), `URL hash should start with "#data=". Received URL: "${shareableLink}"`).toBe(true);

    const sharedPage = await context.newPage();
    await sharedPage.goto(`${url.pathname}${url.hash}`);
    await expect(sharedPage.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    const steps = sharedPage.getByRole('navigation', { name: 'Steps' });
    const start = sharedPage.getByRole('button', { name: /Start building/ });
    await expect(steps.or(start)).toBeVisible({ timeout: 30000 });
    if (await start.isVisible()) await start.click();

    await expect(sharedPage.locator('.nd-header-sample-name')).toHaveText('Shared template', { timeout: 30000 });
    await steps.getByRole('button', { name: /^2 Text/ }).click();
    await sharedPage.getByLabel('Write or preview').getByText('Preview', { exact: true }).click();
    await expect(sharedPage.locator('.nd-preview-page')).toContainText('Residential Lease', { timeout: 30000 });
    await sharedPage.close();
  });
});
