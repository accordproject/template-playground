import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fetchContent, {
  CONTENT_FETCH_TIMEOUT_MS,
} from "../../utils/fetchContent";

describe("fetchContent", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: vi.fn().mockResolvedValue("# Lesson"),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("fetches a validated Markdown filename and returns its content", async () => {
    await expect(fetchContent("intro.md")).resolves.toBe("# Lesson");
    const requestOptions = vi.mocked(global.fetch).mock.calls[0]?.[1];
    expect(requestOptions?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    "../secret.md",
    "nested/lesson.md",
    "nested\\lesson.md",
    "%2e%2e.md",
    "intro.md?x=1",
    "https://example.com/a.md",
  ])("rejects an unsafe content path before fetching: %s", async (fileName) => {
    await expect(fetchContent(fileName)).rejects.toThrow(
      "Invalid content path",
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("forwards an already-aborted caller signal without fetching", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("Cancelled", "AbortError"));

    await expect(
      fetchContent("intro.md", { signal: controller.signal }),
    ).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("forwards cancellation to the underlying fetch", async () => {
    const controller = new AbortController();
    let requestSignal: AbortSignal | undefined;
    global.fetch = vi.fn((_input, init) => {
      requestSignal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(init.signal?.reason),
          { once: true },
        );
      });
    }) as typeof fetch;

    const request = fetchContent("intro.md", { signal: controller.signal });
    controller.abort(new DOMException("Cancelled", "AbortError"));

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(requestSignal?.aborted).toBe(true);
  });

  it("aborts a request after the configured timeout", async () => {
    let requestSignal: AbortSignal | undefined;
    global.fetch = vi.fn((_input, init) => {
      requestSignal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(init.signal?.reason),
          { once: true },
        );
      });
    }) as typeof fetch;

    const request = fetchContent("intro.md");
    const rejection = expect(request).rejects.toMatchObject({
      name: "TimeoutError",
    });
    await vi.advanceTimersByTimeAsync(CONTENT_FETCH_TIMEOUT_MS);

    await rejection;
    expect(requestSignal?.aborted).toBe(true);
  });
});
