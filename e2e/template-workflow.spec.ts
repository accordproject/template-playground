import { test, expect } from '@playwright/test';

test.describe('Template Workflow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });
    await page.getByRole('button', { name: /Start building/ }).click();
  });

  test('should pick a sample template and render its preview', async ({ page }) => {
    await page.getByRole('button', { name: 'Start with Residential Lease', exact: true }).click();
    await page.getByText('Preview', { exact: true }).click();

    await expect(page.locator('.nd-preview-page')).toContainText('Residential Lease', {
      timeout: 15000,
    });
  });

  test('should switch between Write and Preview modes on the Text step', async ({ page }) => {
    await page.getByRole('button', { name: 'Start with Residential Lease', exact: true }).click();

    const editor = page.locator('.nd-view-text .monaco-editor');
    await expect(editor).toBeVisible({ timeout: 30000 });

    await page.getByText('Preview', { exact: true }).click();
    await expect(page.locator('.nd-preview-page')).toBeVisible({ timeout: 15000 });

    await page.getByText('Write', { exact: true }).click();
    await expect(editor).toBeVisible({ timeout: 15000 });
  });

  test('should navigate across Text, Data, and Logic steps', async ({ page }) => {
    await page.getByRole('button', { name: 'Start with Late Payment Penalty', exact: true }).click();
    await expect(page.locator('.nd-view-text .monaco-editor')).toBeVisible({ timeout: 30000 });

    await page.getByRole('button', { name: /Data/ }).click();
    await expect(page.getByText('Model the data')).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: /Logic/ }).click();
    await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 30000 });
  });

  test('should show confirmation modal on unsaved edits and handle Cancel and Continue', async ({ page }) => {
    test.slow();

    await page.getByRole('button', { name: 'Start with Consulting Agreement', exact: true }).click();
    const editor = page.locator('.nd-view-text .monaco-editor');
    await expect(editor).toBeVisible({ timeout: 30000 });

    await editor.click();
    await page.keyboard.type(' ');

    await page.getByRole('button', { name: /Template/ }).click();
    await page.getByRole('button', { name: 'Start with Residential Lease', exact: true }).click();

    const confirmModal = page.locator('.ant-modal-confirm');
    await expect(confirmModal).toBeVisible({ timeout: 5000 });
    await expect(confirmModal.getByText('Switch templates?')).toBeVisible();

    await confirmModal.getByRole('button', { name: 'Keep editing' }).click();
    await expect(confirmModal).toBeHidden({ timeout: 3000 });

    await page.getByRole('button', { name: 'Start with Residential Lease', exact: true }).click();
    await expect(confirmModal).toBeVisible({ timeout: 5000 });
    await confirmModal.getByRole('button', { name: 'Switch template' }).click();
    await expect(confirmModal).toBeHidden({ timeout: 5000 });

    await page.getByText('Preview', { exact: true }).click();
    await expect(page.locator('.nd-preview-page')).toContainText('Residential Lease', {
      timeout: 30000,
    });
  });
});
