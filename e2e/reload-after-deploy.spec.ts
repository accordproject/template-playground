import { test, expect } from '@playwright/test';

/*
 * A deploy removes the previous build's files, so a page opened before it
 * can no longer load the code it fetches on first use, such as the Learn page
 * (React.lazy). Aborting that one request plays the deploy. The page should
 * say what happened and offer a reload, and the reload should keep the work,
 * which is not otherwise saved anywhere.
 */
const LEARN_PAGE_CODE = /\/(src\/pages\/LearnNow\.tsx|assets\/LearnNow-[\w-]+\.js)(\?|$)/;

test.describe('Files removed by a deploy', () => {
  test('a page opened before the deploy offers a reload that keeps the work', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });

    // Some work that exists only in this page.
    const preview = page.locator('.main-container-agreement');
    const template = page.locator('.tour-template-mark .monaco-editor');
    await expect(template).toBeVisible({ timeout: 30000 });
    await template.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n\nWritten before the deploy.');
    await expect(preview).toContainText('Written before the deploy.', { timeout: 60000 });

    // The deploy has removed the Learn page's file.
    await page.route(LEARN_PAGE_CODE, (route) => route.abort());
    await page.locator('.learnNow-button').click();
    await expect(page.getByRole('heading', { name: 'The playground has been updated' })).toBeVisible();

    // The reload loads the new build, and the work comes along in the URL.
    await page.unroute(LEARN_PAGE_CODE);
    await page.getByRole('button', { name: 'Reload and keep my work' }).click();
    await expect(page).toHaveURL(/#data=/);
    await expect(page.locator('.app-spinner-container')).toBeHidden({ timeout: 30000 });
    await expect(preview).toContainText('Written before the deploy.', { timeout: 60000 });
  });
});
