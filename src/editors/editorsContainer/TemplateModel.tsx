import ConcertoEditor from "../ConcertoEditor";
import useAppStore from "../../store/store";

function TemplateModel({ path }: { path?: string }) {
  const editorModelCto = useAppStore((state) => state.editorModelCto);
  const setEditorModelCto = useAppStore((state) => state.setEditorModelCto);
  const setModelCto = useAppStore((state) => state.setModelCto);

  const handleChange = (value: string | undefined) => {
    if (value !== undefined) {
      setEditorModelCto(value);
      void setModelCto(value);
    }
  };

  return (
    <ConcertoEditor key={path} path={path} value={editorModelCto} onChange={handleChange} />
  );
}

export default TemplateModel;
