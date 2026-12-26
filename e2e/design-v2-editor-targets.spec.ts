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
    await card
      .getByRole("button", { name: "View editor instructions" })
      .click();

    const dialog = page.getByRole("dialog");
    await expect(card).toContainText(
      "Save as folder works in Chrome or Edge; Firefox and Safari download a .cta.",
    );

    // Verify the default VS Code Web instructions.
    await expect(dialog.getByRole("status")).toContainText(
      "In vscode.dev, choose File > Open Folder",
    );
    const vscodeWebLink = dialog.getByRole("link", {
      name: "Open VS Code for the Web",
    });
    await expect(vscodeWebLink).toHaveAttribute("href", "https://vscode.dev");
    await expect(vscodeWebLink).toHaveAttribute("target", "_blank");
    await expect(vscodeWebLink).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );

    // Close modal before changing editor.
    await dialog
      .locator(".ant-modal-footer")
      .getByRole("button", { name: "Close" })
      .click();

    await expect(dialog).toBeHidden();

    // Verify selecting Desktop VS Code updates the instructions.
    await card.locator(".ant-select-selector").click();
    await page.getByText("Desktop VS Code", { exact: true }).last().click();

    await card
      .getByRole("button", { name: "View editor instructions" })
      .click();

    await expect(dialog.getByRole("status")).toContainText(
      "open it in VS Code (File > Open Folder)",
    );
    await expect(
      dialog.getByRole("link", { name: "Open VS Code for the Web" }),
    ).toHaveCount(0);

    const macOSGuidance = dialog.locator(".nd-editor-macos-guidance");

    await expect(macOSGuidance).toContainText(
      "macOS: code command may need setup",
    );

    await macOSGuidance.locator("summary").click();

    await expect(macOSGuidance).toContainText(
      "Shell Command: Install 'code' command in PATH",
    );

    await expect(macOSGuidance).toContainText("File > Open Folder");

    // Close modal before selecting Claude Code.
    await dialog
      .locator(".ant-modal-footer")
      .getByRole("button", { name: "Close" })
      .click();

    await expect(dialog).toBeHidden();

    // Verify selecting Claude Code updates the instructions.
    await card.locator(".ant-select-selector").click();
    await page.getByText("Claude Code", { exact: true }).last().click();

    await card
      .getByRole("button", { name: "View editor instructions" })
      .click();

    await expect(dialog.getByRole("status")).toContainText(
      "Run claude from a terminal inside the saved folder",
    );
    await expect(dialog.getByRole("status")).not.toContainText("`");
    await expect(
      dialog.getByRole("link", { name: "Open VS Code for the Web" }),
    ).toHaveCount(0);
  });
});
