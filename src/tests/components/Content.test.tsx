import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@testing-library/jest-dom";
import LearnContent from "../../components/Content";
import * as fetchContentModule from "../../utils/fetchContent";

describe("LearnContent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders fetched markdown content", async () => {
    vi.spyOn(fetchContentModule, "default").mockResolvedValue("# Lesson One\nWelcome");

    render(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Lesson One")).toBeInTheDocument();
    expect(screen.getByText("Welcome")).toBeInTheDocument();
  });

  it("aborts in-flight fetchContent request on unmount", () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(fetchContentModule, "default").mockImplementation((_file, options) => {
      capturedSignal = options?.signal;
      return new Promise(() => undefined);
    });

    const { unmount } = render(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>,
    );

    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });

  it("aborts the previous fetch when file changes and displays the new lesson", async () => {
    const signals: AbortSignal[] = [];
    vi.spyOn(fetchContentModule, "default").mockImplementation((file, options) => {
      if (options?.signal) signals.push(options.signal);
      if (file === "intro.md") {
        return new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return Promise.resolve("# Module One\nLoaded");
    });

    const { rerender } = render(
      <MemoryRouter>
        <LearnContent file="intro.md" />
      </MemoryRouter>,
    );

    rerender(
      <MemoryRouter>
        <LearnContent file="module1.md" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Module One")).toBeInTheDocument();
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(screen.queryByText("Failed to load content")).not.toBeInTheDocument();
  });
});
