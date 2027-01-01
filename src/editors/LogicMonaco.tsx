import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from 'react';
import { useMonaco } from '@monaco-editor/react';
import type * as monacoNS from 'monaco-editor';
import useAppStore from '../store/store';
import useThemeName from '../hooks/useThemeName';
import { registerEditor, unregisterEditor } from '../utils/editorNavigation';
import defineEditorThemes from './editorThemes';

const MonacoEditor = lazy(() =>
  import('@monaco-editor/react').then((mod) => ({ default: mod.Editor }))
);

/**
 * The Monaco TypeScript editor for contract logic, bound to the app store:
 * configures the virtual TS compiler with the `TemplateLogic` declarations,
 * writes edits to `editorLogicTs` and surfaces compilation errors as markers.
 * Chrome-free, so both the legacy LogicEditor and the design-v2 Logic step
 * can wrap it in their own header and status bar.
 */
export default function LogicMonaco() {
  const monaco = useMonaco();
  const compilerConfigured = useRef(false);
  const editorRef = useRef<monacoNS.editor.IStandaloneCodeEditor | null>(null);

  const editorLogicTs = useAppStore((s) => s.editorLogicTs);
  const logicTs = useAppStore((s) => s.logicTs);
  const setEditorLogicTs = useAppStore((s) => s.setEditorLogicTs);
  const showLineNumbers = useAppStore((s) => s.showLineNumbers);
  const compilationErrors = useAppStore((s) => s.compilationErrors);
  const backgroundColor = useAppStore((s) => s.backgroundColor);
  const textColor = useAppStore((s) => s.textColor);

  const themeName = useThemeName();

  // Has the editor content diverged from committed logic?
  const isDirty = editorLogicTs !== logicTs;

  const configureCompiler = useCallback((monacoInstance: typeof monacoNS | null) => {
    if (!monacoInstance || compilerConfigured.current) return;
    compilerConfigured.current = true;

    monacoInstance.languages.typescript.typescriptDefaults.setCompilerOptions({
      target: monacoInstance.languages.typescript.ScriptTarget.ES2020,
      module: monacoInstance.languages.typescript.ModuleKind.ESNext,
      strict: false,
      strictNullChecks: true,
      noEmit: true,
      allowNonTsExtensions: true,
    });

    monacoInstance.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });

    monacoInstance.languages.typescript.typescriptDefaults.addExtraLib(`
      declare abstract class TemplateLogic<T> {
        abstract init(data: any): Promise<any>;
        abstract trigger(data: any, request: any, state: any): Promise<any>;
      }
    `, 'file:///node_modules/@types/accordproject/index.d.ts');
  }, []);

  const syncMarkers = useCallback(
    (monacoInstance: typeof monacoNS | null, editor?: monacoNS.editor.IStandaloneCodeEditor | null) => {
      if (!monacoInstance || !compilerConfigured.current) return;
      const model =
        editor?.getModel?.() ??
        monacoInstance.editor.getModels().find((m) => m.uri.path === '/logic.ts');
      if (!model) return;
      const markers = !isDirty
        ? (compilationErrors || []).map((e) => ({
            severity: monacoInstance.MarkerSeverity.Error,
            startLineNumber: e.line || 1,
            startColumn: e.column || 1,
            endLineNumber: e.line || 1,
            endColumn: e.column ? e.column + (e.length || 1) : 1,
            message: e.message,
          }))
        : [];
      monacoInstance.editor.setModelMarkers(model, 'logic', markers);
    },
    [compilationErrors, isDirty]
  );

  // Configure TS compiler options once Monaco is ready
  useEffect(() => {
    configureCompiler(monaco);
  }, [configureCompiler, monaco]);

  const editorOptions: monacoNS.editor.IStandaloneEditorConstructionOptions = useMemo(
    () => ({
      minimap: { enabled: false },
      wordWrap: 'on' as const,
      automaticLayout: true,
      scrollBeyondLastLine: false,
      lineNumbers: showLineNumbers ? ('on' as const) : ('off' as const),
      bracketPairColorization: { enabled: true },
      autoClosingBrackets: 'languageDefined' as const,
      quickSuggestions: { other: true, comments: false, strings: false },
      suggestOnTriggerCharacters: true,
      fixedOverflowWidgets: true,
    }),
    [showLineNumbers]
  );

  const handleChange = useCallback(
    (value: string | undefined) => {
      setEditorLogicTs(value ?? '');
    },
    [setEditorLogicTs]
  );

  const handleEditorDidMount = useCallback(
    (editor: monacoNS.editor.IStandaloneCodeEditor, monacoInstance?: typeof monacoNS) => {
      const monacoApi = monacoInstance ?? monaco;
      editorRef.current = editor;
      registerEditor('logic', editor);
      configureCompiler(monacoApi);
      syncMarkers(monacoApi, editor);
    },
    [configureCompiler, monaco, syncMarkers]
  );

  // Cleanup editor registration on unmount
  useEffect(() => {
    return () => {
      editorRef.current = null;
      unregisterEditor('logic');
    };
  }, []);

  // Sync compilation errors with Monaco markers
  useEffect(() => {
    syncMarkers(monaco, editorRef.current);
  }, [monaco, syncMarkers]);

  return (
    <div className="editorwrapper h-full w-full" style={{ position: 'relative', minHeight: 0 }}>
      <Suspense
        fallback={
          <div
            style={{
              height: '100%',
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor,
              color: textColor,
            }}
          >
            Loading editor...
          </div>
        }
      >
        <MonacoEditor
          path="logic.ts"
          language="typescript"
          height="100%"
          value={editorLogicTs}
          theme={themeName}
          options={editorOptions}
          onChange={handleChange}
          beforeMount={defineEditorThemes}
          onMount={handleEditorDidMount}
        />
      </Suspense>
    </div>
  );
}
