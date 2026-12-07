import { expect, test } from '@playwright/test';
import { MODEL } from '../src/samples/consultingAgreement';

test.use({ storageState: { cookies: [], origins: [] } });

test('model edits can be undone after switching steps and reopening the pane', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: /Start building/ }).click();

  const stepper = page.locator('.nd-stepper-cards');
  const dataStep = stepper.getByRole('button', { name: /model\.cto/ });
  const model = page.getByRole('region', { name: 'Model', exact: true });
  const editor = model.locator('.monaco-editor');
  const lines = editor.locator('.view-lines');
  const note = '// Model drafting note';

  const addNote = async () => {
    await expect(lines).toBeVisible({ timeout: 30000 });
    await page.evaluate(text => navigator.clipboard.writeText(text), `${note}\n${MODEL}`);
    await lines.click({ position: { x: 90, y: 53 } });
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+v');
    await expect(lines).toContainText(note);
  };

  const undo = async () => {
    await lines.click({ position: { x: 90, y: 53 } });
    await page.keyboard.press('Control+z');
    await expect(lines).not.toContainText(note);
    await page.keyboard.press('ArrowRight');
  };

  await dataStep.click();
  await addNote();
  await stepper.getByRole('button', { name: /text\.md/ }).click();
  await dataStep.click();
  await expect(lines).toContainText(note);
  await undo();

  await addNote();
  await model.getByRole('button', { name: 'Close model.cto' }).click();
  await expect(editor).toHaveCount(0);
  await page.getByRole('button', { name: '+ model.cto', exact: true }).click();
  await expect(lines).toContainText(note);
  await undo();

  await page.keyboard.press('Control+y');
  await expect(lines).toContainText(note);
  await undo();

  // The current model has a note in its redo history. Replacing the template
  // and returning to the same sample must start with a clean undo stack.
  const templateStep = stepper.getByRole('button', { name: /pick a starting point/ });
  await templateStep.click();
  await page.getByRole('button', { name: 'Start with Residential Lease' }).click();
  await templateStep.click();
  await page.getByRole('button', { name: 'Start with Consulting Agreement' }).click();
  await dataStep.click();
  await lines.click({ position: { x: 90, y: 53 } });
  await page.keyboard.press('Control+y');
  await expect(lines).not.toContainText(note);
});
