import { useState } from "react";
import { Button, message } from "antd";
import { ShareAltOutlined } from "@ant-design/icons";
import useAppStore from "../store/store";
import { pendingLogic } from "../editors/logicSource";

const UseShare = () => {
  const generateShareableLink = useAppStore(
    (state) => state.generateShareableLink
  );
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      const { agreementHtml, editorLogicTs, error } = useAppStore.getState();
      const logicTs = pendingLogic(editorLogicTs) ?? "";
      const link = generateShareableLink({
        agreementHtml: error ? undefined : agreementHtml,
        logicTs,
      });
      await navigator.clipboard.writeText(link);
      setCopied(true);
      void message.success("Link copied to clipboard!");
      setTimeout(() => setCopied(false), 3000);
    } catch (error) {
      void message.error("Failed to copy link");
      console.error("Clipboard error:", error);
    }
  };

  return (
    <div className="share-element">
      <Button icon={<ShareAltOutlined />} onClick={() => void handleCopy()}>
        {copied ? "Copied!" : "Share"}
      </Button>
    </div>
  );
};

export default UseShare;