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
    vi.restoreAllMocks();
    vi.useRealTimers();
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

    const { container } = renderLearnContent();

    const copyButton = await screen.findByRole("button", { name: /copy code/i });
    expect(container.querySelector("pre span")).not.toBeNull();
    fireEvent.click(copyButton);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText).toHaveBeenCalledWith('const greeting = "hello";\n');
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining("[object Object]"));
    expect(successSpy).toHaveBeenCalledWith("Copied to clipboard!");
  });

  it("shows an error message when navigator.clipboard is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    });
    const errorSpy = vi.spyOn(message, "error").mockImplementation(() => vi.fn() as never);

    mockedFetchContent.mockResolvedValueOnce("```js\nconst x = 1;\n```\n");

    renderLearnContent();

    const copyButton = await screen.findByRole("button", { name: /copy code/i });
    fireEvent.click(copyButton);

    expect(errorSpy).toHaveBeenCalledWith("Clipboard is unavailable");
    expect(screen.queryByRole("button", { name: /^copied$/i })).not.toBeInTheDocument();
  });

  it("toggles Copied state for 2 seconds and restarts the timer on a second click", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.spyOn(message, "success").mockImplementation(() => vi.fn() as never);

    mockedFetchContent.mockResolvedValueOnce("```js\nconst x = 1;\n```\n");

    renderLearnContent();

    const copyButton = await screen.findByRole("button", { name: /copy code/i });
    vi.useFakeTimers();

    fireEvent.click(copyButton);
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByRole("button", { name: /^copied$/i })).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(1500);
    expect(screen.getByRole("button", { name: /^copied$/i })).toBeInTheDocument();

    fireEvent.click(copyButton);
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(1500);
    expect(screen.getByRole("button", { name: /^copied$/i })).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(500);
    expect(screen.getByRole("button", { name: /copy code/i })).toBeInTheDocument();
  });

  it("does not schedule a reset timer if unmounted before clipboard write resolves", async () => {
    let resolveWrite!: () => void;
    const writeText = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveWrite = resolve;
        })
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const successSpy = vi.spyOn(message, "success").mockImplementation(() => vi.fn() as never);

    mockedFetchContent.mockResolvedValueOnce("```js\nconst x = 1;\n```\n");

    const { unmount } = renderLearnContent();
    const copyButton = await screen.findByRole("button", { name: /copy code/i });

    vi.useFakeTimers();
    fireEvent.click(copyButton);
    unmount();

    resolveWrite();
    await vi.advanceTimersByTimeAsync(2000);

    expect(successSpy).not.toHaveBeenCalled();
  });

  it("tracks Copied state independently per code block and preserves it across parent re-renders", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.spyOn(message, "success").mockImplementation(() => vi.fn() as never);

    mockedFetchContent.mockResolvedValueOnce(
      "```js\nconst a = 1;\n```\n\n```js\nconst a = 1;\n```\n"
    );

    const { rerender } = render(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>
    );

    const copyButtons = await screen.findAllByRole("button", { name: /copy code/i });
    expect(copyButtons).toHaveLength(2);

    fireEvent.click(copyButtons[0]);
    await waitFor(() => {
      expect(copyButtons[0]).toHaveAccessibleName("Copied");
    });
    expect(copyButtons[1]).toHaveAccessibleName("Copy code");

    rerender(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>
    );
    expect(copyButtons[0]).toHaveAccessibleName("Copied");
    expect(copyButtons[1]).toHaveAccessibleName("Copy code");
  });

  it("resets Copied state when navigating to a different file", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.spyOn(message, "success").mockImplementation(() => vi.fn() as never);

    mockedFetchContent
      .mockResolvedValueOnce("```js\nconst a = 1;\n```\n")
      .mockResolvedValueOnce("```js\nconst b = 2;\n```\n");

    const { rerender } = render(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>
    );

    const firstButton = await screen.findByRole("button", { name: /copy code/i });
    fireEvent.click(firstButton);
    await waitFor(() => {
      expect(firstButton).toHaveAccessibleName("Copied");
    });

    rerender(
      <MemoryRouter>
        <LearnContent file="module1.md" />
      </MemoryRouter>
    );

    const secondButton = await screen.findByRole("button", { name: /copy code/i });
    expect(secondButton).toHaveAccessibleName("Copy code");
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

  it("ignores stale fetchContent rejections when file changes quickly", async () => {
    let rejectFirst!: (reason?: unknown) => void;
    let resolveSecond!: (value: string) => void;

    mockedFetchContent
      .mockImplementationOnce(
        () =>
          new Promise<string>((_resolve, reject) => {
            rejectFirst = reject;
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

    rejectFirst(new Error("Network error"));
    await waitFor(() => {
      expect(screen.queryByText(/Failed to load content/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText("Newer step content")).toBeInTheDocument();
  });
});

