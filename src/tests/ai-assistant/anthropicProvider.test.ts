import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnthropicProvider } from '../../ai-assistant/llmProviders';
import type { AIConfig, Message } from '../../types/components/AIAssistant.types';

interface AnthropicStreamParams {
  model: string;
  system: string;
  messages: unknown[];
  max_tokens: number;
}

const { streamMock } = vi.hoisted(() => ({
  streamMock: vi.fn((params: AnthropicStreamParams) => ({
    on(event: string, handler: (...args: unknown[]) => void) {
      if (event === 'text') handler(`echo:${params.model}`);
      if (event === 'end') handler();
    },
  })),
}));

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(() => ({
    messages: { stream: streamMock },
  })),
}));

const baseConfig: AIConfig = {
  provider: 'anthropic',
  model: 'claude-haiku-4-5-20251001',
  apiKey: 'test-key',
  includeTemplateMarkContent: false,
  includeConcertoModelContent: false,
  includeDataContent: false,
};

const messages: Message[] = [
  { id: 'system', role: 'system', content: 'You are a helpful assistant.', timestamp: new Date(0) },
  { id: 'user', role: 'user', content: 'Hello', timestamp: new Date(0) },
];

const runStream = async (config: AIConfig) => {
  const chunks: string[] = [];
  const errors: Error[] = [];
  let completions = 0;

  await new AnthropicProvider(config).streamChat(
    messages,
    (chunk) => chunks.push(chunk),
    (error) => errors.push(error),
    () => {
      completions += 1;
    },
  );

  return { chunks, errors, completions };
};

describe('AnthropicProvider', () => {
  beforeEach(() => {
    streamMock.mockClear();
  });

  it('uses a default max_tokens accepted by Claude models', async () => {
    const result = await runStream(baseConfig);

    expect(result).toEqual({
      chunks: ['echo:claude-haiku-4-5-20251001'],
      errors: [],
      completions: 1,
    });
    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(streamMock.mock.calls[0][0]).toMatchObject({
      model: 'claude-haiku-4-5-20251001',
      system: 'You are a helpful assistant.',
      max_tokens: 4096,
    });
  });

  it('forwards an explicitly configured maxTokens value', async () => {
    await runStream({ ...baseConfig, maxTokens: 2048 });

    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(streamMock.mock.calls[0][0].max_tokens).toBe(2048);
  });
});
