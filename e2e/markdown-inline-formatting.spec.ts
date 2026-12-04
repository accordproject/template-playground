import { expect, test } from "@playwright/test";

async function setTemplateValue(
  page: import("@playwright/test").Page,
  value: string
): Promise<void> {
  const editor = page.locator(".monaco-editor").nth(1);
  await editor.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.type(value);
  const lines = value.split(/\r\n|\r|\n/);
  const editorLines = editor.locator(".view-line");
  await expect(editorLines).toHaveCount(lines.length);
  for (let index = 0; index < lines.length; index += 1) {
    await expect(editorLines.nth(index)).toContainText(lines[index]);
  }
}

test.describe("Markdown inline formatting selection", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("hasVisited", "true");
      localStorage.setItem("isDesignV2Enabled", "false");
    });
    await page.goto("/");
    await expect(page.locator(".app-spinner-container")).toBeHidden({
      timeout: 30000,
    });
    await expect(page.locator(".monaco-editor").nth(1)).toBeVisible();
  });

  for (const level of [1, 2, 3]) {
    for (const firstFormat of ["Bold", "Italic"] as const) {
      const secondFormat = firstFormat === "Bold" ? "Italic" : "Bold";

      test(`preserves H${level} through ${firstFormat} then ${secondFormat}`, async ({
        page,
      }) => {
        const editor = page.locator(".monaco-editor").nth(1);
        const headingMarker = "#".repeat(level);
        const headingPrefix = `${headingMarker} `;
        const text = "Heading text";
        const viewLines = editor.locator(".view-lines");
        const headingButton = page.getByRole("button", {
          name: `Heading ${level}`,
        });

        await setTemplateValue(page, text);
        await headingButton.click();
        await expect(viewLines).toContainText(`${headingPrefix}${text}`);
        await expect(headingButton).toHaveAttribute(
          "data-format-state",
          "active"
        );

        await editor.click();
        await page.keyboard.press("Control+Home");
        for (let index = 0; index < headingPrefix.length; index += 1) {
          await page.keyboard.press("ArrowRight");
        }
        await page.keyboard.press("Shift+End");

        await page.getByRole("button", { name: firstFormat }).click();
        const firstPrefix = firstFormat === "Bold" ? "**" : "*";
        await expect(viewLines).toContainText(
          `${headingPrefix}${firstPrefix}${text}${firstPrefix}`
        );
        await expect(headingButton).toHaveAttribute(
          "data-format-state",
          "active"
        );

        await page.getByRole("button", { name: secondFormat }).click();
        await expect(viewLines).toContainText(
          `${headingPrefix}**_${text}_**`
        );
        await expect(headingButton).toHaveAttribute(
          "data-format-state",
          "active"
        );
      });
    }
  }

  test("preserves paragraph formatting and collapsed-cursor behavior", async ({
    page,
  }) => {
    const editor = page.locator(".monaco-editor").nth(1);
    const viewLines = editor.locator(".view-lines");
    const text = "Paragraph text";
    await setTemplateValue(page, text);
    await editor.click();
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("Shift+End");

    await page.getByRole("button", { name: "Bold" }).click();
    await expect(viewLines).toContainText(`**${text}**`);
    await page.getByRole("button", { name: "Italic" }).click();
    await expect(viewLines).toContainText(`**_${text}_**`);

    await setTemplateValue(page, "plain");
    await editor.click();
    await page.keyboard.press("Control+Home");
    for (let index = 0; index < 3; index += 1) {
      await page.keyboard.press("ArrowRight");
    }
    await page.getByRole("button", { name: "Bold" }).click();
    await expect(viewLines).toContainText("pla****in");
  });

  test("preserves a multiline selection's content range", async ({ page }) => {
    const editor = page.locator(".monaco-editor").nth(1);
    const viewLines = editor.locator(".view-lines");
    await setTemplateValue(page, "first\nsecond");
    await editor.click();
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowRight");
    await page.keyboard.press("Shift+ArrowRight");

    await page.getByRole("button", { name: "Bold" }).click();
    await expect(viewLines).toContainText("f**irst");
    await expect(viewLines).toContainText("sec**ond");
  });
});
