import { lazy, Suspense, useMemo, useCallback, useEffect, useRef, MutableRefObject } from "react";
import useAppStore from "../store/store";
import useThemeName from "../hooks/useThemeName";
import { useCodeSelection } from "../components/CodeSelectionMenu";
import type * as monacoNS from "monaco-editor";
import type { editor, IDisposable } from "monaco-editor";
import { registerAutocompletion } from "../ai-assistant/autocompletion";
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
  const { handleSelection, MenuComponent } = useCodeSelection("markdown");
  const { backgroundColor, textColor, aiConfig, showLineNumbers } = useAppStore((state) => ({
    backgroundColor: state.backgroundColor,
    textColor: state.textColor,
    aiConfig: state.aiConfig,
    showLineNumbers: state.showLineNumbers,
  }));
  const completionDisposableRef = useRef<IDisposable | null>(null);

  const themeName = useThemeName();

  const editorOptions: editor.IStandaloneEditorConstructionOptions = useMemo(() => ({
    minimap: { enabled: false },
    wordWrap: "on" as const,
    automaticLayout: true,
    scrollBeyondLastLine: false,
    lineNumbers: showLineNumbers ? 'on' : 'off',
    inlineSuggest: {
      enabled: aiConfig?.enableInlineSuggestions !== false,
      mode: "prefix",
      suppressSuggestions: false,
      fontFamily: "inherit",
      keepOnBlur: true,
    },
    suggest: {
      preview: true,
      showInlineDetails: true,
    },
    quickSuggestions: false,
    suggestOnTriggerCharacters: false,
    acceptSuggestionOnCommitCharacter: false,
    acceptSuggestionOnEnter: "off",
    tabCompletion: "off",
  }), [aiConfig?.enableInlineSuggestions, showLineNumbers]);

  const handleEditorWillMount = useCallback((monacoInstance: typeof monacoNS) => {
    defineEditorThemes(monacoInstance);
    completionDisposableRef.current?.dispose();
    completionDisposableRef.current = registerAutocompletion('markdown', monacoInstance);
  }, []);

  const handleEditorDidMount = (editorInstance: editor.IStandaloneCodeEditor) => {
    if (editorRef) {
      editorRef.current = editorInstance;
    }
    registerEditor('template', editorInstance);
    editorInstance.onDidChangeCursorSelection(() => {
      handleSelection(editorInstance);
    });

    if (onEditorReady) {
      onEditorReady(editorInstance);
    }
  };

  useEffect(() => {
    return () => {
      completionDisposableRef.current?.dispose();
      completionDisposableRef.current = null;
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
          beforeMount={handleEditorWillMount}
          onMount={handleEditorDidMount}
          onChange={handleChange}
          theme={themeName}
        />
      </Suspense>
      {MenuComponent}
    </div>
  );
}
