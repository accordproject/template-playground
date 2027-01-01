import { test, expect } from '@playwright/test';

test.describe('App Loading', () => {
  test('should load the app and display Design V2 shell', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    await expect(page.locator('.nd-rail')).toBeVisible();
    await expect(page.getByRole('button', { name: /Start building/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  });

  test('should display editor and preview views in Design V2', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    await page.getByRole('button', { name: /Start building/ }).click();
    await page.getByRole('button', { name: 'Start with Consulting Agreement', exact: true }).click();

    await expect(page.locator('.nd-view-text .monaco-editor')).toBeVisible({ timeout: 30000 });
    await page.getByText('Preview', { exact: true }).click();
    await expect(page.locator('.nd-preview-page')).toBeVisible({ timeout: 30000 });
  });
});

test.describe('Dark Mode', () => {
  test('should toggle dark mode via Settings modal', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    const initialTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );

    const settingsButton = page.getByRole('button', { name: 'Settings' });
    await expect(settingsButton).toBeVisible();
    await settingsButton.click();

    const settingsModal = page.getByRole('dialog');
    await expect(settingsModal).toBeVisible({ timeout: 5000 });
    await expect(settingsModal.getByRole('switch', { name: 'Use classic playground' })).toHaveCount(0);

    const darkModeToggle = settingsModal.getByTestId('dark-mode-toggle');
    await expect(darkModeToggle).toBeVisible();
    await darkModeToggle.click();

    await page.keyboard.press('Escape');
    await expect(settingsModal).toBeHidden({ timeout: 3000 });

    const newTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    expect(newTheme).not.toBe(initialTheme);
  });
});
