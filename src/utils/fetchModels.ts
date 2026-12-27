/**
 * Utility for validating an OpenAI-compatible endpoint URL and fetching its
 * available model IDs with a bounded request timeout.
 */

export const DEFAULT_LLM_ENDPOINT = 'http://localhost:11434/v1';
export const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export interface FetchModelsOptions {
  provider?: string;
  apiKey?: string;
  customEndpoint?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface ModelListResponse {
  data?: { id?: string }[];
}

/**
 * Validates and normalizes an OpenAI-compatible base URL.
 * Requires HTTPS for remote hosts and allows HTTP only for loopback addresses
 * (localhost, 127.0.0.1, ::1). Rejects embedded credentials and non-HTTP(S) schemes.
 */
export function validateCustomEndpoint(rawEndpoint: string): string {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) {
    throw new Error('Base URL is required.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Base URL must be a valid URL (e.g. https://api.openai.com/v1 or http://localhost:11434/v1).');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Base URL must not contain embedded credentials.');
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  if (protocol === 'http:') {
    if (!LOOPBACK_HOSTS.has(hostname)) {
      throw new Error('Remote base URLs must use HTTPS. HTTP is only allowed for localhost / 127.0.0.1 / ::1.');
    }
  } else if (protocol !== 'https:') {
    throw new Error('Base URL must use HTTPS (or HTTP for localhost).');
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`;
}

/**
 * Wraps `fetch` with a request timeout, forwarding any caller-supplied AbortSignal.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  externalSignal?: AbortSignal,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException(`Request timed out after ${timeoutMs} ms`, 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
      return fetch(url, { ...init, signal: controller.signal });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Fetches available model IDs from an OpenAI-compatible `/models` endpoint.
 * Returns an empty array if the endpoint is missing/invalid or the request fails.
 */
export async function fetchModels({
  apiKey,
  customEndpoint,
  signal,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
}: FetchModelsOptions): Promise<string[]> {
  if (!customEndpoint?.trim()) {
    return [];
  }

  try {
    const endpoint = validateCustomEndpoint(customEndpoint);
    const headers: Record<string, string> = {};
    if (apiKey?.trim()) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }

    const res = await fetchWithTimeout(
      `${endpoint}/models`,
      { headers },
      signal,
      timeoutMs
    );

    if (!res.ok) {
      console.error(`Fetch error (${res.status}): ${res.statusText}`);
      return [];
    }

    const data = (await res.json()) as ModelListResponse;
    return data.data?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
  } catch (err) {
    console.error('Failed to fetch AI models:', err);
    return [];
  }
}
