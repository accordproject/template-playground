import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import LearnContent from "../../components/Content";
import fetchContent from "../../utils/fetchContent";

vi.mock("../../utils/fetchContent", () => ({ default: vi.fn() }));

const flushPromises = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const lesson = (file: string) => (
  <MemoryRouter>
    <LearnContent file={file} />
  </MemoryRouter>
);

const signalOfCall = (index: number) =>
  vi.mocked(fetchContent).mock.calls[index]?.[1]?.signal;

describe("LearnContent request cancellation", () => {
  beforeEach(() => {
    vi.mocked(fetchContent).mockReset();
    // Like the real fetchContent: pending until the caller aborts, then rejects.
    vi.mocked(fetchContent).mockImplementation(
      (_file, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Cancelled", "AbortError"));
          });
        }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("aborts the request on unmount without reporting an error", async () => {
    const { unmount } = render(lesson("intro.md"));
    expect(signalOfCall(0)?.aborted).toBe(false);

    unmount();
    await flushPromises();

    expect(signalOfCall(0)?.aborted).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("aborts the previous request when the file changes and shows only the new lesson", async () => {
    const { rerender } = render(lesson("intro.md"));
    vi.mocked(fetchContent).mockResolvedValueOnce("Second lesson");

    rerender(lesson("module1.md"));

    expect(await screen.findByText("Second lesson")).toBeInTheDocument();
    expect(signalOfCall(0)?.aborted).toBe(true);
    expect(signalOfCall(1)?.aborted).toBe(false);
    expect(screen.queryByText(/Failed to load content/)).not.toBeInTheDocument();
  });

  it("still reports a request that fails on its own", async () => {
    vi.mocked(fetchContent).mockRejectedValueOnce(new Error("offline"));
    render(lesson("intro.md"));

    expect(await screen.findByText(/Failed to load content/)).toBeInTheDocument();
  });
});
