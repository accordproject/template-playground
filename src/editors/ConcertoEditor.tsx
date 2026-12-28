import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, MutableRefObject } from "react";
import * as monaco from "monaco-editor";
import useAppStore from "../store/store";
import useThemeName from "../hooks/useThemeName";
import { useCodeSelection } from "../components/CodeSelectionMenu";
import { registerAutocompletion } from "../ai-assistant/autocompletion";
import { registerEditor, unregisterEditor } from "../utils/editorNavigation";
import defineEditorThemes from "./editorThemes";
import { concertoMarkers, isConcertoError } from "./concertoMarkers";

const MonacoEditor = lazy(() =>
  import("@monaco-editor/react").then((mod) => ({ default: mod.Editor }))
);

const concertoKeywords = [
  "map",
  "concept",
  "from",
  "optional",
  "default",
  "range",
  "regex",
  "length",
  "abstract",
  "namespace",
  "import",
  "enum",
  "scalar",
  "extends",
  "default",
  "participant",
  "asset",
  "o",
  "identified by",
  "transaction",
  "event",
];

const concertoTypes = [
  "String",
  "Integer",
  "Double",
  "DateTime",
  "Long",
  "Boolean",
];

const handleEditorWillMount = (monacoInstance: typeof monaco) => {
  defineEditorThemes(monacoInstance);

  monacoInstance.languages.register({
    id: "concerto",
    extensions: [".cto"],
    aliases: ["Concerto", "concerto"],
    mimetypes: ["application/vnd.accordproject.concerto"],
  });

  monacoInstance.languages.setLanguageConfiguration("concerto", {
    brackets: [
      ["{", "}"],
      ["[", "]"],
      ["(", ")"],
    ],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: "\"", close: "\"" },
    ],
    surroundingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: "\"", close: "\"" },
    ],
  });

  monacoInstance.languages.setMonarchTokensProvider("concerto", {
    keywords: concertoKeywords,
    typeKeywords: concertoTypes,
    operators: ["=", "{", "}", "@", '"'],
    symbols: /[=}{@"]+/,
    escapes: /\\(?:[btnfru"'\\]|\\u[0-9A-Fa-f]{4})/,
    tokenizer: {
      root: [
        { include: "@whitespace" },
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              "@keywords": "keyword",
              "@typeKeywords": "type",
              "@default": "identifier",
            },
          },
        ],
        [/"([^"\\]|\\.)*$/, "string.invalid"], // non-terminated string
        [/"/, "string", "@string"],
      ],
      string: [
        [/[^\\"]+/, "string"],
        [/@escapes/, "string.escape"],
        [/\\./, "string.escape.invalid"],
        [/"/, "string", "@pop"],
      ],
      whitespace: [
        [/\s+/, "white"],
        [/(\/\/.*)/, "comment"],
      ],
    },
  });

  if (monacoInstance) {
    registerAutocompletion('concerto', monacoInstance);
  }
};

interface ConcertoEditorProps {
  value: string;
  onChange?: (value: string | undefined) => void;
  editorRef?: MutableRefObject<monaco.editor.IStandaloneCodeEditor | null>;
}

export default function ConcertoEditor({
  value,
  onChange,
  editorRef,
}: ConcertoEditorProps) {
  const { handleSelection, MenuComponent } = useCodeSelection("concerto");
  const internalEditorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoApiRef = useRef<typeof monaco | null>(null);
  const { error, aiConfig, showLineNumbers, backgroundColor, textColor } = useAppStore((state) => ({
    error: state.error,
    aiConfig: state.aiConfig,
    showLineNumbers: state.showLineNumbers,
    backgroundColor: state.backgroundColor,
    textColor: state.textColor,
  }));
  const ctoErr = isConcertoError(error) ? error : undefined;

  const themeName = useThemeName();

  const options: monaco.editor.IStandaloneEditorConstructionOptions = useMemo(() => ({
    minimap: { enabled: false },
    wordWrap: "on",
    automaticLayout: true,
    scrollBeyondLastLine: false,
    lineNumbers: showLineNumbers ? 'on' : 'off',
    autoClosingBrackets: "languageDefined",
    autoSurround: "languageDefined",
    bracketPairColorization: { enabled: true },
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

  /*
   * Markers go on this editor's own model, never on the first model in
   * Monaco's global registry: other editors (JSON, logic) can mount first,
   * and the store can already hold a model error when this editor mounts.
   */
  const applyMarkers = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor, api: typeof monaco) => {
      const model = editor.getModel();
      if (!model) return;
      api.editor.setModelMarkers(model, "concerto", concertoMarkers(ctoErr, api.MarkerSeverity.Error));
    },
    [ctoErr]
  );

  const handleEditorDidMount = (editor: monaco.editor.IStandaloneCodeEditor, api: typeof monaco) => {
    internalEditorRef.current = editor;
    monacoApiRef.current = api;
    if (editorRef) {
      editorRef.current = editor;
    }
    registerEditor('concerto', editor);
    editor.onDidChangeCursorSelection(() => {
      handleSelection(editor);
    });
    applyMarkers(editor, api);
  };

  useEffect(() => {
    return () => {
      unregisterEditor('concerto');
    };
  }, []);

  const handleChange = useCallback(
    (val: string | undefined) => {
      if (onChange) onChange(val);
    },
    [onChange]
  );

  // Keep the markers in step with the store's error once the editor is mounted.
  useEffect(() => {
    const editor = internalEditorRef.current;
    const api = monacoApiRef.current;
    if (editor && api) applyMarkers(editor, api);
  }, [applyMarkers]);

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
          options={options}
          language="concerto"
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
