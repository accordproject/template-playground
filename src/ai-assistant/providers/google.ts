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

import type { GenerateContentConfig } from '@google/genai';
import { AIConfig, Message } from '../../types/components/AIAssistant.types';
import { LLMProvider } from './base';

export class GoogleProvider extends LLMProvider {
  constructor(config: AIConfig) {
    super(config);
  }

  async streamChat(
    messages: Message[],
    onChunk: (chunk: string) => void,
    onError: (error: Error) => void,
    onComplete: () => void
  ): Promise<void> {
    try {
      const { GoogleGenAI } = await import('@google/genai');
      const genAI = new GoogleGenAI({ apiKey: this.config.apiKey });
      const systemInstruction = messages.slice(-2, -1)[0]?.content || '';
      const geminiMessages = this.convertToGeminiFormat(messages);
      const generationConfig: GenerateContentConfig = {};
      if (this.config.maxTokens) {
        generationConfig.maxOutputTokens = this.config.maxTokens;
      }
      if (systemInstruction) {
        generationConfig.systemInstruction = systemInstruction;
      }
      const chat = genAI.chats.create({
        model: this.config.model,
        history: geminiMessages.slice(0, -1),
        config: generationConfig,
      });

      const stream = await chat.sendMessageStream({
        message: geminiMessages.slice(-1)[0].parts[0].text,
      });
      for await (const chunk of stream) {
        if (chunk.text) {
          onChunk(chunk.text);
        }
      }

      onComplete();
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private convertToGeminiFormat(messages: Message[]) {
    const geminiMessages = [];

    for (const message of messages) {
      const role = message.role === 'assistant' ? 'model' : message.role;
      if (role !== 'system') {
        geminiMessages.push({
          role: role,
          parts: [{ text: message.content }],
        });
      }
    }

    return geminiMessages;
  }
}
