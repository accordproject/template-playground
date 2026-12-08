import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { message } from "antd";
import LearnContent from "../../components/Content";
import fetchContent from "../../utils/fetchContent";

vi.mock("../../utils/fetchContent", () => ({
  default: vi.fn(),
}));

const mockedFetchContent = vi.mocked(fetchContent);

const renderLearnContent = (file = "intro.md") =>
  render(
    <MemoryRouter>
      <LearnContent file={file} />
    </MemoryRouter>
  );

describe("LearnContent", () => {
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: originalClipboard,
    });
  });

  it("copies plain code text from syntax-highlighted code blocks instead of [object Object]", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const successSpy = vi.spyOn(message, "success").mockImplementation(() => vi.fn() as never);

    mockedFetchContent.mockResolvedValueOnce(
      'Here is code:\n\n```js\nconst greeting = "hello";\n```\n'
    );

    renderLearnContent();

    const copyButton = await screen.findByRole("button", { name: /copy code/i });
    fireEvent.click(copyButton);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('const greeting = "hello";'));
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining("[object Object]"));
    expect(successSpy).toHaveBeenCalledWith("Copied to clipboard!");
  });

  it("shows an error message and does not mark copied when clipboard write fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("Permission denied"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const errorSpy = vi.spyOn(message, "error").mockImplementation(() => vi.fn() as never);

    mockedFetchContent.mockResolvedValueOnce("```js\nconst x = 1;\n```\n");

    renderLearnContent();

    const copyButton = await screen.findByRole("button", { name: /copy code/i });
    fireEvent.click(copyButton);

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Failed to copy to clipboard");
    });
    expect(screen.queryByRole("button", { name: /^copied$/i })).not.toBeInTheDocument();
  });

  it("ignores stale fetchContent results when file changes quickly", async () => {
    let resolveFirst!: (value: string) => void;
    let resolveSecond!: (value: string) => void;

    mockedFetchContent
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveSecond = resolve;
          })
      );

    const { rerender } = render(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>
    );

    rerender(
      <MemoryRouter>
        <LearnContent file="module1.md" />
      </MemoryRouter>
    );

    resolveSecond("Newer step content");
    expect(await screen.findByText("Newer step content")).toBeInTheDocument();

    resolveFirst("Stale step content");
    await waitFor(() => {
      expect(screen.queryByText("Stale step content")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Newer step content")).toBeInTheDocument();
  });
});

