import { test, expect, type Page } from '@playwright/test';

/**
 * Emptying logic.ts after a failed compile (#1365), against the real editor
 * and compiler: the footer must not keep reporting the deleted code's error.
 */
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });

/** Replaces the whole of logic.ts; false while its editor is not there yet. */
const setLogic = (page: Page, source: string) =>
  page.evaluate((value) => {
    const { monaco } = window as unknown as { monaco?: typeof import('monaco-editor') };
    const editor = monaco?.editor.getEditors().find((e) => e.getModel()?.getLanguageId() === 'typescript');
    editor?.setValue(value);
    return Boolean(editor);
  }, source);

const step = (page: Page, label: string) =>
  page.getByRole('navigation').getByRole('button', { name: new RegExp(label) });

test('emptying logic.ts clears the compile error from the footer', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await page.getByRole('button', { name: /Start building/ }).click();
  await page.getByRole('button', { name: 'Start with Late Payment Penalty' }).click();
  await step(page, 'Logic').click();

  // The template's own logic compiles on arrival.
  const compiled = page.getByText('compiled', { exact: true });
  await expect(compiled).toBeVisible({ timeout: 60000 });
  // The editor exists a moment before it passes changes on, so retry until the app has seen this one.
  await expect(async () => {
    expect(await setLogic(page, 'const x: number = "bad";')).toBe(true);
    await expect(compiled).toBeHidden({ timeout: 1000 });
  }).toPass({ timeout: 60000 });
  await page.getByRole('button', { name: /Next/ }).click();
  const problem = page.getByRole('status', { name: 'Problem', exact: true });
  await expect(problem).toBeVisible({ timeout: 60000 });

  await setLogic(page, '');
  await expect(problem).toHaveCount(0);
  await expect(page.getByText('✓ no problems')).toBeVisible();

  await step(page, 'Data').click();
  await step(page, 'Logic').click();
  await expect(page.getByText('This template has no logic')).toBeVisible();
  await expect(page.getByText('✓ no problems')).toBeVisible();
});
