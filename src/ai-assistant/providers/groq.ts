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

import { Message } from '../../types/components/AIAssistant.types';
import { LLMProvider } from './base';

/**
 * Uses groq-sdk directly rather than the generic OpenAI client pointed at
 * Groq's base URL — Groq's chat endpoint is OpenAI-compatible, but the
 * dedicated SDK is what `fetchModels`'s Groq branch already uses for the
 * model list, so this keeps both call sites on the same client.
 */
export class GroqProvider extends LLMProvider {
  async streamChat(
    messages: Message[],
    onChunk: (chunk: string) => void,
    onError: (error: Error) => void,
    onComplete: () => void
  ): Promise<void> {
    try {
      const formattedMessages = messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

      const { default: Groq } = await import('groq-sdk');
      const groq = new Groq({
        apiKey: this.config.apiKey,
        dangerouslyAllowBrowser: true,
      });

      const stream = await groq.chat.completions.create({
        model: this.config.model,
        messages: formattedMessages,
        stream: true,
        ...(this.config.maxTokens ? { max_tokens: this.config.maxTokens } : {}),
      });

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content || '';
        if (content) {
          onChunk(content);
        }
      }

      onComplete();
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
