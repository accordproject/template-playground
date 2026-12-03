import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchModels, validateCustomEndpoint } from '../../utils/fetchModels';
import { getLLMProvider, buildLLMExecutorConfig, LLMMode } from '../../ai-assistant/llmProviders';

describe('validateCustomEndpoint', () => {
  it('accepts valid HTTPS URLs and strips trailing slashes, queries, and fragments', () => {
    expect(validateCustomEndpoint('https://api.example.com/v1')).toBe('https://api.example.com/v1');
    expect(validateCustomEndpoint('  https://api.example.com/v1///  ')).toBe('https://api.example.com/v1');
    expect(validateCustomEndpoint('https://api.example.com/v1?foo=bar#hash')).toBe('https://api.example.com/v1');
  });

  it('allows HTTP strictly for local loopback hosts', () => {
    expect(validateCustomEndpoint('http://localhost:11434/v1/')).toBe('http://localhost:11434/v1');
    expect(validateCustomEndpoint('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1:1234/v1');
    expect(validateCustomEndpoint('http://[::1]:8080/v1')).toBe('http://[::1]:8080/v1');
  });

  it('rejects non-loopback HTTP URLs to prevent cleartext credential leakage', () => {
    expect(() => validateCustomEndpoint('http://api.example.com/v1')).toThrow(/HTTPS/i);
    expect(() => validateCustomEndpoint('http://192.168.1.10:8080/v1')).toThrow(/HTTPS/i);
    expect(() => validateCustomEndpoint('http://localhost.attacker.com/v1')).toThrow(/HTTPS/i);
  });

  it('rejects non-HTTP(S) protocols and embedded credentials', () => {
    expect(() => validateCustomEndpoint('javascript:alert(1)')).toThrow(/Unsupported protocol/i);
    expect(() => validateCustomEndpoint('file:///etc/passwd')).toThrow(/Unsupported protocol/i);
    expect(() => validateCustomEndpoint('ftp://files.example.com/v1')).toThrow(/Unsupported protocol/i);
    expect(() => validateCustomEndpoint('https://user:pass@api.example.com/v1')).toThrow(/credentials/i);
  });

  it('rejects empty or malformed URLs', () => {
    expect(() => validateCustomEndpoint('')).toThrow(/required/i);
    expect(() => validateCustomEndpoint('   ')).toThrow(/required/i);
    expect(() => validateCustomEndpoint('not-a-url')).toThrow(/Invalid/i);
  });
});

describe('fetchModels security and timeouts', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  it('does not send API keys or invoke fetch for insecure non-local HTTP custom endpoints', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const models = await fetchModels({
      provider: 'openai-compatible',
      apiKey: 'sk-secret-key',
      customEndpoint: 'http://insecure.example.com/v1',
    });

    expect(models).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('normalizes valid HTTPS and loopback HTTP endpoints before fetching /models', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [{ id: 'custom-model' }] }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const httpsModels = await fetchModels({
      provider: 'openai-compatible',
      apiKey: 'sk-secret-key',
      customEndpoint: 'https://api.example.com/v1///',
    });

    expect(httpsModels).toEqual(['custom-model']);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/v1/models',
      expect.objectContaining({
        headers: { Authorization: 'Bearer sk-secret-key' },
      })
    );

    const localModels = await fetchModels({
      provider: 'openai-compatible',
      apiKey: 'local-key',
      customEndpoint: 'http://localhost:1234/v1/',
    });

    expect(localModels).toEqual(['custom-model']);
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://localhost:1234/v1/models',
      expect.any(Object)
    );
  });

  it('aborts hanging requests when timeoutMs elapses', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const promise = fetchModels({
      provider: 'openai',
      apiKey: 'sk-test',
      timeoutMs: 1000,
    });

    await vi.advanceTimersByTimeAsync(1000);
    const models = await promise;
    expect(models).toEqual([]);
  });

  it('returns [] immediately without calling fetch if external signal is already aborted', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const controller = new AbortController();
    controller.abort();

    const models = await fetchModels({
      provider: 'openai',
      apiKey: 'sk-test',
      signal: controller.signal,
    });

    expect(models).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('llmProviders customEndpoint validation', () => {
  it('rejects insecure non-local HTTP custom endpoints in getLLMProvider and buildLLMExecutorConfig', () => {
    const baseConfig = {
      provider: 'openai-compatible',
      model: 'gpt-4o-mini',
      apiKey: 'sk-secret',
      customEndpoint: 'http://evil.example.com/v1',
      includeTemplateMarkContent: false,
      includeConcertoModelContent: false,
      includeDataContent: false,
      showFullPrompt: false,
      enableCodeSelectionMenu: true,
      enableInlineSuggestions: true,
    };

    expect(() => getLLMProvider(baseConfig)).toThrow(/HTTPS/i);
    expect(() => buildLLMExecutorConfig(baseConfig, LLMMode.Fallback)).toThrow(/HTTPS/i);
  });

  it('normalizes valid custom endpoints in buildLLMExecutorConfig', () => {
    const executorConfig = buildLLMExecutorConfig(
      {
        provider: 'openai-compatible',
        model: 'llama3',
        apiKey: 'sk-local',
        customEndpoint: 'http://127.0.0.1:11434/v1///',
        includeTemplateMarkContent: false,
        includeConcertoModelContent: false,
        includeDataContent: false,
        showFullPrompt: false,
        enableCodeSelectionMenu: true,
        enableInlineSuggestions: true,
      },
      LLMMode.Force
    );

    expect((executorConfig.provider as { customEndpoint?: string }).customEndpoint).toBe(
      'http://127.0.0.1:11434/v1'
    );
  });
});
