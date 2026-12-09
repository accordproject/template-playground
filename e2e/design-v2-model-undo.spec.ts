import { expect, test } from '@playwright/test';
import { MODEL } from '../src/samples/consultingAgreement';

declare global {
  interface Window {
    monaco: typeof import('monaco-editor');
  }
}

test.use({ storageState: { cookies: [], origins: [] } });

test('model edits can be undone after switching steps and reopening the pane', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: /Start building/ }).click();

  const stepper = page.locator('.nd-stepper-cards');
  const dataStep = stepper.getByRole('button', { name: /model\.cto/ });
  const model = page.getByRole('region', { name: 'Model', exact: true });
  const editor = model.locator('.monaco-editor');
  const note = '// Model drafting note';
  const editedModel = `${note}\n${MODEL}`;

  // Monaco only renders the lines in view. Read the document itself so the
  // assertions still work when the editor scrolls or the viewport is shorter.
  const expectModel = async (value: string) => {
    await expect(editor).toBeVisible({ timeout: 30000 });
    await expect.poll(() => editor.evaluate(node =>
      window.monaco.editor.getEditors().find(candidate => candidate.getDomNode() === node)?.getValue()
    )).toBe(value);
  };

  const addNote = async () => {
    await expectModel(MODEL);
    await editor.evaluate((node, text) => {
      const instance = window.monaco.editor.getEditors().find(candidate => candidate.getDomNode() === node);
      if (!instance) throw new Error('Model editor is missing');
      instance.pushUndoStop();
      instance.executeEdits('test', [{ range: new window.monaco.Range(1, 1, 1, 1), text: `${text}\n` }]);
      instance.pushUndoStop();
    }, note);
    await expectModel(editedModel);
  };

  const pressInEditor = async (shortcut: string) => {
    await editor.evaluate(node =>
      window.monaco.editor.getEditors().find(candidate => candidate.getDomNode() === node)?.focus()
    );
    await page.keyboard.press(shortcut);
  };

  const undo = async () => {
    await pressInEditor('Control+z');
    await expectModel(MODEL);
  };

  await dataStep.click();
  await addNote();
  await stepper.getByRole('button', { name: /text\.md/ }).click();
  await dataStep.click();
  await expectModel(editedModel);
  await undo();

  await addNote();
  await model.getByRole('button', { name: 'Close model.cto' }).click();
  await expect(editor).toHaveCount(0);
  await page.getByRole('button', { name: '+ model.cto', exact: true }).click();
  await expectModel(editedModel);
  await undo();

  await pressInEditor('Control+y');
  await expectModel(editedModel);
  await undo();

  // The current model has a note in its redo history. Replacing the template
  // and returning to the same sample must start with a clean undo stack.
  const templateStep = stepper.getByRole('button', { name: /pick a starting point/ });
  await templateStep.click();
  await page.getByRole('button', { name: 'Start with Residential Lease' }).click();
  await templateStep.click();
  await page.getByRole('button', { name: 'Start with Consulting Agreement' }).click();
  await dataStep.click();
  await expectModel(MODEL);
  await pressInEditor('Control+y');
  await expectModel(MODEL);
});
