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

import { AIConfig } from '../types/components/AIAssistant.types';
import type { Template } from '@accordproject/cicero-core';
import { sdkLoaders } from './sdkLoaders';
import { validateCustomEndpoint } from '../utils/fetchModels';
import {
  LLMExecutor,
  LLMExecutorConfig,
  LLMProviderConfig,
  getProviderCapabilities,
} from '@accordproject/template-engine/lib/llm';

export { LLMExecutor } from '@accordproject/template-engine/lib/llm';
export type { InitResponse, TriggerResponse } from '@accordproject/template-engine/lib/llm';

/** Which engine produced the artifacts currently shown in the runner. */
export enum ExecutionEngine {
  TypeScript = 'typescript',
  LLM = 'llm',
}

/**
 * The provider id used by the Option E generic OpenAI-compatible executor.
 */
export type LLMProviderId = LLMProviderConfig['provider'];

/**
 * The execution modes the Contract Runner offers, mirroring the upstream
 * `LLMMode` union (`'disabled' | 'fallback' | 'force'`) as a real enum, so
 * callers get `LLMMode.Disabled` / `Object.values(LLMMode)`.
 */
export enum LLMMode {
  Disabled = 'disabled',
  Fallback = 'fallback',
  Force = 'force',
}

/**
 * Returns true when the playground's OpenAI-compatible endpoint config has a
 * base URL and model name. An API key is optional (e.g. local Ollama / LM Studio).
 */
export function isLLMExecutorConfigured(aiConfig: AIConfig | null | undefined): boolean {
  return Boolean(aiConfig?.customEndpoint?.trim() && aiConfig?.model?.trim());
}

/**
 * Maps the playground's OpenAI-compatible AI settings onto the executor
 * configuration, validating the endpoint URL and keeping API keys optional
 * for local servers.
 * @param aiConfig - the AI configuration held in the global store
 * @param mode - the execution mode selected in the Contract Runner
 * @returns the executor configuration
 * @throws {Error} if the AI configuration is missing, incomplete, or has an invalid endpoint
 */
export function buildLLMExecutorConfig(
  aiConfig: AIConfig | null | undefined,
  mode: LLMMode
): LLMExecutorConfig {
  if (!isLLMExecutorConfigured(aiConfig)) {
    throw new Error(
      'AI execution requires a base URL and model. Open Settings → AI Configuration to set them up.'
    );
  }
  const config = aiConfig!;
  const validatedEndpoint = validateCustomEndpoint(config.customEndpoint!);
  const capabilities = getProviderCapabilities('openai-compatible');

  return {
    mode,
    provider: {
      provider: 'openai-compatible',
      model: config.model.trim(),
      apiKey: config.apiKey?.trim() || 'ollama',
      customEndpoint: validatedEndpoint,
      isStructuredOutputSupported: capabilities.structuredOutput,
      ...(typeof config.maxTokens === 'number' &&
      Number.isFinite(config.maxTokens) &&
      config.maxTokens > 0
        ? { maxTokens: Math.floor(config.maxTokens) }
        : {}),
      clientOptions: { dangerouslyAllowBrowser: true },
    } as LLMProviderConfig,
    verbose: import.meta.env.DEV,
  };
}

/**
 * One cached executor per template. Rebuilding it on every run would re-derive
 * the whole JSON Schema from the ModelManager, so it is kept until either the
 * template or the AI configuration changes.
 */
const executorCache = new WeakMap<object, { key: string; executor: LLMExecutor }>();

/**
 * Returns the executor for a template, reusing the cached one when the
 * configuration has not changed.
 * @param template - the template to execute
 * @param config - the executor configuration
 * @returns an executor bound to the template
 */
export function getLLMExecutor(template: Template, config: LLMExecutorConfig): LLMExecutor {
  const key = JSON.stringify(config.provider);
  const cached = executorCache.get(template as unknown as object);
  if (cached && cached.key === key) {
    return cached.executor;
  }
  const executor = new LLMExecutor(template, config, sdkLoaders);
  executorCache.set(template as unknown as object, { key, executor });
  return executor;
}
