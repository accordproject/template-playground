import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react-dom/test-utils';
import { render, fireEvent } from '@testing-library/react';
import type * as monacoNS from 'monaco-editor';
import LogicMonaco from '../../editors/LogicMonaco';
import useAppStore from '../../store/store';

const mockSetModelMarkers = vi.fn();
const mockGetModels = vi.fn<[], unknown[]>(() => []);

const createMockMonaco = () => ({
  editor: {
    getModels: mockGetModels,
    setModelMarkers: mockSetModelMarkers,
  },
  MarkerSeverity: { Error: 8 },
  languages: {
    typescript: {
      ScriptTarget: { ES2020: 7 },
      ModuleKind: { ESNext: 99 },
      typescriptDefaults: {
        setCompilerOptions: vi.fn(),
        setDiagnosticsOptions: vi.fn(),
        addExtraLib: vi.fn(),
      },
    },
  },
});

let currentMonaco: ReturnType<typeof createMockMonaco> | null = createMockMonaco();
const mockModel = { uri: { path: '/logic.ts' } };
const mockEditor = {
  getModel: vi.fn(() => mockModel),
};

vi.mock('../../hooks/useThemeName', () => ({
  default: () => 'lightTheme',
}));

vi.mock('../../utils/editorNavigation', () => ({
  registerEditor: vi.fn(),
  unregisterEditor: vi.fn(),
}));

vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => currentMonaco,
  Editor: ({
    onMount,
  }: {
    onMount?: (
      editor: monacoNS.editor.IStandaloneCodeEditor,
      monacoInstance: typeof monacoNS
    ) => void;
  }) => (
    <button
      type="button"
      data-testid="logic-monaco"
      onClick={() => {
        mockGetModels.mockReturnValue([mockModel]);
        onMount?.(
          mockEditor as unknown as monacoNS.editor.IStandaloneCodeEditor,
          (currentMonaco ?? createMockMonaco()) as unknown as typeof monacoNS
        );
      }}
    />
  ),
}));

describe('LogicMonaco', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentMonaco = createMockMonaco();
    mockGetModels.mockReturnValue([]);
    useAppStore.setState({
      editorLogicTs: 'const broken = ;',
      logicTs: 'const broken = ;',
      compilationErrors: [],
      showLineNumbers: true,
      backgroundColor: '#ffffff',
      textColor: '#121212',
    });
  });

  it('applies pre-existing compilation error markers when the editor mounts lazily', async () => {
    useAppStore.setState({
      compilationErrors: [{ message: 'Expression expected', line: 1, column: 16, length: 1 }],
    });

    const { findByTestId } = render(<LogicMonaco />);
    const editorButton = await findByTestId('logic-monaco');
    expect(mockSetModelMarkers).not.toHaveBeenCalled();

    fireEvent.click(editorButton);

    expect(mockSetModelMarkers).toHaveBeenCalledWith(mockModel, 'logic', [
      {
        severity: 8,
        startLineNumber: 1,
        startColumn: 16,
        endLineNumber: 1,
        endColumn: 17,
        message: 'Expression expected',
      },
    ]);
  });

  it('applies pre-existing markers on mount even when useMonaco was null before mount', async () => {
    currentMonaco = null;
    useAppStore.setState({
      compilationErrors: [{ message: 'Cannot find name x', line: 3, column: 5, length: 1 }],
    });

    const { findByTestId } = render(<LogicMonaco />);
    const editorButton = await findByTestId('logic-monaco');
    expect(mockSetModelMarkers).not.toHaveBeenCalled();

    fireEvent.click(editorButton);

    expect(mockSetModelMarkers).toHaveBeenCalledWith(mockModel, 'logic', [
      {
        severity: 8,
        startLineNumber: 3,
        startColumn: 5,
        endLineNumber: 3,
        endColumn: 6,
        message: 'Cannot find name x',
      },
    ]);
  });

  it('does not apply stale error markers on mount when editor contents are dirty', async () => {
    useAppStore.setState({
      editorLogicTs: 'const edited = 1;',
      logicTs: 'const broken = ;',
      compilationErrors: [{ message: 'Expression expected', line: 1, column: 16, length: 1 }],
    });

    const { findByTestId } = render(<LogicMonaco />);
    fireEvent.click(await findByTestId('logic-monaco'));

    expect(mockSetModelMarkers).toHaveBeenCalledWith(mockModel, 'logic', []);
  });

  it('updates markers when compilationErrors changes after mount', async () => {
    const { findByTestId } = render(<LogicMonaco />);
    fireEvent.click(await findByTestId('logic-monaco'));
    mockSetModelMarkers.mockClear();

    act(() => {
      useAppStore.setState({
        compilationErrors: [{ message: 'Type error', line: 2, column: 4, length: 3 }],
      });
    });

    expect(mockSetModelMarkers).toHaveBeenCalledWith(mockModel, 'logic', [
      {
        severity: 8,
        startLineNumber: 2,
        startColumn: 4,
        endLineNumber: 2,
        endColumn: 7,
        message: 'Type error',
      },
    ]);
  });
});
