/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type Anthropic from '@anthropic-ai/sdk';
import { Message } from '../../types/components/AIAssistant.types';
import { LLMProvider } from './base';

export class AnthropicProvider extends LLMProvider {
  async streamChat(
    messages: Message[],
    onChunk: (chunk: string) => void,
    onError: (error: Error) => void,
    onComplete: () => void
  ): Promise<void> {
    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      const client = new Anthropic({
        apiKey: this.config.apiKey,
        dangerouslyAllowBrowser: true,
      });

      const systemInstruction = messages.slice(-2, -1)[0]?.content || '';
      const formattedMessages: Anthropic.MessageParam[] = [];
      messages.forEach((msg) => {
        if (msg.role === 'user' || msg.role === 'assistant') {
          formattedMessages.push({
            role: msg.role,
            content: msg.content,
          });
        }
      });

      const params: Anthropic.MessageStreamParams = {
        model: this.config.model,
        system: systemInstruction,
        messages: formattedMessages,
        max_tokens: this.config.maxTokens ?? 100000,
      };

      const stream = client.messages.stream(params);
      stream.on('text', (textDelta) => {
        onChunk(textDelta);
      });

      // Wait for stream to complete
      await new Promise<void>((resolve, reject) => {
        stream.on('end', () => {
          resolve();
        });
        stream.on('error', (error) => {
          reject(error);
        });
      });

      onComplete();
    } catch (error) {
      onError(error instanceof Error ? error : new Error('Unknown error'));
    }
  }
}
