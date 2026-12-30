import { useState } from "react";
import { Button, type ButtonProps } from "antd";
import { CopyOutlined } from "@ant-design/icons";
import { AGENT_PROMPT } from "./constants";
import { canCopyAgentPrompt, copyAgentPrompt } from "./copyAgentPrompt";

/**
 * Copies a prompt that lets the user's AI agent carry on with the draft open in
 * this tab. Renders nothing in browsers without WebMCP. For panels and cards
 * (AiAgentPanel.tsx renders it inside the Help menu's modal); a menu item can
 * call copyAgentPrompt directly.
 */
const CopyAgentPromptButton = (props: Omit<ButtonProps, "onClick" | "children">) => {
  // Whether the browser has WebMCP does not change while the page is open.
  const [available] = useState(canCopyAgentPrompt);
  if (!available) return null;
  return (
    <Button icon={<CopyOutlined />} {...props} onClick={() => void copyAgentPrompt()}>
      {AGENT_PROMPT.label}
    </Button>
  );
};

export default CopyAgentPromptButton;
