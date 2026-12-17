import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AIConfig, Message } from '../../types/components/AIAssistant.types';
import {
  OpenAICompatibleProvider,
  OpenAIProvider,
} from '../../ai-assistant/llmProviders';

const { create } = vi.hoisted(() => ({
  create: vi.fn<[Record<string, unknown>], Promise<AsyncIterable<unknown>>>(),
}));

vi.mock('openai', () => ({
  default: class MockOpenAI {
    chat = { completions: { create } };
  },
}));

const config: AIConfig = {
  provider: 'openai',
  model: 'gpt-5.5',
  apiKey: 'test-key',
  includeTemplateMarkContent: false,
  includeConcertoModelContent: false,
  includeDataContent: false,
};

const messages: Message[] = [
  {
    id: '1',
    role: 'user',
    content: 'Hello',
    timestamp: new Date(0),
  },
];

type StreamChunk = { choices: { delta: { content: string } }[] };

function streamOf(...chunks: StreamChunk[]): AsyncIterable<StreamChunk> {
  return {
    [Symbol.asyncIterator]() {
      let index = 0;
      return {
        next: () =>
          Promise.resolve(
            index < chunks.length
              ? { done: false as const, value: chunks[index++] }
              : { done: true as const, value: undefined }
          ),
      };
    },
  };
}

async function runStream(provider: OpenAIProvider | OpenAICompatibleProvider) {
  const onChunk = vi.fn();
  const onError = vi.fn();
  const onComplete = vi.fn();

  await provider.streamChat(messages, onChunk, onError, onComplete);

  expect(onError).not.toHaveBeenCalled();
  expect(onChunk).toHaveBeenCalledWith('ok');
  expect(onComplete).toHaveBeenCalledOnce();
  return create.mock.calls[0][0];
}

describe('OpenAI chat token limit', () => {
  beforeEach(() => {
    create.mockReset();
    create.mockImplementation(() =>
      Promise.resolve(streamOf({ choices: [{ delta: { content: 'ok' } }] }))
    );
  });

  it('sends max_completion_tokens and omits max_tokens for OpenAI', async () => {
    const request = await runStream(new OpenAIProvider({ ...config, maxTokens: 4096 }));

    expect(request.max_completion_tokens).toBe(4096);
    expect(request).not.toHaveProperty('max_tokens');
  });

  it('omits both token limit fields for OpenAI when maxTokens is unset', async () => {
    const request = await runStream(new OpenAIProvider(config));

    expect(request).not.toHaveProperty('max_completion_tokens');
    expect(request).not.toHaveProperty('max_tokens');
  });

  it('keeps max_tokens for OpenAI-compatible providers', async () => {
    const request = await runStream(
      new OpenAICompatibleProvider({ ...config, maxTokens: 4096 }, 'https://example.test/v1')
    );

    expect(request.max_tokens).toBe(4096);
    expect(request).not.toHaveProperty('max_completion_tokens');
  });
});
