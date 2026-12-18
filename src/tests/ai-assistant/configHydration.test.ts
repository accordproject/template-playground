import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useAppStore from '../../store/store';
import { loadConfigFromLocalStorage } from '../../ai-assistant/chatRelay';
import { buildLLMExecutorConfig, LLMMode } from '../../ai-assistant/llmProviders';
import { loadAndDecryptApiKey } from '../../utils/secureKeyStorage';

// Keep the actual loader, Zustand store and executor mapping. Only hardware
// authentication is replaced; these tests never make provider API requests.
vi.mock('../../utils/secureKeyStorage', () => ({
  loadAndDecryptApiKey: vi.fn().mockResolvedValue(null),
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

  it.each([false, true])('restores Anthropic thinking=%s to the executor', async (thinking) => {
    persist('anthropic', { aiThinking: String(thinking) });
    const { config, executor } = await hydrate();
    expect(config.thinking).toBe(thinking);
    expect(executor).toMatchObject({ provider: 'anthropic', thinking });
  });

  it.each([
    ['openai', 'high'],
    ['groq', 'none'],
    ['anthropic', 'max'],
  ])('restores %s effort=%s to the executor', async (provider, effort) => {
    persist(provider, { aiEffort: effort });
    const { config, executor } = await hydrate();
    expect(config.effort).toBe(effort);
    expect(executor).toMatchObject({ provider, effort });
  });

  it.each([0, 0.2, 1])('restores Groq temperature=%s as a number', async (temperature) => {
    persist('groq', { aiTemperature: String(temperature) });
    const { config, executor } = await hydrate();
    expect(config.temperature).toBe(temperature);
    expect(executor).toMatchObject({ provider: 'groq', temperature });
  });

  it.each(['NaN', 'Infinity', 'not-a-number', ''])('ignores invalid temperature %j', async (value) => {
    persist('groq', { aiTemperature: value });
    const { config, executor } = await hydrate();
    expect(config.temperature).toBeUndefined();
    expect(executor).not.toHaveProperty('temperature');
  });

  it.each([[-1, 0], [2, 1]])('bounds temperature %s to %s, matching Settings', async (value, expected) => {
    persist('groq', { aiTemperature: String(value) });
    const { config, executor } = await hydrate();
    expect(config.temperature).toBe(expected);
    expect(executor).toMatchObject({ temperature: expected });
  });

  it('keeps defaults when no tuning was saved', async () => {
    persist('anthropic');
    const { config, executor } = await hydrate();
    expect(config.effort).toBeUndefined();
    expect(config.temperature).toBeUndefined();
    expect(config.thinking).toBeUndefined();
    expect(executor).toMatchObject({ thinking: true });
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
    persist('anthropic', { aiThinking: 'false', aiEffort: 'high' });
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue(null);
    await loadConfigFromLocalStorage();
    expect(useAppStore.getState().aiConfig).toBeNull();
  });

  it('restores Ollama configuration without a stored API key', async () => {
    persist('ollama');
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue(null);
    const { config, executor } = await hydrate();
    expect(config).toMatchObject({
      provider: 'ollama',
      model: 'fixture-model',
      apiKey: '',
    });
    expect(executor).toMatchObject({ provider: 'ollama', model: 'fixture-model' });
  });
});
