/**
 * Runtime/build-time feature flag for the Option E LLM Executor.
 * Off by default on the hosted site; enable with `VITE_ENABLE_LLM_EXECUTOR=true`.
 */
export function isLLMExecutorEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_LLM_EXECUTOR === 'true';
}
