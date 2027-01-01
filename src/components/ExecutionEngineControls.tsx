import React from "react";
import { Segmented, Tooltip } from "antd";
import useAppStore from "../store/store";
import { LLMMode } from "../ai-assistant/llmProviders";
import { isLLMExecutorEnabled } from "../utils/llmExecutorFlag";

/** Human-readable label and tooltip for each execution mode. */
const MODE_INFO: Record<LLMMode, { label: string; hint: string }> = {
  disabled: {
    label: "Disabled",
    hint: "Only run the template's compiled TypeScript logic.",
  },
  fallback: {
    label: "Fallback",
    hint: "Run the compiled logic when there is some, otherwise let the AI model execute the contract.",
  },
  force: {
    label: "Force",
    hint: "Always let the AI model execute the contract, even when compiled logic exists.",
  },
};

/**
 * Chooses when the AI engine is used, mirroring `llmConfig.mode` on the
 * template-engine's `TemplateArchiveProcessor`. Used in Settings → AI
 * Configuration.
 */
export const ExecutionModeSwitch: React.FC = () => {
  const { llmExecutionMode, setLLMExecutionMode, isExecuting } = useAppStore((s) => ({
    llmExecutionMode: s.llmExecutionMode,
    setLLMExecutionMode: s.setLLMExecutionMode,
    isExecuting: s.isExecuting,
  }));

  if (!isLLMExecutorEnabled()) {
    return null;
  }

  return (
    <Segmented
      size="small"
      value={llmExecutionMode}
      onChange={(value) => setLLMExecutionMode(value as LLMMode)}
      disabled={isExecuting}
      aria-label="AI execution mode"
      options={Object.values(LLMMode).map((mode) => ({
        value: mode,
        label: <Tooltip title={MODE_INFO[mode].hint}>{MODE_INFO[mode].label}</Tooltip>,
      }))}
    />
  );
};