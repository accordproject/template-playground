import type { RefObject } from "react";
import { Divider, Modal, Space, Typography } from "antd";
import useDesignV2Store from "../../store/designV2Store";
import CopyAgentPromptButton from "./CopyAgentPromptButton";
import { canCopyAgentPrompt } from "./copyAgentPrompt";
import { AI_AGENT_PANEL, URLS } from "./constants";

const externalLink = (label: string, href: string) => (
  <Typography.Link href={href} target="_blank" rel="noopener noreferrer">
    {label}
  </Typography.Link>
);

/**
 * Single entry point explaining how to work with Accord Project templates using
 * the user's own AI agent (RFC #1108 B & C). Opened from the Help menu in
 * Header.tsx and from the hero note on the welcome screen.
 *
 * Sections appear in the order agreed in #1387:
 * 1. In this tab (WebMCP prompt button, hidden without WebMCP or on welcome)
 * 2. On your computer (short pointer to Deploy's "Open in an editor" card)
 * 3. Teach your agent Accord Project (skills repo and copyable install command)
 * 4. In production (APAP repo and MCP server docs)
 */
interface AiAgentPanelProps {
  /** Help trigger button; receives focus after closing when opened from the Help menu. */
  helpButtonRef?: RefObject<HTMLElement>;
}

const AiAgentPanel = ({ helpButtonRef }: AiAgentPanelProps) => {
  const open = useDesignV2Store((s) => s.aiAgentPanelOpen);
  const setOpen = useDesignV2Store((s) => s.setAiAgentPanelOpen);
  const view = useDesignV2Store((s) => s.view);
  const showInThisTab = view !== "welcome" && canCopyAgentPrompt();

  const handleAfterClose = () => {
    const { aiAgentPanelOpen, aiAgentPanelOpener } = useDesignV2Store.getState();
    if (aiAgentPanelOpen) return;
    if (aiAgentPanelOpener === "help") {
      helpButtonRef?.current?.focus();
    }
    if (aiAgentPanelOpener !== null) {
      setOpen(false, null);
    }
  };

  return (
    <Modal
      open={open}
      title={AI_AGENT_PANEL.title}
      onCancel={() => setOpen(false)}
      afterClose={handleAfterClose}
      footer={null}
      width={560}
      destroyOnClose
    >
      <Space direction="vertical" size={0} style={{ width: "100%" }}>
        {showInThisTab && (
          <>
            <section aria-labelledby="nd-agent-in-this-tab">
              <Space direction="vertical" size={8} style={{ width: "100%" }}>
                <Typography.Title level={5} id="nd-agent-in-this-tab" style={{ margin: 0 }}>
                  {AI_AGENT_PANEL.inThisTab.heading}
                </Typography.Title>
                <Typography.Text type="secondary">
                  {AI_AGENT_PANEL.inThisTab.description}
                </Typography.Text>
                <div>
                  <CopyAgentPromptButton />
                </div>
              </Space>
            </section>
            <Divider style={{ margin: "16px 0" }} />
          </>
        )}

        <section aria-labelledby="nd-agent-on-computer">
          <Space direction="vertical" size={4} style={{ width: "100%" }}>
            <Typography.Title level={5} id="nd-agent-on-computer" style={{ margin: 0 }}>
              {AI_AGENT_PANEL.onYourComputer.heading}
            </Typography.Title>
            <Typography.Text type="secondary">
              {AI_AGENT_PANEL.onYourComputer.description}
            </Typography.Text>
          </Space>
        </section>

        <Divider style={{ margin: "16px 0" }} />

        <section aria-labelledby="nd-agent-skills">
          <Space direction="vertical" size={8} style={{ width: "100%" }}>
            <Typography.Title level={5} id="nd-agent-skills" style={{ margin: 0 }}>
              {AI_AGENT_PANEL.skills.heading}
            </Typography.Title>
            <Typography.Text type="secondary">
              {AI_AGENT_PANEL.skills.description}
            </Typography.Text>
            <Typography.Text
              code
              copyable={{
                text: AI_AGENT_PANEL.skills.command,
                tooltips: [AI_AGENT_PANEL.skills.copyLabel, AI_AGENT_PANEL.skills.copied],
              }}
            >
              {AI_AGENT_PANEL.skills.command}
            </Typography.Text>
            {externalLink(AI_AGENT_PANEL.skills.linkLabel, URLS.skills)}
          </Space>
        </section>

        <Divider style={{ margin: "16px 0" }} />

        <section aria-labelledby="nd-agent-production">
          <Space direction="vertical" size={8} style={{ width: "100%" }}>
            <Typography.Title level={5} id="nd-agent-production" style={{ margin: 0 }}>
              {AI_AGENT_PANEL.inProduction.heading}
            </Typography.Title>
            <Typography.Text type="secondary">
              {AI_AGENT_PANEL.inProduction.description}
            </Typography.Text>
            <Space size={16} wrap>
              {externalLink(AI_AGENT_PANEL.inProduction.repoLinkLabel, URLS.apap)}
              {externalLink(AI_AGENT_PANEL.inProduction.mcpDocsLinkLabel, URLS.apapMcp)}
            </Space>
          </Space>
        </section>
      </Space>
    </Modal>
  );
};

export default AiAgentPanel;
