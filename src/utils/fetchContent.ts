export const CONTENT_FETCH_TIMEOUT_MS = 15_000;

export interface FetchContentOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

const CONTENT_BASE_URL =
  "https://raw.githubusercontent.com/accordproject/template-playground/main/src/content";

/**
 * Validates and encodes a relative lesson path under `src/content/`.
 * Rejects empty paths, absolute paths, backslashes, query/fragment characters,
 * null bytes, and `.` / `..` traversal segments.
 */
const normalizeContentPath = (fileName: string): string => {
  const trimmed = fileName.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0") ||
    trimmed.includes("?") ||
    trimmed.includes("#")
  ) {
    throw new Error(`Invalid content path: ${fileName}`);
  }

  const segments = trimmed.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    throw new Error(`Invalid content path: ${fileName}`);
  }

  return segments.map(encodeURIComponent).join("/");
};

/**
 * Fetches lesson Markdown from the repository's `src/content/` directory with
 * path validation, a bounded request timeout, and optional AbortSignal forwarding.
 */
const fetchContent = async (
  fileName: string,
  options: FetchContentOptions = {},
): Promise<string> => {
  const safePath = normalizeContentPath(fileName);
  const timeoutMs = options.timeoutMs ?? CONTENT_FETCH_TIMEOUT_MS;

  if (options.signal?.aborted) {
    throw new DOMException("Content fetch was aborted.", "AbortError");
  }

  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let unhookSignal: (() => void) | undefined;
  if (options.signal) {
    const onAbort = () => controller.abort();
    options.signal.addEventListener("abort", onAbort, { once: true });
    unhookSignal = () => options.signal?.removeEventListener("abort", onAbort);
  }

  try {
    const response = await fetch(`${CONTENT_BASE_URL}/${safePath}`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Content not found: ${fileName}`);
    }
    return await response.text();
  } catch (error: unknown) {
    if (timedOut) {
      throw new Error(
        `Content request timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
      );
    }
    if (options.signal?.aborted) {
      throw new DOMException("Content fetch was aborted.", "AbortError");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    unhookSignal?.();
  }
};

export default fetchContent;
