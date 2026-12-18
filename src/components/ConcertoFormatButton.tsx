import { Button, message } from "antd";
import { MdFormatAlignLeft } from "react-icons/md";
import useAppStore from "../store/store";
import { formatConcertoModel } from "../utils/formatConcertoModel";

interface ConcertoFormatButtonProps {
  disabled?: boolean;
}

const ConcertoFormatButton = ({ disabled = false }: ConcertoFormatButtonProps) => {
  const { editorModelCto, setEditorModelCto, setModelCto, textColor } = useAppStore((state) => ({
    editorModelCto: state.editorModelCto,
    textColor: state.textColor,
    setEditorModelCto: state.setEditorModelCto,
    setModelCto: state.setModelCto,
  }));

  const handleFormat = async () => {
    try {
      const formatted = formatConcertoModel(editorModelCto);
      setEditorModelCto(formatted);
      await setModelCto(formatted);
    } catch {
      void message.error("Fix Concerto syntax errors before formatting.");
    }
  };

  const isDisabled = disabled || !editorModelCto.trim();

  return (
    <Button
      type="text"
      size="small"
      icon={<MdFormatAlignLeft size={16} />}
      style={isDisabled ? undefined : { color: textColor }}
      onClick={() => void handleFormat()}
      disabled={isDisabled}
      title="Format Concerto"
      aria-label="Format Concerto"
    />
  );
};

export default ConcertoFormatButton;