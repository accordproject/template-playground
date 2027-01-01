import { message } from "antd";
import { agentPrompt, getToolRegistrar } from "../../webmcp";
import { AGENT_PROMPT } from "./constants";

/** Whether to offer the prompt: it is only of use where the browser has WebMCP. */
export const canCopyAgentPrompt = (): boolean => getToolRegistrar() !== null;

/** Copies the prompt for the user's AI agent and says whether that worked. */
export const copyAgentPrompt = async (): Promise<void> => {
  try {
    if (!navigator.clipboard) throw new Error("clipboard unavailable");
    await navigator.clipboard.writeText(agentPrompt());
    void message.success(AGENT_PROMPT.copied);
  } catch {
    void message.error(AGENT_PROMPT.copyFailed);
  }
};
