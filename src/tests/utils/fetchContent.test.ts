import { describe, it, expect, afterEach, vi } from "vitest";
import fetchContent from "../../utils/fetchContent";

describe("fetchContent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fetches content from the expected repository URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("# Intro\nHello world"),
    });
    vi.stubGlobal("fetch", fetchMock);

    const content = await fetchContent("intro.md");

    expect(content).toBe("# Intro\nHello world");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://raw.githubusercontent.com/accordproject/template-playground/main/src/content/intro.md",
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    "",
    "   ",
    "../secret.md",
    "sub/../../secret.md",
    "./intro.md",
    "/etc/passwd",
    "sub\\file.md",
    "intro.md?token=1",
    "intro.md#hash",
    "sub//intro.md",
  ])("rejects invalid content path %j without calling fetch", async (badPath) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchContent(badPath)).rejects.toThrow(/Invalid content path/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws Content not found when the server responds with an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    await expect(fetchContent("missing.md")).rejects.toThrow("Content not found: missing.md");
  });

  it("rejects when the request times out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((_url: string, { signal }: { signal?: AbortSignal } = {}) => {
        return new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted", "AbortError"));
          });
        });
      }),
    );

    await expect(fetchContent("slow.md", { timeoutMs: 30 })).rejects.toThrow(/timed out after/i);
  });

  it("rejects with AbortError when cancelled via an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchContent("intro.md", { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts an in-flight fetch when the caller signal aborts", async () => {
    const callerController = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((_url: string, { signal }: { signal?: AbortSignal } = {}) => {
        return new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }),
    );

    const promise = fetchContent("intro.md", { signal: callerController.signal, timeoutMs: 5000 });
    callerController.abort();

    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  });
});
