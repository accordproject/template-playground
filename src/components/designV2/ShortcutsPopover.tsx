import { useState } from "react";
import { Button, Col, Popover, Row, Space, Tag, Typography } from "antd";
import { STEPS } from "../../types/designV2.types";
import { SHORTCUTS } from "./constants";
import { isMac } from "./useDesignV2Shortcuts";

/** Header button that lists the keyboard shortcuts, so they can be found. */
const ShortcutsPopover = () => {
  const [open, setOpen] = useState(false);
  const mac = isMac();

  const content = (
    <Space direction="vertical" size={8}>
      {SHORTCUTS.list(mac ? SHORTCUTS.macModifier : SHORTCUTS.modifier, STEPS.length).map(({ label, keys }) => (
        <Row key={label} justify="space-between" align="middle" gutter={16} wrap={false}>
          <Col>
            <Typography.Text>{label}</Typography.Text>
          </Col>
          <Col>
            <Space size={4}>
              {keys.map((key) => (
                <Tag key={key} style={{ marginInlineEnd: 0 }}>
                  {key}
                </Tag>
              ))}
            </Space>
          </Col>
        </Row>
      ))}
      {mac && <Typography.Text type="secondary">{SHORTCUTS.macNote}</Typography.Text>}
    </Space>
  );

  return (
    <Popover
      title={SHORTCUTS.title}
      content={content}
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={setOpen}
    >
      <Button
        className="nd-shortcuts-button"
        type="text"
        size="small"
        aria-expanded={open}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        {SHORTCUTS.button}
      </Button>
    </Popover>
  );
};

export default ShortcutsPopover;
