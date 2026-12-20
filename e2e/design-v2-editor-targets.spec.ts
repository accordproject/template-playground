import { test, expect } from "@playwright/test";

test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: "http://localhost:5173",
        localStorage: [
          { name: "hasVisited", value: "true" },
          { name: "isDesignV2Enabled", value: "true" },
        ],
      },
    ],
  },
});

test.describe("Design v2 editor targets", () => {
  test("Deploy card updates guidance for each editor target", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.locator(".nd-rail")).toBeVisible({
      timeout: 30000,
    });

    // Enter the Design V2 workflow.
    await page.locator(".nd-hero-actions button").first().click();

    // Navigate to Deploy using the stepper.
    const stepper = page.locator(".nd-stepper-cards");
    await expect(stepper).toBeVisible();

    await stepper.getByRole("button", { name: /Deploy/ }).click();

    const card = page.getByRole("article", {
      name: "Open in an editor",
    });

    await expect(card).toBeVisible();

    // Verify the primary save action and editor selector.
    await expect(
      card.getByRole("button", { name: "Save as folder" }),
    ).toBeVisible();

    const selector = card.getByRole("combobox", {
      name: "Choose an editor",
    });

    await expect(selector).toBeVisible();
    await expect(card).toContainText(
      "Save as folder works in Chrome or Edge; Firefox and Safari download a .cta.",
    );

    // Verify the default VS Code Web instructions.
    await expect(card.getByRole("status")).toContainText(
      "In vscode.dev, choose File > Open Folder.",
    );

    // Verify selecting Desktop VS Code updates the instructions.
    await selector.focus();
    await selector.press("Enter");
    await selector.press("ArrowDown");
    await selector.press("Enter");

    await expect(card.getByRole("status")).toContainText(
      "Open the saved folder in VS Code (File > Open Folder).",
    );
    const macOSGuidance = card.locator(".nd-editor-macos-guidance");
    await expect(macOSGuidance).toContainText("macOS: code command may need setup");
    await macOSGuidance.locator("summary").click();
    await expect(macOSGuidance).toContainText(
      "Shell Command: Install 'code' command in PATH",
    );
    await expect(macOSGuidance).toContainText("File > Open Folder");

    // Verify selecting Claude Code updates the instructions.
    await selector.focus();
    await selector.press("Enter");
    await selector.press("ArrowDown");
    await selector.press("Enter");

    await expect(card.getByRole("status")).toContainText(
      "In a terminal in the saved folder, run `claude`.",
    );

    // Choosing an editor updates guidance instead of navigating away.
    await expect(card.getByRole("link")).toHaveCount(0);
  });
});
