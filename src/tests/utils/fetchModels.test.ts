import { describe, it, expect, afterEach, vi } from 'vitest';
import { fetchModels, validateCustomEndpoint } from '../../utils/fetchModels';

function mockFetch(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({
    ok,
    status,
    statusText: ok ? 'OK' : 'Not Found',
    json: () => Promise.resolve(body),
  } as unknown as Response);
}

describe('validateCustomEndpoint', () => {
  it('accepts HTTPS endpoints and strips trailing slashes, query, and hash', () => {
    expect(validateCustomEndpoint('https://api.openai.com/v1///?foo=bar#baz')).toBe(
      'https://api.openai.com/v1'
    );
  });

  it('allows HTTP for loopback hosts (localhost, 127.0.0.1, ::1)', () => {
    expect(validateCustomEndpoint('http://localhost:11434/v1/')).toBe('http://localhost:11434/v1');
    expect(validateCustomEndpoint('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1:1234/v1');
    expect(validateCustomEndpoint('http://[::1]:11434/v1')).toBe('http://[::1]:11434/v1');
  });

  it('rejects HTTP for non-loopback hosts', () => {
    expect(() => validateCustomEndpoint('http://192.168.1.5:1234/v1')).toThrow(/HTTPS/i);
    expect(() => validateCustomEndpoint('http://example.com/v1')).toThrow(/HTTPS/i);
  });

  it('rejects embedded credentials and non-HTTP(S) protocols', () => {
    expect(() => validateCustomEndpoint('https://user:pass@api.openai.com/v1')).toThrow(
      /credentials/i
    );
    expect(() => validateCustomEndpoint('ftp://example.com/v1')).toThrow(/HTTPS/i);
    expect(() => validateCustomEndpoint('')).toThrow(/required/i);
  });
});

describe('fetchModels', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('fetches OpenAI-compatible models without an API key for local servers', async () => {
    global.fetch = mockFetch({ data: [{ id: 'llama3.2' }, { id: 'qwen2.5' }] });

    const models = await fetchModels({ customEndpoint: 'http://localhost:11434/v1/' });

    expect(models).toEqual(['llama3.2', 'qwen2.5']);
    const [url, init] = vi.mocked(global.fetch).mock.calls[0];
    expect(url).toBe('http://localhost:11434/v1/models');
    expect(init?.headers).toEqual({});
  });

  it('sends Authorization Bearer header when apiKey is provided', async () => {
    global.fetch = mockFetch({ data: [{ id: 'gpt-4o' }] });

    const models = await fetchModels({
      customEndpoint: 'https://api.openai.com/v1',
      apiKey: 'sk-test-123',
    });

    expect(models).toEqual(['gpt-4o']);
    const [, init] = vi.mocked(global.fetch).mock.calls[0];
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-123');
  });

  it('returns an empty list for invalid endpoints without calling fetch', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    global.fetch = mockFetch({ data: [] });

    const models = await fetchModels({ customEndpoint: 'http://192.168.1.5:1234/v1' });

    expect(models).toEqual([]);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns an empty list when the endpoint responds with an HTTP error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    global.fetch = mockFetch({}, false, 404);

    const models = await fetchModels({ customEndpoint: 'http://localhost:11434/v1' });

    expect(models).toEqual([]);
  });

  it('does not call fetch when the external AbortSignal is already aborted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;
    const controller = new AbortController();
    controller.abort();

    const models = await fetchModels({
      customEndpoint: 'http://localhost:11434/v1',
      signal: controller.signal,
    });

    expect(models).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
