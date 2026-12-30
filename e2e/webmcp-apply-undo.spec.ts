import { test, expect, type Page } from '@playwright/test';
import LZString from 'lz-string';

/**
 * The WebMCP draft tools end to end: an agent applies a change through
 * playground_apply_draft, the user sees the notice and the new preview, and
 * Undo puts the draft back. Browsers here have no WebMCP, so a stand-in
 * document.modelContext, installed before the app loads, records the tools
 * the playground registers; the test calls them as an agent would.
 */

const MODEL = `namespace hello@1.0.0

@template
concept HelloWorld {
    o String name
}`;
const DATA = JSON.stringify({ $class: 'hello@1.0.0.HelloWorld', name: 'Ada' });
const TEXT = 'Hello {{name}}, from the user.';

const link = () =>
  `/#data=${LZString.compressToEncodedURIComponent(JSON.stringify({ templateMarkdown: TEXT, modelCto: MODEL, data: DATA, agreementHtml: '' }))}`;

test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: 'http://localhost:5173',
        localStorage: [
          { name: 'hasVisited', value: 'true' },
          { name: 'isDesignV2Enabled', value: 'true' },
          { name: 'designV2NoticeSeen', value: 'true' },
        ],
      },
    ],
  },
});

type Result = Record<string, unknown>;

/** Calls a registered tool in the page, as the browser would for an agent. */
const callTool = (page: Page, name: string, input: Record<string, unknown> = {}) =>
  page.evaluate(
    ([toolName, toolInput]) => {
      const tools = (window as unknown as { __webmcpTools: Map<string, { execute: (i: unknown, o: { signal: AbortSignal }) => Promise<unknown> }> }).__webmcpTools;
      const tool = tools.get(toolName as string);
      if (!tool) throw new Error(`${toolName as string} is not registered`);
      return tool.execute(toolInput, { signal: new AbortController().signal });
    },
    [name, input] as const,
  ) as Promise<Result>;

/**
 * Waits for the shared template to load, then opens the preview on the Text
 * step. Depending on timing the page shows the welcome screen or the
 * Template step first; "Start building" keeps a shared template.
 */
async function openTextStep(page: Page) {
  await expect.poll(() => draftText(page), { timeout: 60_000 }).toBe(TEXT);
  const steps = page.getByRole('navigation', { name: 'Steps' });
  const start = page.getByRole('button', { name: /Start building/ });
  await expect(steps.or(start)).toBeVisible();
  if (await start.isVisible()) await start.click();
  await steps.getByRole('button', { name: /^2 Text/ }).click();
  await page.getByLabel('Write or preview').getByText('Preview', { exact: true }).click();
}

/** The draft's text once the tools are registered; null before. */
const draftText = async (page: Page) => {
  try {
    return (await callTool(page, 'playground_get_draft')).text;
  } catch {
    return null;
  }
};

test.describe('WebMCP draft tools', () => {
  // The first render downloads TypeScript's type definitions; see rebuild-sandbox.spec.ts.
  test.describe.configure({ timeout: 240_000 });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const tools = new Map<string, unknown>();
      (window as unknown as { __webmcpTools: typeof tools }).__webmcpTools = tools;
      Object.defineProperty(document, 'modelContext', {
        configurable: true,
        value: {
          registerTool(tool: { name: string }, options?: { signal?: AbortSignal }) {
            tools.set(tool.name, tool);
            options?.signal?.addEventListener('abort', () => tools.delete(tool.name));
            return Promise.resolve();
          },
        },
      });
    });
  });

  test('an applied change shows in the preview with a notice, and Undo puts the draft back', async ({ page }) => {
    await page.goto(link());
    await openTextStep(page);

    const preview = page.getByRole('region', { name: 'Preview' });
    await expect(preview).toContainText('from the user', { timeout: 180_000 });

    const draft = await callTool(page, 'playground_get_draft');
    expect(draft.text).toBe(TEXT);

    const applied = await callTool(page, 'playground_apply_draft', {
      text: 'Hello {{name}}, from the agent.',
      revision: draft.revision,
    });
    expect(applied).toMatchObject({ changed: ['text'], undoable: true });

    const notice = page.getByRole('region', { name: 'Change made by your agent' });
    await expect(notice).toContainText('Your agent changed this template: the text.');
    await expect(preview).toContainText('from the agent');

    await notice.getByRole('button', { name: 'Undo' }).click();

    await expect(notice).toHaveCount(0);
    await expect(preview).toContainText('from the user', { timeout: 60_000 });
    expect((await callTool(page, 'playground_get_draft')).text).toBe(TEXT);
  });

  test('a change made on a revision the draft has moved past is refused', async ({ page }) => {
    await page.goto(link());
    await expect.poll(() => draftText(page), { timeout: 60_000 }).toBe(TEXT);

    const { revision } = await callTool(page, 'playground_get_draft');
    const first = await callTool(page, 'playground_apply_draft', { data: DATA.replace('Ada', 'Grace'), revision });
    expect(first).toMatchObject({ changed: ['data'] });

    // Made on the draft before the first change: refused, so the first is never overwritten unseen.
    const stale = await callTool(page, 'playground_apply_draft', { text: 'Hello {{name}}, from the agent.', revision });
    expect(stale).toMatchObject({ isError: true, error: { code: 'DRAFT_CHANGED' } });
    expect((await callTool(page, 'playground_get_draft')).text).toBe(TEXT);
  });
});
