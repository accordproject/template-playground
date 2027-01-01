import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AIConfigSection from '../../components/AIConfigSection';
import useAppStore from '../../store/store';
import * as fetchModelsModule from '../../utils/fetchModels';

describe('AIConfigSection', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({ aiConfig: null });
    vi.spyOn(fetchModelsModule, 'fetchModels').mockResolvedValue(['llama3.2', 'qwen2.5']);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults the Base URL to local Ollama and shows memory-only API key notice', () => {
    render(<AIConfigSection />);

    expect(screen.getByPlaceholderText('http://localhost:11434/v1')).toHaveValue(
      'http://localhost:11434/v1'
    );
    expect(screen.getByText('Memory-only API key')).toBeInTheDocument();
  });

  it('shows dynamic window.location.origin in the Ollama CORS hint (#1327)', () => {
    render(<AIConfigSection />);

    expect(
      screen.getByText(`OLLAMA_ORIGINS=${window.location.origin} ollama serve`)
    ).toBeInTheDocument();
  });

  it('validates invalid remote HTTP endpoints inline and disables Save (#1238)', () => {
    render(<AIConfigSection />);

    const endpointInput = screen.getByPlaceholderText('http://localhost:11434/v1');
    fireEvent.change(endpointInput, { target: { value: 'http://192.168.1.5:1234/v1' } });

    expect(
      screen.getByText(/Remote base URLs must use HTTPS/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save configuration/i })).toBeDisabled();
  });

  it('saves local endpoint without API key and keeps API key out of localStorage (#1108, #1318)', async () => {
    const onSaveSuccess = vi.fn();
    render(<AIConfigSection onSaveSuccess={onSaveSuccess} />);

    const modelInput = screen.getByRole('combobox');
    fireEvent.change(modelInput, { target: { value: 'llama3.2' } });

    const apiKeyInput = screen.getByPlaceholderText('Optional — held in memory only');
    fireEvent.change(apiKeyInput, { target: { value: 'sk-ephemeral' } });

    const saveButton = screen.getByRole('button', { name: /save configuration/i });
    expect(saveButton).not.toBeDisabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(onSaveSuccess).toHaveBeenCalledTimes(1);
    });

    expect(localStorage.getItem('aiCustomEndpoint')).toBe('http://localhost:11434/v1');
    expect(localStorage.getItem('aiModel')).toBe('llama3.2');
    expect(localStorage.getItem('aiApiKey')).toBeNull();
    expect(localStorage.getItem('aiEncryptedApiKey')).toBeNull();

    expect(useAppStore.getState().aiConfig).toMatchObject({
      provider: 'openai-compatible',
      customEndpoint: 'http://localhost:11434/v1',
      model: 'llama3.2',
      apiKey: 'sk-ephemeral',
    });
  });

  it('resets configuration and clears persisted non-secret and legacy keys', () => {
    localStorage.setItem('aiCustomEndpoint', 'https://api.openai.com/v1');
    localStorage.setItem('aiModel', 'gpt-4o');
    localStorage.setItem('aiApiKey', 'sk-legacy');
    localStorage.setItem('aiApiKeyEncrypted', '{"ciphertext":"abc"}');
    localStorage.setItem('aiProvider', 'anthropic');
    useAppStore.setState({
      aiConfig: {
        provider: 'openai-compatible',
        customEndpoint: 'https://api.openai.com/v1',
        model: 'gpt-4o',
        apiKey: 'sk-mem',
        includeTemplateMarkContent: false,
        includeConcertoModelContent: false,
        includeDataContent: false,
      },
    });

    render(<AIConfigSection />);
    fireEvent.click(screen.getByRole('button', { name: /reset configuration/i }));

    expect(localStorage.getItem('aiCustomEndpoint')).toBeNull();
    expect(localStorage.getItem('aiModel')).toBeNull();
    expect(localStorage.getItem('aiApiKey')).toBeNull();
    expect(localStorage.getItem('aiApiKeyEncrypted')).toBeNull();
    expect(localStorage.getItem('aiProvider')).toBeNull();
    expect(useAppStore.getState().aiConfig).toBeNull();
  });

  it('clears the refresh loading state when an in-flight fetch is aborted by an invalid endpoint', async () => {
    vi.mocked(fetchModelsModule.fetchModels).mockImplementation(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );

    render(<AIConfigSection />);

    const refreshButton = screen.getByRole('button', { name: /refresh models/i });
    fireEvent.click(refreshButton);
    await waitFor(() => {
      expect(refreshButton).toHaveClass('ant-btn-loading');
    });

    const endpointInput = screen.getByPlaceholderText('http://localhost:11434/v1');
    fireEvent.change(endpointInput, { target: { value: 'http://192.168.1.5:1234/v1' } });

    await waitFor(() => {
      expect(refreshButton).not.toHaveClass('ant-btn-loading');
    });
  });

  it('clears the in-memory API key when switching Base URL to a different origin', async () => {
    useAppStore.setState({
      aiConfig: {
        provider: 'openai-compatible',
        customEndpoint: 'https://api.openai.com/v1',
        model: 'gpt-4o',
        apiKey: 'sk-openai-secret',
        includeTemplateMarkContent: false,
        includeConcertoModelContent: false,
        includeDataContent: false,
      },
    });

    render(<AIConfigSection />);

    const apiKeyInput = screen.getByPlaceholderText('Optional — held in memory only');
    expect(apiKeyInput).toHaveValue('sk-openai-secret');

    const endpointInput = screen.getByPlaceholderText('http://localhost:11434/v1');
    fireEvent.change(endpointInput, { target: { value: 'http://localhost:11434/v1' } });

    await waitFor(() => {
      expect(apiKeyInput).toHaveValue('');
    });
    expect(fetchModelsModule.fetchModels).not.toHaveBeenCalledWith(
      expect.objectContaining({
        customEndpoint: 'http://localhost:11434/v1',
        apiKey: 'sk-openai-secret',
      }),
    );
  });

  it('does not auto-fetch models when typing in the API key field', async () => {
    render(<AIConfigSection />);

    // Wait for the initial endpoint-change fetch to settle, then clear calls.
    await waitFor(() => {
      expect(fetchModelsModule.fetchModels).toHaveBeenCalledTimes(1);
    });
    vi.mocked(fetchModelsModule.fetchModels).mockClear();

    const apiKeyInput = screen.getByPlaceholderText('Optional — held in memory only');
    fireEvent.change(apiKeyInput, { target: { value: 'sk-partial' } });

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(fetchModelsModule.fetchModels).not.toHaveBeenCalled();

    // Explicit Refresh still fetches with the completed key.
    fireEvent.click(screen.getByRole('button', { name: /refresh models/i }));
    await waitFor(() => {
      expect(fetchModelsModule.fetchModels).toHaveBeenCalledWith(
        expect.objectContaining({
          customEndpoint: 'http://localhost:11434/v1',
          apiKey: 'sk-partial',
        }),
      );
    });
  });
});
