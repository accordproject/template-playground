import { test, expect } from '@playwright/test';

test.describe('Navigation', () => {
  test('should navigate back to playground from Learn page', async ({ page }) => {
    await page.goto('/learn/intro');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    const homeLink = page.getByRole('link', { name: 'Template Playground' }).first();
    await expect(homeLink).toBeVisible();
    await homeLink.click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });
    await expect(page.locator('.nd-rail')).toBeVisible({ timeout: 30000 });
  });

  test('should have Help dropdown menu on Learn page', async ({ page }) => {
    await page.goto('/learn/intro');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    const helpButton = page.getByRole('button', { name: /Help/i });
    if (await helpButton.isVisible()) {
      await helpButton.click();
      await expect(page.getByText('About')).toBeVisible();
      await expect(page.getByText('Community')).toBeVisible();
      await expect(page.getByRole('link', { name: /Documentation/i })).toBeVisible();
    }
  });

  test('should have external links in Design V2 rail', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    const githubLink = page.locator('.nd-rail a[href="https://github.com/accordproject/template-playground"]');
    await expect(githubLink).toBeVisible();

    const discordLink = page.locator('.nd-rail a[href="https://discord.com/invite/Zm99SKhhtA"]');
    await expect(discordLink).toBeVisible();
  });
});
