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
import {
  LLMExecutor,
  LLMExecutorConfig,
  ReasoningEffort,
  LLMProviderConfig,
  getProviderCapabilities,
  isLLMConfigured,
} from '@accordproject/template-engine/lib/llm';

export { LLMExecutor } from '@accordproject/template-engine/lib/llm';
export type { InitResponse, TriggerResponse } from '@accordproject/template-engine/lib/llm';

/* ============================================================================
 * Chat providers — the AI Assistant chat panel
 * ==========================================================================*/

export * from './providers';

/* ============================================================================
 * Execution engine & executor helpers — Contract Runner
 * ==========================================================================*/

/** Which engine produced the artifacts currently shown in the runner. */
export enum ExecutionEngine {
  TypeScript = 'typescript',
  LLM = 'llm',
}

/**
 * The provider ids the playground's AI settings form offers. Kept as a named alias
 * (rather than having every call site import `LLMProviderConfig` just to
 * reach into it) so an upstream provider add/remove is still a compile error
 * here instead of silent drift.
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
 * Maps the playground's AI settings onto the executor configuration, dropping
 * any tuning knob the chosen provider does not honour.
 * @param aiConfig - the AI configuration held in the global store
 * @param mode - the execution mode selected in the Contract Runner
 * @returns the executor configuration
 * @throws {Error} if the AI configuration is missing or incomplete
 */
export function buildLLMExecutorConfig(
  aiConfig: AIConfig | null | undefined,
  mode: LLMMode
): LLMExecutorConfig {
  if (!isLLMConfigured(aiConfig)) {
    throw new Error(
      'AI execution requires a provider, model and API key. Open Settings → AI Configuration to set them up.'
    );
  }
  const config = aiConfig!;
  const provider = config.provider as LLMProviderId;
  const capabilities = getProviderCapabilities(provider);

  return {
    mode,
    provider: {
      provider,
      model: config.model,
      apiKey: config.apiKey,
      customEndpoint: config.customEndpoint,
      isStructuredOutputSupported: capabilities.structuredOutput,
      ...(capabilities.effort && config.effort
        ? { effort: config.effort as ReasoningEffort }
        : {}),
      ...(capabilities.thinking ? { thinking: config.thinking ?? true } : {}),
      ...(capabilities.temperature && config.temperature !== undefined
        ? { temperature: config.temperature }
        : {}),
      ...(config.maxTokens ? { maxTokens: config.maxTokens } : {}),
      // template-engine's Reasoners construct their SDK clients internally
      // (see Reasoners.js getClient()) and spread this straight into the
      // client constructor. The playground runs entirely client-side with a
      // user-supplied key (see AnthropicProvider.streamChat above, which
      // already sets this for the chat panel's own client) — this is the
      // equivalent flag for the Contract Runner's execution path, which
      // constructs its SDK clients separately inside template-engine and
      // never previously received this option.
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
