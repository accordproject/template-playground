import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useAppStore from '../../store/store';
import { loadConfigFromLocalStorage } from '../../ai-assistant/configHydration';
import { buildLLMExecutorConfig, LLMMode } from '../../ai-assistant/llmProviders';
import { clearStoredKey, loadAndDecryptApiKey } from '../../utils/secureKeyStorage';

// Keep the actual loader, Zustand store and executor mapping. Only hardware
// authentication is replaced; these tests never make provider API requests.
vi.mock('../../utils/secureKeyStorage', () => ({
  loadAndDecryptApiKey: vi.fn().mockResolvedValue(null),
  clearStoredKey: vi.fn(),
}));

const initialState = useAppStore.getState();

const persist = (provider: string, settings: Record<string, string> = {}) => {
  localStorage.setItem('aiProvider', provider);
  localStorage.setItem('aiModel', 'fixture-model');
  for (const [key, value] of Object.entries(settings)) localStorage.setItem(key, value);
};

const hydrate = async () => {
  await loadConfigFromLocalStorage();
  const config = useAppStore.getState().aiConfig;
  expect(config).not.toBeNull();
  return {
    config: config!,
    executor: buildLLMExecutorConfig(config, LLMMode.Force).provider,
  };
};

describe('persisted LLM execution configuration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue({
      apiKey: 'fixture-key', protectionLevel: 'webauthn',
    });
    useAppStore.setState({ aiConfig: null, keyProtectionLevel: null });
  });

  afterEach(() => {
    useAppStore.setState(initialState, true);
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('restores OpenAI effort=high to the executor', async () => {
    persist('openai', { aiEffort: 'high' });
    const { config, executor } = await hydrate();
    expect(config.effort).toBe('high');
    expect(executor).toMatchObject({ provider: 'openai', effort: 'high' });
  });

  it('keeps defaults when no tuning was saved', async () => {
    persist('openai');
    const { config, executor } = await hydrate();
    expect(config.effort).toBeUndefined();
    expect(config.temperature).toBeUndefined();
    expect(config.thinking).toBeUndefined();
    expect(executor).toMatchObject({ provider: 'openai' });
  });

  it('drops tuning that the saved provider does not support', async () => {
    // "max" is an Anthropic level, not an OpenAI one. The other settings
    // likewise must not leak into OpenAI after a provider change.
    persist('openai', { aiEffort: 'max', aiTemperature: '0.2', aiThinking: 'false' });
    const { config, executor } = await hydrate();
    for (const key of ['effort', 'temperature', 'thinking']) {
      expect(config).not.toHaveProperty(key);
      expect(executor).not.toHaveProperty(key);
    }
  });

  it.each(['anthropic', 'google', 'groq', 'mistral', 'openrouter'])(
    'treats removed provider %s in localStorage as not configured and clears its stored key',
    async (removedProvider) => {
      persist(removedProvider);
      await loadConfigFromLocalStorage();
      expect(useAppStore.getState().aiConfig).toBeNull();
      expect(clearStoredKey).toHaveBeenCalledTimes(1);
    }
  );

  it('preserves the existing endpoint, token limit and context preferences', async () => {
    persist('openai-compatible', {
      aiCustomEndpoint: 'https://example.test/v1', aiResMaxTokens: '512',
      aiIncludeTemplateMark: 'true', aiIncludeConcertoModel: 'true', aiIncludeData: 'true',
    });
    const { config, executor } = await hydrate();
    expect(config).toMatchObject({
      provider: 'openai-compatible', model: 'fixture-model', apiKey: 'fixture-key',
      customEndpoint: 'https://example.test/v1', maxTokens: 512,
      includeTemplateMarkContent: true, includeConcertoModelContent: true, includeDataContent: true,
    });
    expect(executor).toMatchObject({ customEndpoint: 'https://example.test/v1', maxTokens: 512 });
    expect(useAppStore.getState().keyProtectionLevel).toBe('webauthn');
  });

  it('does not activate configuration when credentials could not be unlocked', async () => {
    persist('openai', { aiEffort: 'high' });
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue(null);
    await loadConfigFromLocalStorage();
    expect(useAppStore.getState().aiConfig).toBeNull();
  });
});
