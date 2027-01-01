import { test, expect, type Page } from '@playwright/test';
import LZString from 'lz-string';

/**
 * The per-file "↺ reset" of design v2 (#1307), against the real editors: the
 * editor shows the restored file, Undo brings the edit back, and only that
 * file changes.
 */
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 } });

// Each test loads the app and its editors, and several reset more than one file.
test.describe.configure({ timeout: 90000 });

const MARK = 'zzz-edited ';

/** The content of the mounted editor for `language`; null until it has loaded. */
const editorText = (page: Page, language: string) =>
  page.evaluate((id) => {
    const { monaco } = window as unknown as { monaco?: typeof import('monaco-editor') };
    const editor = monaco?.editor.getEditors().find((e) => e.getModel()?.getLanguageId() === id);
    return editor?.getModel()?.getValue() ?? null;
  }, language);

const loadedText = async (page: Page, language: string) => {
  await expect.poll(() => editorText(page, language), { timeout: 60000 }).not.toBeNull();
  return (await editorText(page, language))!;
};

/**
 * Monaco's own undo command. Its key binding follows the user agent, which
 * the Playwright device sets apart from the machine running the test.
 */
const undo = (page: Page, language: string) =>
  page.evaluate((id) => {
    const { monaco } = window as unknown as { monaco: typeof import('monaco-editor') };
    monaco.editor.getEditors().find((e) => e.getModel()?.getLanguageId() === id)?.trigger('test', 'undo', null);
  }, language);

/** Waits for the editor to load, then types at its very start, as a user would. */
const typeAtStart = async (page: Page, language: string, text = MARK) => {
  await loadedText(page, language);
  await page.evaluate((id) => {
    const { monaco } = window as unknown as { monaco: typeof import('monaco-editor') };
    const editor = monaco.editor.getEditors().find((e) => e.getModel()?.getLanguageId() === id);
    editor?.focus();
    editor?.setPosition({ lineNumber: 1, column: 1 });
  }, language);
  await page.keyboard.type(text);
  await expect.poll(() => editorText(page, language)).toContain(text.trim());
};

const resetIn = (page: Page, pane: string) =>
  page.getByRole('region', { name: pane }).getByRole('button', { name: '↺ reset' });

const step = (page: Page, label: string) =>
  page.getByRole('navigation').getByRole('button', { name: new RegExp(label) });

const pickTemplate = async (page: Page, name: string) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Start building/ }).click();
  await page.getByRole('button', { name: `Start with ${name}` }).click();
};

/** Edits the file and resets it, then checks that Undo brings the edit back. */
const resetAndUndo = async (page: Page, pane: string, language: string, file: string) => {
  await expect(resetIn(page, pane)).toBeDisabled();
  const original = await loadedText(page, language);
  await typeAtStart(page, language);
  await expect(resetIn(page, pane)).toBeEnabled();

  await resetIn(page, pane).click();
  await expect.poll(() => editorText(page, language)).toBe(original);
  await expect(resetIn(page, pane)).toBeDisabled();
  await expect(page.getByText(new RegExp(`${file} reset to`)).first()).toBeVisible();

  await undo(page, language);
  await expect.poll(() => editorText(page, language)).toContain(MARK.trim());
  await expect(resetIn(page, pane)).toBeEnabled();
  await resetIn(page, pane).click();
  await expect.poll(() => editorText(page, language)).toBe(original);
};

test('resets model.cto, data.json and text.md of a sample, each on its own', async ({ page }) => {
  await pickTemplate(page, 'Consulting Agreement');

  // Text step.
  await typeAtStart(page, 'markdown');
  const editedText = await loadedText(page, 'markdown');

  // Data step: resetting these two leaves the edited text alone.
  await step(page, 'Data').click();
  await resetAndUndo(page, 'Model', 'concerto', 'model.cto');
  await resetAndUndo(page, 'Data', 'json', 'data.json');

  await step(page, 'Text').click();
  await expect.poll(() => editorText(page, 'markdown')).toBe(editedText);
  await resetIn(page, 'Text').click();
  await expect.poll(() => editorText(page, 'markdown')).not.toContain(MARK.trim());
  await resetAndUndo(page, 'Text', 'markdown', 'text.md');
});

test('resets logic.ts and compiles the restored logic', async ({ page }) => {
  await pickTemplate(page, 'Late Payment Penalty');
  await step(page, 'Logic').click();
  const logic = page.getByRole('region', { name: 'Logic' });
  const reset = page.getByRole('button', { name: '↺ reset' });
  await expect(logic.getByText('compiled', { exact: true })).toBeVisible({ timeout: 60000 });
  const original = await loadedText(page, 'typescript');
  await expect(reset).toBeDisabled();

  await typeAtStart(page, 'typescript', 'const broken: = ;\n');
  await reset.click();

  await expect.poll(() => editorText(page, 'typescript')).toBe(original);
  await expect(reset).toBeDisabled();
  await expect(logic.getByText('compiled', { exact: true })).toBeVisible({ timeout: 60000 });
});

test('empties logic.ts, after asking, on a sample without logic', async ({ page }) => {
  await pickTemplate(page, 'Consulting Agreement');
  await step(page, 'Logic').click();
  await page.getByRole('button', { name: 'Start from boilerplate' }).click();
  const reset = page.getByRole('button', { name: '↺ reset' });

  await reset.click();
  await page.getByRole('button', { name: 'Keep' }).click();
  await expect.poll(() => editorText(page, 'typescript')).toContain('class ContractLogic');

  await reset.click();
  await expect(page.getByRole('button', { name: 'Keep' })).toBeFocused();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('This template has no logic')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start from boilerplate' })).toBeFocused();
  await expect(reset).toBeDisabled();
});

test('resets a shared template to what the link carried', async ({ page }) => {
  const shared = {
    templateMarkdown: 'Hello {{name}}, this came from a link.\r\nSecond line.\r\n',
    modelCto: 'namespace org.acme.shared@1.0.0\n\n@template\nconcept Greeting {\n  o String name\n}\n',
    data: '{"$class":"org.acme.shared@1.0.0.Greeting","name":"Ana"}',
  };
  await page.goto(`/#data=${LZString.compressToEncodedURIComponent(JSON.stringify(shared))}`);
  await page.getByRole('button', { name: /Start building/ }).click();
  await step(page, 'Data').click();

  await resetAndUndo(page, 'Model', 'concerto', 'model.cto');
  await resetAndUndo(page, 'Data', 'json', 'data.json');
  expect(await editorText(page, 'json')).toBe(shared.data);

  await step(page, 'Text').click();
  await resetAndUndo(page, 'Text', 'markdown', 'text.md');
  await expect.poll(() => editorText(page, 'markdown')).toContain('this came from a link');
});
