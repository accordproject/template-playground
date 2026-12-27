import useAppStore from '../store/store';
import { isLLMExecutorEnabled } from '../utils/llmExecutorFlag';
import { validateCustomEndpoint } from '../utils/fetchModels';

/**
 * Hydrates non-secret LLM endpoint settings (base URL, model, max tokens) from
 * localStorage into the Zustand store on startup.
 *
 * API keys are intentionally NEVER persisted to localStorage (RFC #1108) and
 * remain strictly in memory. Endpoints without an API key (such as local
 * Ollama / LM Studio) hydrate cleanly without requiring a key (#1318).
 */
export const loadConfigFromLocalStorage = (): Promise<void> => {
  try {
    // Scrub legacy persisted keys from pre-Option-E builds even when disabled.
    localStorage.removeItem('aiApiKey');
    localStorage.removeItem('aiApiKeyEncrypted');
  } catch {
    // Ignore storage access errors (e.g. private browsing / blocked storage).
  }

  if (!isLLMExecutorEnabled()) {
    return Promise.resolve();
  }

  try {
    const storeState = useAppStore.getState();
    const { setAIConfig } = storeState;

    const savedCustomEndpoint = localStorage.getItem('aiCustomEndpoint');
    const savedModel = localStorage.getItem('aiModel');
    const savedMaxTokens = localStorage.getItem('aiResMaxTokens');

    if (!savedCustomEndpoint || !savedModel) {
      return Promise.resolve();
    }

    let validatedEndpoint: string;
    try {
      validatedEndpoint = validateCustomEndpoint(savedCustomEndpoint);
    } catch (err) {
      console.warn('Ignoring invalid saved AI endpoint in localStorage:', err);
      return Promise.resolve();
    }

    const parsedMaxTokens = savedMaxTokens ? parseInt(savedMaxTokens, 10) : NaN;
    const maxTokens = !isNaN(parsedMaxTokens) && parsedMaxTokens > 0 ? parsedMaxTokens : undefined;

    setAIConfig({
      provider: 'openai-compatible',
      customEndpoint: validatedEndpoint,
      model: savedModel.trim(),
      apiKey: '',
      maxTokens,
      includeTemplateMarkContent: false,
      includeConcertoModelContent: false,
      includeDataContent: false,
    });
  } catch (err) {
    console.warn('Failed to hydrate AI config from localStorage:', err);
  }
  return Promise.resolve();
};
