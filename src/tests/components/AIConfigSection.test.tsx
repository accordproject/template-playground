import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { act as reactAct } from 'react-dom/test-utils';
import AIConfigSection from '../../components/AIConfigSection';

// ─── Mocks ───────────────────────────────────────────────────────────────────

const mockSetKeyProtectionLevel = vi.fn();
const mockSetAIConfig = vi.fn();

vi.mock('../../store/store', () => {
  const store = vi.fn((selector: (state: object) => unknown) =>
    selector({
      backgroundColor: '#ffffff',
      keyProtectionLevel: null,
      setKeyProtectionLevel: mockSetKeyProtectionLevel,
    })
  );
  // expose getState for handleSave / handleReset
  (store as unknown as { getState: () => object }).getState = () => ({
    aiConfig: null,
    setAIConfig: mockSetAIConfig,
  });
  return { default: store };
});

vi.mock('../../utils/secureKeyStorage', () => ({
  isWebAuthnPRFSupported: vi.fn().mockResolvedValue(false),
  encryptAndStoreApiKey: vi.fn().mockResolvedValue(true),
  loadAndDecryptApiKey: vi.fn().mockResolvedValue(null),
  clearStoredKey: vi.fn(),
}));

// Bypass the 1-second debounce so model-fetch effects fire synchronously in tests
vi.mock('use-debounce', () => ({
  useDebounce: (value: unknown) => [value],
}));

// Mock antd Select to use a native <select> for simpler test interactions
vi.mock('antd', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;

  interface NativeSelectProps {
    value?: string;
    onChange?: (value: string) => void;
    placeholder?: string;
    options?: Array<{ value: string; label: string }>;
    id?: string;
    style?: React.CSSProperties;
    notFoundContent?: React.ReactNode;
  }

  const NativeSelect = ({
    value,
    onChange,
    placeholder,
    options,
    id,
    style,
    notFoundContent: _notFoundContent,
  }: NativeSelectProps) => (
    <select
      id={id}
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
      style={style}
    >
      <option value="">{placeholder}</option>
      {options?.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );

  return { ...actual, Select: NativeSelect };
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

import {
  isWebAuthnPRFSupported,
  encryptAndStoreApiKey,
  loadAndDecryptApiKey,
  clearStoredKey,
} from '../../utils/secureKeyStorage';

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
  };
})();

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

/** Build a minimal fetch mock that returns a list of models.
 *  - `format: 'openai'` (default) wraps models as `{ data: [{ id }] }`
 *  - `format: 'ollama'` wraps models as `{ models: [{ name }] }`
 */
function makeFetchMock(models: string[], format: 'openai' | 'ollama' = 'openai') {
  const body =
    format === 'ollama'
      ? { models: models.map((name) => ({ name })) }
      : { data: models.map((id) => ({ id })) };
  return vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(body),
  } as unknown as Response);
}

/*
 * Query helpers. getByRole is slow in jsdom (it computes accessibility for every
 * element), and antd renders a large DOM. These helpers use cheaper lookups so the
 * longer save-flow tests stay well inside the timeout.
 */
const WAIT = { timeout: 8000 };

/** Provider <select> (the first native select) */
const providerSelect = () => document.querySelectorAll('select')[0] as HTMLSelectElement;

/** Model <select> (the second native select) */
const modelSelect = () => document.querySelectorAll('select')[1] as HTMLSelectElement;

/** Save button, found without the expensive accessibility checks */
const saveButton = () =>
  screen.getByRole('button', { name: /Save Configuration/i, hidden: true });

/** Resolves once a model <option> with the given label has been rendered */
const waitForModelOption = (label: string) =>
  waitFor(() => {
    expect(screen.getByText(label, { selector: 'option' })).toBeInTheDocument();
  }, WAIT);

/** Picks a model in the model select and clicks Save. */
async function selectModelAndSave(model: string) {
  await act(async () => {
    fireEvent.change(modelSelect(), { target: { value: model } });
  });
  await act(async () => {
    fireEvent.click(saveButton());
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('AIConfigSection', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    // Rendering antd under jsdom is slow, and the suite runs many files in parallel.
    vi.setConfig({ testTimeout: 20000 });
    localStorageMock.clear();
    vi.clearAllMocks();
    // Re-apply default mock implementations after clearAllMocks
    vi.mocked(isWebAuthnPRFSupported).mockResolvedValue(false);
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue(null);
    vi.mocked(encryptAndStoreApiKey).mockResolvedValue(true);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  // Discovery failures must not be mistaken for successful model validation.
  async function renderSavedConfig() {
    localStorageMock.setItem('aiProvider', 'openai');
    localStorageMock.setItem('aiModel', 'gpt-4o');
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue({
      apiKey: 'test-key', protectionLevel: 'webauthn',
    });
    await reactAct(() => { render(<AIConfigSection />); return Promise.resolve(); });
  }

  it.each(['http', 'network', 'abort'])('preserves a saved model after %s discovery failure', async (failure) => {
    global.fetch = failure === 'http'
      ? vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: 'Service Unavailable' })
      : vi.fn().mockRejectedValue(failure === 'abort'
        ? new DOMException('Aborted', 'AbortError') : new TypeError('Failed to fetch'));
    await renderSavedConfig();
    expect(global.fetch).toHaveBeenCalled();
    expect(modelSelect()).toHaveValue('gpt-4o');
    expect(saveButton()).toBeEnabled();
    await reactAct(() => { fireEvent.click(saveButton()); return Promise.resolve(); });
    expect(mockSetAIConfig).toHaveBeenCalledWith(expect.objectContaining({ model: 'gpt-4o' }));
  });

  it.each([{ models: ['gpt-4o'] }, { models: ['gpt-4'] }, { models: [] }])('validates the saved model against successful discovery: $models', async ({ models }) => {
    global.fetch = makeFetchMock(models);
    await renderSavedConfig();
    expect(modelSelect()).toHaveValue(models.includes('gpt-4o') ? 'gpt-4o' : '');
    if (models.includes('gpt-4o')) expect(saveButton()).toBeEnabled();
    else expect(saveButton()).toBeDisabled();
  });

  it('clears the previous provider selection even when the new discovery fails', async () => {
    global.fetch = makeFetchMock(['gpt-4o']);
    await renderSavedConfig();
    expect(modelSelect()).toHaveValue('gpt-4o');
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    await reactAct(() => {
      fireEvent.change(providerSelect(), { target: { value: 'anthropic' } });
      return Promise.resolve();
    });
    expect(modelSelect()).toHaveValue('');
    expect(screen.queryByRole('option', { name: 'gpt-4o' })).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it.each(['success', 'failure'])('ignores an aborted old provider request that settles with %s', async (outcome) => {
    let resolveOld!: (response: Response) => void;
    let rejectOld!: (error: unknown) => void;
    const pending = new Promise<Response>((resolve, reject) => { resolveOld = resolve; rejectOld = reject; });
    const fetchMock = vi.fn<[RequestInfo | URL, RequestInit?], Promise<Response>>().mockReturnValueOnce(pending)
      .mockImplementation(makeFetchMock(['claude-test']));
    global.fetch = fetchMock;
    await renderSavedConfig();
    const signal = fetchMock.mock.calls[0][1]!.signal!;
    await reactAct(() => {
      fireEvent.change(providerSelect(), { target: { value: 'anthropic' } });
      return Promise.resolve();
    });
    expect(signal.aborted).toBe(true);
    await reactAct(() => {
      fireEvent.change(modelSelect(), { target: { value: 'claude-test' } });
      return Promise.resolve();
    });
    await reactAct(() => {
      if (outcome === 'success') resolveOld(new Response(JSON.stringify({ data: [{ id: 'gpt-4o' }] })));
      else rejectOld(new DOMException('Aborted', 'AbortError'));
      return Promise.resolve();
    });
    expect(modelSelect()).toHaveValue('claude-test');
    expect(saveButton()).toBeEnabled();
    expect(screen.queryByRole('option', { name: 'gpt-4o' })).not.toBeInTheDocument();
  });

  // ── Rendering ──────────────────────────────────────────────────────────────

  it('renders provider select, API key input, model select, and action buttons', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    expect(screen.getByText('Provider')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter API key')).toBeInTheDocument();
    expect(screen.getByText('Model Name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Configuration/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset Configuration/i })).toBeInTheDocument();
  });

  it('save button is disabled when no provider or model is selected', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    expect(saveButton()).toBeDisabled();
  });

  // ── Provider selection impacts required fields ─────────────────────────────

  it('shows API Endpoint field only when openai-compatible provider is selected', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    // Not shown initially
    expect(screen.queryByPlaceholderText('https://your-api-endpoint/v1')).not.toBeInTheDocument();

    // Select openai-compatible
    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'openai-compatible' },
      });
    });

    expect(screen.getByPlaceholderText('https://your-api-endpoint/v1')).toBeInTheDocument();
  });

  it('hides API Endpoint field when switching away from openai-compatible', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), { target: { value: 'openai-compatible' } });
    });
    expect(screen.getByPlaceholderText('https://your-api-endpoint/v1')).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(providerSelect(), { target: { value: 'openai' } });
    });
    expect(screen.queryByPlaceholderText('https://your-api-endpoint/v1')).not.toBeInTheDocument();
  });

  // ── Ollama-specific path ───────────────────────────────────────────────────

  it('shows Ollama-specific hint text when Ollama provider is selected', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'ollama' },
      });
    });

    expect(screen.getByText(/OLLAMA_ORIGINS/)).toBeInTheDocument();
  });

  it('save button remains disabled for Ollama when no model is selected', async () => {
    global.fetch = makeFetchMock([], 'ollama');

    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'ollama' },
      });
    });

    // No model selected yet → save still disabled
    expect(saveButton()).toBeDisabled();
  });

  // ── localStorage loading on mount ─────────────────────────────────────────

  it('loads saved provider from localStorage on mount', async () => {
    localStorageMock.setItem('aiProvider', 'openai');
    localStorageMock.setItem('aiModel', 'gpt-4');
    // No fetch needed — models aren't listed yet; we just check the provider select value
    global.fetch = makeFetchMock([]);

    await act(async () => {
      render(<AIConfigSection />);
    });

    // The provider <select> should have its value set to 'openai'
    await waitFor(() => {
      expect(providerSelect()).toHaveValue('openai');
    }, WAIT);
  });

  it('loads in-memory API key from Zustand store when available', async () => {
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue(null);
    // Simulate key already in Zustand in-memory store
    const useAppStore = (await import('../../store/store')).default;
    (useAppStore as unknown as { getState: () => object }).getState = () => ({
      aiConfig: { apiKey: 'my-stored-key' },
      setAIConfig: mockSetAIConfig,
    });

    try {
      await act(async () => {
        render(<AIConfigSection />);
      });

      await waitFor(() => {
        const apiKeyInput = screen.getByPlaceholderText('Enter API key') as HTMLInputElement;
        expect(apiKeyInput.value).toBe('my-stored-key');
      }, WAIT);
    } finally {
      // Restore default even if the assertion above fails, so later tests are not affected
      (useAppStore as unknown as { getState: () => object }).getState = () => ({
        aiConfig: null,
        setAIConfig: mockSetAIConfig,
      });
    }
  });

  it('shows security message when legacy-plaintext key is loaded', async () => {
    vi.mocked(loadAndDecryptApiKey).mockResolvedValue({
      apiKey: 'legacy-key',
      protectionLevel: 'legacy-plaintext',
    });

    await act(async () => {
      render(<AIConfigSection />);
    });

    await waitFor(() => {
      expect(screen.getByText(/stored unencrypted/i)).toBeInTheDocument();
    }, WAIT);
  });

  // ── Save persistence ───────────────────────────────────────────────────────

  it('persists provider and model to localStorage on save', async () => {
    global.fetch = makeFetchMock(['gpt-4', 'gpt-4o']);

    await act(async () => {
      render(<AIConfigSection />);
    });

    // Select provider
    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'openai' },
      });
    });

    // Enter API key (triggers model fetch via debounced effect)
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText('Enter API key'), {
        target: { value: 'test-key' },
      });
    });

    // Wait for models to be populated in the select, then choose one and save
    await waitForModelOption('gpt-4');
    await selectModelAndSave('gpt-4');

    await waitFor(() => {
      expect(localStorageMock.setItem).toHaveBeenCalledWith('aiProvider', 'openai');
      expect(localStorageMock.setItem).toHaveBeenCalledWith('aiModel', 'gpt-4');
    }, WAIT);
  });

  it('removes aiCustomEndpoint from localStorage when provider is not openai-compatible', async () => {
    localStorageMock.setItem('aiCustomEndpoint', 'https://old-endpoint/v1');
    global.fetch = makeFetchMock(['gpt-4']);

    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'openai' },
      });
      fireEvent.change(screen.getByPlaceholderText('Enter API key'), {
        target: { value: 'test-key' },
      });
    });

    await waitForModelOption('gpt-4');
    await selectModelAndSave('gpt-4');

    await waitFor(() => {
      expect(localStorageMock.removeItem).toHaveBeenCalledWith('aiCustomEndpoint');
    }, WAIT);
  });

  it('calls onSaveSuccess callback after saving with Ollama', async () => {
    const onSaveSuccess = vi.fn();
    global.fetch = makeFetchMock(['tinyllama'], 'ollama');

    await act(async () => {
      render(<AIConfigSection onSaveSuccess={onSaveSuccess} />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'ollama' },
      });
    });

    // Wait for Ollama models to be fetched
    await waitForModelOption('tinyllama');
    await selectModelAndSave('tinyllama');

    await waitFor(() => {
      expect(onSaveSuccess).toHaveBeenCalledTimes(1);
    }, WAIT);
  });

  // ── Reset clears state ─────────────────────────────────────────────────────

  it('clears localStorage and resets form state on confirmed reset', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorageMock.setItem('aiProvider', 'openai');
    localStorageMock.setItem('aiModel', 'gpt-4');

    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Reset Configuration/i }));
    });

    expect(clearStoredKey).toHaveBeenCalled();
    expect(localStorageMock.removeItem).toHaveBeenCalledWith('aiProvider');
    expect(localStorageMock.removeItem).toHaveBeenCalledWith('aiModel');
    expect(mockSetAIConfig).toHaveBeenCalledWith(null);
  });

  it('does NOT clear state when reset is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    localStorageMock.setItem('aiProvider', 'openai');

    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Reset Configuration/i }));
    });

    expect(clearStoredKey).not.toHaveBeenCalled();
    expect(mockSetAIConfig).not.toHaveBeenCalled();
  });

  // ── WebAuthn handling ──────────────────────────────────────────────────────

  it('shows WebAuthn unavailable warning when key is entered but WebAuthn is not supported', async () => {
    vi.mocked(isWebAuthnPRFSupported).mockResolvedValue(false);

    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'openai' },
      });
      fireEvent.change(screen.getByPlaceholderText('Enter API key'), {
        target: { value: 'test-key' },
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/WebAuthn not available/i)).toBeInTheDocument();
    }, WAIT);
  });

  it('uses WebAuthn encryption when available during save', async () => {
    vi.mocked(isWebAuthnPRFSupported).mockResolvedValue(true);
    vi.mocked(encryptAndStoreApiKey).mockResolvedValue(true);
    global.fetch = makeFetchMock(['gpt-4']);

    await act(async () => {
      render(<AIConfigSection />);
    });

    await act(async () => {
      fireEvent.change(providerSelect(), {
        target: { value: 'openai' },
      });
      fireEvent.change(screen.getByPlaceholderText('Enter API key'), {
        target: { value: 'my-api-key' },
      });
    });

    await waitForModelOption('gpt-4');
    await selectModelAndSave('gpt-4');

    await waitFor(() => {
      expect(encryptAndStoreApiKey).toHaveBeenCalledWith('my-api-key');
    }, WAIT);
  });

  // ── API key visibility toggle ──────────────────────────────────────────────

  it('toggles API key visibility when eye button is clicked', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    const apiKeyInput = screen.getByPlaceholderText('Enter API key') as HTMLInputElement;
    expect(apiKeyInput.type).toBe('password');

    // antd Input.Password renders the toggle as an icon with aria-label="eye-invisible" when hidden
    const toggleBtn = screen.getByRole('img', { name: 'eye-invisible' });
    await act(async () => {
      fireEvent.click(toggleBtn);
    });

    expect(apiKeyInput.type).toBe('text');

    await act(async () => {
      fireEvent.click(screen.getByRole('img', { name: 'eye' }));
    });

    expect(apiKeyInput.type).toBe('password');
  });

  it.each(['50000', '-5'])(
    'disables save when Max Tokens is outside the allowed range (%s)',
    async (maxTokens) => {
      global.fetch = makeFetchMock(['llama-3.3-70b-versatile']);

      await act(async () => {
        render(<AIConfigSection />);
      });

      await act(async () => {
        fireEvent.change(providerSelect(), {
          target: { value: 'groq' },
        });

        fireEvent.change(screen.getByPlaceholderText('Enter API key'), {
          target: { value: 'test-key' },
        });
      });

      await waitForModelOption('llama-3.3-70b-versatile');

      await act(async () => {
        fireEvent.change(modelSelect(), {
          target: { value: 'llama-3.3-70b-versatile' },
        });

        fireEvent.click(
          screen.getByRole('button', { name: /Advanced Settings/i })
        );
      });

      const maxTokensInput = document.getElementById(
        'ai-max-tokens'
      ) as HTMLInputElement;

      await act(async () => {
        fireEvent.change(maxTokensInput, {
          target: { value: maxTokens },
        });
      });

      expect(saveButton()).toBeDisabled();
      expect(
        screen.getByText('Max Tokens must be an integer between 1 and 32,000.')
      ).toBeInTheDocument();
    }
  );

  // ── Advanced Settings toggle ───────────────────────────────────────────────
  it('shows advanced settings section when toggle is clicked', async () => {
    await act(async () => {
      render(<AIConfigSection />);
    });

    expect(screen.queryByText('Max Tokens')).not.toBeInTheDocument();

    const advancedBtn = screen.getByRole('button', { name: /Advanced Settings/i });
    await act(async () => {
      fireEvent.click(advancedBtn);
    });

    expect(screen.getByText('Max Tokens')).toBeInTheDocument();
    expect(screen.getByText('Show Full Prompts in Chat History')).toBeInTheDocument();
  });
});