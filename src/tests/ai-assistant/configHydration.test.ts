import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { loadConfigFromLocalStorage } from '../../ai-assistant/configHydration';
import useAppStore from '../../store/store';

describe('configHydration', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ aiConfig: null });
    vi.stubEnv('VITE_ENABLE_LLM_EXECUTOR', 'true');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('hydrates non-secret endpoint settings without requiring an API key (#1318)', async () => {
    localStorage.setItem('aiCustomEndpoint', 'http://localhost:11434/v1/');
    localStorage.setItem('aiModel', 'llama3.2');
    localStorage.setItem('aiResMaxTokens', '2048');

    await loadConfigFromLocalStorage();

    expect(useAppStore.getState().aiConfig).toEqual({
      provider: 'openai-compatible',
      customEndpoint: 'http://localhost:11434/v1',
      model: 'llama3.2',
      apiKey: '',
      maxTokens: 2048,
      includeTemplateMarkContent: false,
      includeConcertoModelContent: false,
      includeDataContent: false,
    });
  });

  it('does not hydrate when VITE_ENABLE_LLM_EXECUTOR is disabled', async () => {
    vi.stubEnv('VITE_ENABLE_LLM_EXECUTOR', 'false');
    localStorage.setItem('aiCustomEndpoint', 'http://localhost:11434/v1');
    localStorage.setItem('aiModel', 'llama3.2');

    await loadConfigFromLocalStorage();

    expect(useAppStore.getState().aiConfig).toBeNull();
  });

  it('ignores invalid endpoint URLs stored in localStorage', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem('aiCustomEndpoint', 'http://192.168.1.50:1234/v1');
    localStorage.setItem('aiModel', 'llama3.2');

    await loadConfigFromLocalStorage();

    expect(useAppStore.getState().aiConfig).toBeNull();
    warnSpy.mockRestore();
  });

  it('scrubs legacy aiApiKey and aiApiKeyEncrypted from localStorage on load', async () => {
    localStorage.setItem('aiApiKey', 'sk-legacy');
    localStorage.setItem('aiApiKeyEncrypted', '{"ciphertext":"abc"}');

    await loadConfigFromLocalStorage();

    expect(localStorage.getItem('aiApiKey')).toBeNull();
    expect(localStorage.getItem('aiApiKeyEncrypted')).toBeNull();
  });
});
