import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { message } from "antd";
import "@testing-library/jest-dom";
import LearnContent from "../../components/Content";
import fetchContent from "../../utils/fetchContent";

vi.mock("../../utils/fetchContent", () => ({
  default: vi.fn(),
}));

describe("LearnContent clipboard copy", () => {
  let clipboardDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    vi.mocked(fetchContent).mockResolvedValue("```text\nexample\n```");
    vi.spyOn(message, "success").mockImplementation(vi.fn());
    vi.spyOn(message, "error").mockImplementation(vi.fn());
  });

  afterEach(() => {
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
    vi.restoreAllMocks();
  });

  const renderContent = () => {
    render(
      <MemoryRouter>
        <LearnContent file="module1.md" />
      </MemoryRouter>
    );
  };

  const clickCopyButton = async () => {
    await screen.findByText("example");
    const copyButton = screen
      .getAllByRole("button")
      .find((button) => button.textContent?.trim() === "");
    if (!copyButton) {
      throw new Error("Copy button was not rendered");
    }
    fireEvent.click(copyButton);
  };

  it("reports an error and does not show success when the clipboard write is rejected", async () => {
    const writeText = vi.fn().mockRejectedValue(
      new DOMException("Permission denied", "NotAllowedError")
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    vi.spyOn(console, "error").mockImplementation(vi.fn());
    renderContent();
    await clickCopyButton();

    await waitFor(() => {
      expect(message.error).toHaveBeenCalledWith(
        "Failed to copy code to clipboard"
      );
    });
    expect(message.success).not.toHaveBeenCalled();
  });

  it("shows success only after the clipboard write succeeds", async () => {
    let resolveWrite!: () => void;
    const pendingWrite = new Promise<void>((resolve) => {
      resolveWrite = resolve;
    });
    const writeText = vi.fn(() => pendingWrite);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    renderContent();
    await clickCopyButton();

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("example"));
    expect(message.success).not.toHaveBeenCalled();

    resolveWrite();
    await waitFor(() => {
      expect(message.success).toHaveBeenCalledWith("Copied to clipboard!");
    });
    expect(message.error).not.toHaveBeenCalled();
  });
});
