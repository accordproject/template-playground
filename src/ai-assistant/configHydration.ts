import { AIConfig } from '../types/components/AIAssistant.types';
import useAppStore from '../store/store';
import { clearStoredKey, loadAndDecryptApiKey } from '../utils/secureKeyStorage';
import { getProviderCapabilities } from '@accordproject/template-engine/lib/llm';
import { sdkLoaders } from './sdkLoaders';

/**
 * Hydrates persisted LLM execution settings from localStorage into the store.
 * Kept until Option E PR 2 replaces the legacy settings persistence model.
 */
export const loadConfigFromLocalStorage = async () => {
  const storeState = useAppStore?.getState?.();
  if (!storeState) return;
  const { setAIConfig, setKeyProtectionLevel } = storeState;

  const savedProvider = localStorage.getItem('aiProvider');
  if (!savedProvider) {
    return;
  }
  if (!Object.prototype.hasOwnProperty.call(sdkLoaders, savedProvider)) {
    clearStoredKey();
    return;
  }
  const savedModel = localStorage.getItem('aiModel');
  const savedCustomEndpoint = localStorage.getItem('aiCustomEndpoint');
  const savedMaxTokens = localStorage.getItem('aiResMaxTokens');
  const savedEffort = localStorage.getItem('aiEffort');
  const savedTemperature = localStorage.getItem('aiTemperature');
  const savedThinking = localStorage.getItem('aiThinking');

  const savedIncludeTemplateMark = localStorage.getItem('aiIncludeTemplateMark') === 'true';
  const savedIncludeConcertoModel = localStorage.getItem('aiIncludeConcertoModel') === 'true';
  const savedIncludeData = localStorage.getItem('aiIncludeData') === 'true';

  const savedShowFullPrompt = localStorage.getItem('aiShowFullPrompt') === 'true';

  // Load API key via secure decryption (WebAuthn) or legacy fallback
  let savedApiKey: string | null = null;
  try {
    const result = await loadAndDecryptApiKey();
    if (result) {
      savedApiKey = result.apiKey;
      setKeyProtectionLevel(result.protectionLevel);
    }
  } catch {
    // WebAuthn decryption failed or was cancelled — key stays null
    console.warn('Could not load encrypted API key. User will need to re-enter it.');
  }

  if (savedProvider && savedModel && savedApiKey) {
    const config: AIConfig = {
      provider: savedProvider,
      model: savedModel,
      apiKey: savedApiKey,
      includeTemplateMarkContent: savedIncludeTemplateMark,
      includeConcertoModelContent: savedIncludeConcertoModel,
      includeDataContent: savedIncludeData,
      showFullPrompt: savedShowFullPrompt,
    };

    if (savedCustomEndpoint && savedProvider === 'openai-compatible') {
      config.customEndpoint = savedCustomEndpoint;
    }

    if (savedMaxTokens) {
      config.maxTokens = parseInt(savedMaxTokens);
    }

    // Restore the execution tuning saved by Settings, including explicit
    // false/zero values. Stale settings must not leak across provider changes.
    const capabilities = getProviderCapabilities(savedProvider);
    if (savedEffort && capabilities.effort?.some((level) => level === savedEffort)) {
      config.effort = savedEffort;
    }
    if (capabilities.temperature && savedTemperature?.trim()) {
      const temperature = Number(savedTemperature);
      if (Number.isFinite(temperature)) {
        config.temperature = Math.min(1, Math.max(0, temperature));
      }
    }
    if (capabilities.thinking && (savedThinking === 'true' || savedThinking === 'false')) {
      config.thinking = savedThinking === 'true';
    }

    setAIConfig(config);
  }
};
