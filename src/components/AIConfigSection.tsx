import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Button,
  Form,
  Input,
  InputNumber,
  Space,
  Typography,
  message,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import useAppStore from '../store/store';
import {
  DEFAULT_LLM_ENDPOINT,
  fetchModels,
  validateCustomEndpoint,
} from '../utils/fetchModels';
import { scrubLegacyAIStorage } from '../ai-assistant/configHydration';

const { Text, Paragraph } = Typography;

interface AIConfigSectionProps {
  onSaveSuccess?: () => void;
}

/**
 * Settings form for configuring the Option E OpenAI-compatible LLM Executor
 * endpoint. Non-secret settings (base URL, model, max tokens) persist to
 * localStorage; any API key is kept strictly in memory.
 */
const AIConfigSection = ({ onSaveSuccess }: AIConfigSectionProps): JSX.Element => {
  const { aiConfig, setAIConfig } = useAppStore((state) => ({
    aiConfig: state.aiConfig,
    setAIConfig: state.setAIConfig,
  }));

  const [customEndpoint, setCustomEndpoint] = useState<string>(() => {
    if (aiConfig?.customEndpoint) return aiConfig.customEndpoint;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('aiCustomEndpoint') || DEFAULT_LLM_ENDPOINT;
    }
    return DEFAULT_LLM_ENDPOINT;
  });

  const [model, setModel] = useState<string>(() => {
    if (aiConfig?.model) return aiConfig.model;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('aiModel') || '';
    }
    return '';
  });

  const [apiKey, setApiKey] = useState<string>(() => aiConfig?.apiKey || '');

  const [maxTokens, setMaxTokens] = useState<number | undefined>(() => {
    if (aiConfig?.maxTokens) return aiConfig.maxTokens;
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('aiResMaxTokens');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed > 0) return parsed;
      }
    }
    return undefined;
  });

  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const lastEndpointOriginRef = useRef<string | null>(
    (() => {
      try {
        return new URL(validateCustomEndpoint(customEndpoint)).origin;
      } catch {
        return null;
      }
    })(),
  );

  const endpointError = useMemo(() => {
    if (!customEndpoint.trim()) {
      return 'Base URL is required.';
    }
    try {
      validateCustomEndpoint(customEndpoint);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid base URL.';
    }
  }, [customEndpoint]);

  const loadModels = useCallback(async (endpointValue: string, keyValue: string) => {
    try {
      validateCustomEndpoint(endpointValue);
    } catch {
      setAvailableModels([]);
      return;
    }

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setIsFetchingModels(true);
    try {
      const models = await fetchModels({
        customEndpoint: endpointValue,
        apiKey: keyValue.trim() || undefined,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setAvailableModels(models);
      }
    } catch {
      if (!controller.signal.aborted) {
        setAvailableModels([]);
      }
    } finally {
      if (fetchAbortRef.current === controller) {
        setIsFetchingModels(false);
      }
    }
  }, []);

  useEffect(() => {
    if (endpointError) {
      return;
    }

    try {
      const nextOrigin = new URL(validateCustomEndpoint(customEndpoint)).origin;
      if (
        lastEndpointOriginRef.current &&
        lastEndpointOriginRef.current !== nextOrigin &&
        apiKey
      ) {
        lastEndpointOriginRef.current = nextOrigin;
        setApiKey('');
        return;
      }
      lastEndpointOriginRef.current = nextOrigin;
    } catch {
      return;
    }
  }, [customEndpoint, apiKey, endpointError]);

  // Auto-fetch models only when the endpoint changes, not while typing an API
  // key. Users click Refresh once they finish entering their key.
  useEffect(() => {
    if (endpointError) {
      setAvailableModels([]);
      return;
    }

    const timer = setTimeout(() => {
      void loadModels(customEndpoint, '');
    }, 300);

    return () => {
      clearTimeout(timer);
      fetchAbortRef.current?.abort();
    };
  }, [customEndpoint, endpointError, loadModels]);

  const handleSave = () => {
    let validatedEndpoint: string;
    try {
      validatedEndpoint = validateCustomEndpoint(customEndpoint);
    } catch (err) {
      void message.error(err instanceof Error ? err.message : 'Invalid base URL.');
      return;
    }

    const trimmedModel = model.trim();
    if (!trimmedModel) {
      void message.error('Please enter or select a model name.');
      return;
    }

    const trimmedKey = apiKey.trim();

    localStorage.setItem('aiCustomEndpoint', validatedEndpoint);
    localStorage.setItem('aiModel', trimmedModel);
    if (maxTokens && maxTokens > 0) {
      localStorage.setItem('aiResMaxTokens', String(maxTokens));
    } else {
      localStorage.removeItem('aiResMaxTokens');
    }

    setAIConfig({
      provider: 'openai-compatible',
      customEndpoint: validatedEndpoint,
      model: trimmedModel,
      apiKey: trimmedKey,
      maxTokens: maxTokens && maxTokens > 0 ? maxTokens : undefined,
      includeTemplateMarkContent: false,
      includeConcertoModelContent: false,
      includeDataContent: false,
    });

    void message.success('AI configuration saved.');
    onSaveSuccess?.();
  };

  const handleReset = () => {
    fetchAbortRef.current?.abort();
    setIsFetchingModels(false);
    localStorage.removeItem('aiCustomEndpoint');
    localStorage.removeItem('aiModel');
    localStorage.removeItem('aiResMaxTokens');
    scrubLegacyAIStorage();

    lastEndpointOriginRef.current = new URL(DEFAULT_LLM_ENDPOINT).origin;
    setCustomEndpoint(DEFAULT_LLM_ENDPOINT);
    setModel('');
    setApiKey('');
    setMaxTokens(undefined);
    setAvailableModels([]);
    setAIConfig(null);

    void message.info('AI configuration reset.');
  };

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const ollamaCorsCommand = `OLLAMA_ORIGINS=${currentOrigin} ollama serve`;

  const canSave = !endpointError && Boolean(model.trim());

  return (
    <Form layout="vertical" onFinish={handleSave}>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Memory-only API key"
        description="Your base URL and model are saved locally for convenience, while any API key is kept strictly in memory for this tab session and never written to localStorage. Requests are sent directly from your browser, so only connect to endpoints you trust."
      />

      <Form.Item
        label="Base URL"
        required
        validateStatus={endpointError ? 'error' : undefined}
        help={
          endpointError ??
          'OpenAI-compatible /v1 endpoint (HTTPS required for remote hosts; HTTP allowed for localhost).'
        }
      >
        <Input
          placeholder={DEFAULT_LLM_ENDPOINT}
          value={customEndpoint}
          onChange={(e) => setCustomEndpoint(e.target.value)}
        />
      </Form.Item>

      <Form.Item
        label="Model"
        required
        help={
          availableModels.length > 0
            ? `Found ${availableModels.length} model(s) from endpoint. Pick one or type a model ID.`
            : 'Enter a model ID or click Refresh once your endpoint is running.'
        }
      >
        <Space.Compact style={{ width: '100%' }}>
          <AutoComplete
            style={{ width: '100%' }}
            value={model}
            onChange={(value) => setModel(value)}
            options={availableModels.map((m) => ({ value: m, label: m }))}
            placeholder="e.g. llama3.2 or gpt-4o"
            filterOption={(inputValue, option) =>
              String(option?.value ?? '')
                .toLowerCase()
                .includes(inputValue.toLowerCase())
            }
          />
          <Button
            icon={<ReloadOutlined />}
            loading={isFetchingModels}
            disabled={Boolean(endpointError)}
            onClick={() => void loadModels(customEndpoint, apiKey)}
            aria-label="Refresh models"
          >
            Refresh
          </Button>
        </Space.Compact>
      </Form.Item>

      <Form.Item
        label="API Key (Optional)"
        help="Leave blank for local servers like Ollama or LM Studio."
      >
        <Input.Password
          placeholder="Optional — held in memory only"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
      </Form.Item>

      <Form.Item
        label="Max Tokens (Optional)"
        help="Leave empty to use the server default."
      >
        <InputNumber
          min={1}
          precision={0}
          style={{ width: '100%' }}
          placeholder="e.g. 2048"
          value={maxTokens}
          onChange={(val) => setMaxTokens(typeof val === 'number' ? val : undefined)}
        />
      </Form.Item>

      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        message="Using local Ollama?"
        description={
          <Space direction="vertical" size={4} style={{ width: '100%' }}>
            <Text type="secondary">
              Allow this origin in Ollama before starting the server:
            </Text>
            <Paragraph copyable code style={{ marginBottom: 0 }}>
              {ollamaCorsCommand}
            </Paragraph>
          </Space>
        }
      />

      <Space>
        <Button type="primary" htmlType="submit" disabled={!canSave}>
          Save Configuration
        </Button>
        <Button danger onClick={handleReset}>
          Reset Configuration
        </Button>
      </Space>
    </Form>
  );
};

export default AIConfigSection;
