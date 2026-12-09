/**
 * Utility for fetching available AI models from each supported provider.
 */

/** Default timeout for AI model discovery requests (15 seconds). */
export const FETCH_MODELS_TIMEOUT_MS = 15_000;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Validates and normalizes a user-supplied OpenAI-compatible base URL.
 *
 * - Requires `https:` for all remote hosts so `Authorization: Bearer` tokens
 *   are never transmitted in cleartext.
 * - Allows `http:` strictly for local loopback hosts (`localhost`, `127.0.0.1`,
 *   `[::1]`) to support local inference servers (e.g. Ollama, LM Studio, vLLM).
 * - Rejects embedded credentials (`user:pass@`) and non-HTTP(S) schemes.
 * - Strips query strings, fragments, and trailing slashes.
 */
export function validateCustomEndpoint(rawEndpoint: string): string {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) {
    throw new Error('Custom API endpoint is required.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid custom API endpoint URL.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Custom API endpoint must not include embedded credentials.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (parsed.protocol === 'https:') {
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  }

  if (parsed.protocol === 'http:') {
    if (LOOPBACK_HOSTS.has(hostname)) {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
    throw new Error('Custom API endpoint must use HTTPS for non-local hosts.');
  }

  throw new Error(`Unsupported protocol "${parsed.protocol}" for custom API endpoint. Use HTTPS.`);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let unhookSignal: (() => void) | undefined;
  if (externalSignal) {
    const onAbort = () => controller.abort();
    externalSignal.addEventListener('abort', onAbort, { once: true });
    unhookSignal = () => externalSignal.removeEventListener('abort', onAbort);
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    unhookSignal?.();
  }
}

export interface FetchModelsOptions {
  provider: string;
  apiKey?: string;
  customEndpoint?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface ModelListResponse {
  data?: { id: string }[];
  models?: { id?: string; name?: string; model?: string }[];
}

/**
 * Fetches the list of available model IDs for the given provider.
 * Returns an empty array if the provider is unsupported, the required
 * credentials are missing, or the network request fails.
 */
export async function fetchModels({
  provider,
  apiKey,
  customEndpoint,
  signal,
  timeoutMs = FETCH_MODELS_TIMEOUT_MS,
}: FetchModelsOptions): Promise<string[]> {
  try {
    switch (provider) {
      case 'openai':
      case 'openai-compatible': {
        if (!apiKey) return [];
        const endpoint =
          provider === 'openai-compatible'
            ? (customEndpoint ? validateCustomEndpoint(customEndpoint) : '')
            : 'https://api.openai.com/v1';
        if (!endpoint) return [];
        const res = await fetchWithTimeout(
          `${endpoint}/models`,
          { headers: { Authorization: `Bearer ${apiKey}` } },
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Fetch error (${res.status}): ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return data.data?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
      }

      case 'anthropic': {
        if (!apiKey) return [];
        const res = await fetchWithTimeout(
          'https://api.anthropic.com/v1/models',
          {
            headers: {
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true',
            },
          },
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Fetch error (${res.status}): ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return data.data?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
      }

      case 'google': {
        if (!apiKey) return [];
        const res = await fetchWithTimeout(
          'https://generativelanguage.googleapis.com/v1beta2/models',
          { headers: { 'x-goog-api-key': apiKey } },
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Fetch error (${res.status}): ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return data.models?.map((m) => m.name).filter((name): name is string => Boolean(name)) ?? [];
      }

      case 'groq': {
        // Groq's API is OpenAI-compatible — same request shape and response
        // envelope (`{ data: [{ id }] }`) as OpenAI/OpenRouter below, just
        // against Groq's own base URL.
        if (!apiKey) return [];
        const res = await fetchWithTimeout(
          'https://api.groq.com/openai/v1/models',
          { headers: { Authorization: `Bearer ${apiKey}` } },
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Fetch error (${res.status}): ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return data.data?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
      }

      case 'mistral': {
        if (!apiKey) return [];
        const res = await fetchWithTimeout(
          'https://api.mistral.ai/v1/models',
          { headers: { Authorization: `Bearer ${apiKey}` } },
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Fetch error (${res.status}): ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return data.data?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
      }

      case 'ollama': {
        const res = await fetchWithTimeout(
          'http://localhost:11434/api/tags',
          {},
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Ollama fetch failed: ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return (
          data.models
            ?.map((m) => m.name ?? m.model)
            .filter((name): name is string => Boolean(name)) ?? []
        );
      }

      case 'openrouter': {
        if (!apiKey) return [];
        const res = await fetchWithTimeout(
          'https://openrouter.ai/api/v1/models',
          { headers: { Authorization: `Bearer ${apiKey}` } },
          timeoutMs,
          signal
        );
        if (!res.ok) {
          console.error(`Fetch error (${res.status}): ${res.statusText}`);
          return [];
        }
        const data = (await res.json()) as ModelListResponse;
        return data.data?.map((m) => m.id).filter((id): id is string => Boolean(id)) ?? [];
      }

      default:
        return [];
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name !== 'AbortError') {
      console.error('Failed to fetch models:', err);
    }
    return [];
  }
}