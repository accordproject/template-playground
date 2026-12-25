export const CONTENT_FETCH_TIMEOUT_MS = 15_000;

const normalizeContentPath = (fileName: string): string => {
  // Lesson content is intentionally limited to Markdown files directly in
  // src/content. Reject separators, dot segments, URL fragments and schemes.
  if (!/^[A-Za-z0-9_-]+\.md$/.test(fileName)) {
    throw new Error(`Invalid content path: ${fileName}`);
  }
  return fileName;
};

const fetchContent = async (
  fileName: string,
  options: { signal?: AbortSignal } = {},
): Promise<string> => {
  const normalizedPath = normalizeContentPath(fileName);
  const controller = new AbortController();
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    throw (
      externalSignal.reason ??
      new DOMException("The operation was aborted", "AbortError")
    );
  }

  const abortFromExternalSignal = () => {
    controller.abort(
      externalSignal?.reason ??
        new DOMException("The operation was aborted", "AbortError"),
    );
  };
  externalSignal?.addEventListener("abort", abortFromExternalSignal, {
    once: true,
  });

  const timeoutId = setTimeout(() => {
    controller.abort(
      new DOMException("Content request timed out", "TimeoutError"),
    );
  }, CONTENT_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(
      `https://raw.githubusercontent.com/accordproject/template-playground/main/src/content/${normalizedPath}`,
      { signal: controller.signal },
    );
    if (!response.ok) {
      throw new Error(`Content not found: ${normalizedPath}`);
    }
    return await response.text();
  } catch (error) {
    if (controller.signal.aborted) {
      throw controller.signal.reason ?? error;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", abortFromExternalSignal);
  }
};

export default fetchContent;
