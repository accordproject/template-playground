import { Alert, Button, Space, Typography, message } from "antd";
import { dismissAgentChange, undoAgentChange, useAgentChangeStore } from "../../webmcp/agentChange";
import { AGENT_CHANGE } from "./constants";

/** "the text and the model", "the text, the model and the data". */
const listFields = (names: string[]): string =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * Shown after the user's agent applies a change through WebMCP
 * (playground_apply_draft): says which parts of the template it changed and
 * offers Undo. It disappears once the user edits the template, since Undo
 * would then discard their edit.
 *
 * A polite status region that never takes focus, like DesignV2Notice, so it
 * does not interrupt someone typing.
 */
const AgentChangeNotice = () => {
  const change = useAgentChangeStore((s) => s.change);
  if (!change) return null;

  const undo = () => {
    if (undoAgentChange()) void message.success(AGENT_CHANGE.undone);
    else void message.info(AGENT_CHANGE.undoUnavailable);
  };

  return (
    <section className="nd-notice" aria-label={AGENT_CHANGE.label}>
      <Alert
        banner
        type="info"
        role="status"
        message={
          <Typography.Text>
            <Typography.Text strong>{AGENT_CHANGE.title}</Typography.Text>
            {`: ${listFields(change.fields.map((field) => AGENT_CHANGE.fields[field]))}.`}
          </Typography.Text>
        }
        action={
          <Space wrap>
            <Button size="small" onClick={undo}>
              {AGENT_CHANGE.undo}
            </Button>
            <Button size="small" type="primary" onClick={dismissAgentChange}>
              {AGENT_CHANGE.dismiss}
            </Button>
          </Space>
        }
      />
    </section>
  );
};

export default AgentChangeNotice;
