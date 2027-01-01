import { lazy, Suspense, useMemo, useCallback, useEffect, MutableRefObject } from "react";
import useAppStore from "../store/store";
import useThemeName from "../hooks/useThemeName";
import type { editor } from "monaco-editor";
import { registerEditor, unregisterEditor } from "../utils/editorNavigation";
import defineEditorThemes from "./editorThemes";


const MonacoEditor = lazy(() =>
  import("@monaco-editor/react").then((mod) => ({ default: mod.Editor }))
);

export default function MarkdownEditor({
  value,
  onChange,
  onEditorReady,
  editorRef,
}: {
  value: string;
  onChange?: (value: string | undefined) => void;
  onEditorReady?: (editor: editor.IStandaloneCodeEditor) => void;
  editorRef?: MutableRefObject<editor.IStandaloneCodeEditor | null>;
}) {
  const { backgroundColor, textColor, showLineNumbers } = useAppStore((state) => ({
    backgroundColor: state.backgroundColor,
    textColor: state.textColor,
    showLineNumbers: state.showLineNumbers,
  }));

  const themeName = useThemeName();

  const editorOptions: editor.IStandaloneEditorConstructionOptions = useMemo(() => ({
    minimap: { enabled: false },
    wordWrap: "on" as const,
    automaticLayout: true,
    scrollBeyondLastLine: false,
    lineNumbers: showLineNumbers ? 'on' : 'off',
    suggest: {
      preview: true,
      showInlineDetails: true,
    },
    quickSuggestions: false,
    suggestOnTriggerCharacters: false,
    acceptSuggestionOnCommitCharacter: false,
    acceptSuggestionOnEnter: "off",
    tabCompletion: "off",
  }), [showLineNumbers]);

  const handleEditorDidMount = (editorInstance: editor.IStandaloneCodeEditor) => {
    if (editorRef) {
      editorRef.current = editorInstance;
    }
    registerEditor('template', editorInstance);

    if (onEditorReady) {
      onEditorReady(editorInstance);
    }
  };

  useEffect(() => {
    return () => {
      unregisterEditor('template');
    };
  }, []);

  const handleChange = useCallback(
    (val: string | undefined) => {
      if (onChange) onChange(val);
    },
    [onChange]
  );

  return (
    <div className="editorwrapper h-full w-full">
      <Suspense
        fallback={
          <div
            style={{
              height: "100%",
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor,
              color: textColor,
            }}
          >
            Loading Editor...
          </div>
        }
      >
        <MonacoEditor
          options={editorOptions}
          language="markdown"
          height="100%"
          value={value}
          beforeMount={defineEditorThemes}
          onMount={handleEditorDidMount}
          onChange={handleChange}
          theme={themeName}
        />
      </Suspense>
    </div>
  );
}
