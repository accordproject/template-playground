import {
  lazy,
  Suspense,
  useMemo,
  useCallback,
  useEffect,
  useRef,
  MutableRefObject,
} from "react";
import useAppStore from "../store/store";
import useThemeName from "../hooks/useThemeName";
import { useMonaco } from "@monaco-editor/react";
import { useCodeSelection } from "../components/CodeSelectionMenu";
import type { editor } from "monaco-editor";
import { registerAutocompletion } from "../ai-assistant/autocompletion";
import { registerEditor, unregisterEditor } from "../utils/editorNavigation";
import { useMarkdownEditorContext } from "../contexts/MarkdownEditorContext";
import { getFormattingState } from "../utils/markdownFormattingState";
import { getInclusiveLineRangeFromSelection } from "../utils/markdownEditorUtils";

const UNAVAILABLE_FORMATTING_STATE = {
  heading1: "unavailable",
  heading2: "unavailable",
  heading3: "unavailable",
  unorderedList: "unavailable",
  orderedList: "unavailable",
} as const;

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
  const { setFormattingState } = useMarkdownEditorContext();
  const editorListenerCleanup = useRef<(() => void) | null>(null);
  const { backgroundColor, textColor, aiConfig, showLineNumbers } = useAppStore((state) => ({
    backgroundColor: state.backgroundColor,
    textColor: state.textColor,
    aiConfig: state.aiConfig,
    showLineNumbers: state.showLineNumbers,
  }));
  const monaco = useMonaco();

  const themeName = useThemeName();

  useEffect(() => {
    if (monaco) {
      const defineTheme = (name: string, base: "vs" | "vs-dark") => {
        monaco.editor.defineTheme(name, {
          base,
          inherit: true,
          rules: [],
          colors: {
            "editor.background": backgroundColor,
            "editor.foreground": textColor,
            "editor.lineHighlightBorder": "#EDE8DC",
            "editorGhostText.foreground": "#9c9a9a"
          },
        });
      };

      defineTheme("lightTheme", "vs");
      defineTheme("darkTheme", "vs-dark");

      monaco.editor.setTheme(themeName);
    }
  }, [monaco, backgroundColor, textColor, themeName]);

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

  const handleEditorDidMount = (editorInstance: editor.IStandaloneCodeEditor) => {
    editorListenerCleanup.current?.();
    editorListenerCleanup.current = null;

    if (editorRef) {
      editorRef.current = editorInstance;
    }
    registerEditor('template', editorInstance);

    const updateFormattingState = () => {
      const model = editorInstance.getModel();
      const selection = editorInstance.getSelection();
      if (!model || !selection) {
        setFormattingState(UNAVAILABLE_FORMATTING_STATE);
        return;
      }

      const selectedLines = getInclusiveLineRangeFromSelection(selection);
      setFormattingState(getFormattingState(model.getValue(), selectedLines));
    };

    let updateScheduled = false;
    let disposed = false;
    const scheduleFormattingStateUpdate = () => {
      if (updateScheduled || disposed) return;
      updateScheduled = true;
      queueMicrotask(() => {
        updateScheduled = false;
        if (!disposed) updateFormattingState();
      });
    };

    const listeners = [
      editorInstance.onDidChangeCursorSelection(() => {
        handleSelection(editorInstance);
        scheduleFormattingStateUpdate();
      }),
      editorInstance.onDidChangeModelContent(scheduleFormattingStateUpdate),
      editorInstance.onDidChangeModel(scheduleFormattingStateUpdate),
    ];
    editorListenerCleanup.current = () => {
      disposed = true;
      listeners.forEach((listener) => listener.dispose());
    };
    updateFormattingState();

    if (monaco) {
      registerAutocompletion('markdown', monaco);
    }

    if (onEditorReady) {
      onEditorReady(editorInstance);
    }
  };

  useEffect(() => {
    return () => {
      editorListenerCleanup.current?.();
      editorListenerCleanup.current = null;
      setFormattingState(UNAVAILABLE_FORMATTING_STATE);
      unregisterEditor('template');
    };
  }, [setFormattingState]);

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
          onMount={handleEditorDidMount}
          onChange={handleChange}
          theme={themeName}
        />
      </Suspense>
      {MenuComponent}
    </div>
  );
}
