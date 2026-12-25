import { Button } from "antd";
import { MdFormatAlignLeft } from "react-icons/md";
import useAppStore from "../store/store";

interface JsonFormatButtonProps {
  onFormat: () => void;
  disabled?: boolean;
}

/**
 * Theme-aware Format JSON button for the classic Data (JSON) panel header.
 */
const JsonFormatButton = ({ onFormat, disabled = false }: JsonFormatButtonProps) => {
  const textColor = useAppStore((state) => state.textColor);

  return (
    <Button
      type="text"
      size="small"
      onClick={onFormat}
      disabled={disabled}
      title="Format JSON"
      aria-label="Format JSON"
      icon={<MdFormatAlignLeft size={16} />}
      style={{ color: textColor }}
    />
  );
};

export default JsonFormatButton;
