import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import { message } from 'antd';
import '@testing-library/jest-dom';
import { ModelDataView } from '../../../components/designV2/ModelDataView';
import { TextView } from '../../../components/designV2/TextView';
import { LogicView } from '../../../components/designV2/LogicView';
import { FILE_RESET, LOGIC, MODEL_DATA, TEXT } from '../../../components/designV2/constants';
import useAppStore from '../../../store/store';
import useDesignV2Store from '../../../store/designV2Store';
import * as latePayment from '../../../samples/latePaymentPenalty';
import * as helloworld from '../../../samples/helloworld';

/* Monaco is replaced by a plain div: the reset actions and their wiring to the store are under test. */
vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: ({ language }: { language: string }) => <div data-testid={`monaco-${language}`} />,
}));

type AppState = ReturnType<typeof useAppStore.getState>;

/*
 * The real setters start a debounced rebuild or a compile. These write what
 * those write, so the views update as they would.
 */
const setters = {
  setEditorValue: vi.fn((editorValue: string) => useAppStore.setState({ editorValue })),
  setTemplateMarkdown: vi.fn((templateMarkdown: string) => {
    useAppStore.setState({ templateMarkdown });
    return Promise.resolve();
  }),
  setEditorModelCto: vi.fn((editorModelCto: string) => useAppStore.setState({ editorModelCto })),
  setModelCto: vi.fn((modelCto: string) => {
    useAppStore.setState({ modelCto });
    return Promise.resolve();
  }),
  setEditorAgreementData: vi.fn((editorAgreementData: string) => useAppStore.setState({ editorAgreementData })),
  setData: vi.fn((data: string) => {
    useAppStore.setState({ data });
    return Promise.resolve();
  }),
  setLogicTs: vi.fn((logicTs: string) => {
    useAppStore.setState({ logicTs, editorLogicTs: logicTs });
    return Promise.resolve();
  }),
};

const sampleSources = {
  editorValue: latePayment.TEMPLATE,
  editorModelCto: latePayment.MODEL,
  editorAgreementData: JSON.stringify(latePayment.DATA, null, 2),
  editorLogicTs: latePayment.LOGIC,
};
type SourceKey = keyof typeof sampleSources;

const imported = {
  importedTemplateMarkdown: 'Imported {{name}}',
  importedModelCto: 'namespace org.acme.imported@1.0.0\nconcept Imported { o String name }',
  importedData: '{ "name": "Ana" }',
  importedLogicTs: 'class ImportedLogic {}',
};

/** Loads the store as a template whose files are all as the given ones. */
const load = (sources: typeof sampleSources, extra: Partial<AppState> = {}) =>
  useAppStore.setState({
    sampleName: latePayment.NAME,
    importedData: null,
    importedTemplateMarkdown: null,
    importedModelCto: null,
    importedLogicTs: null,
    templateMarkdown: sources.editorValue,
    modelCto: sources.editorModelCto,
    data: sources.editorAgreementData,
    logicTs: sources.editorLogicTs,
    compiledModelCto: sources.editorModelCto,
    compiledLogicJs: 'js',
    compilationErrors: [],
    isCompiling: false,
    error: undefined,
    ...sources,
    ...extra,
  });

const FILES: {
  file: string;
  key: SourceKey;
  importedKey: keyof typeof imported;
  view: () => JSX.Element;
  /** The pane holding the reset button, where the view has more than one. */
  region?: string;
  setter: keyof typeof setters;
}[] = [
  {
    file: MODEL_DATA.model.file,
    key: 'editorModelCto',
    importedKey: 'importedModelCto',
    view: () => <ModelDataView />,
    region: MODEL_DATA.model.paneLabel,
    setter: 'setModelCto',
  },
  {
    file: MODEL_DATA.data.file,
    key: 'editorAgreementData',
    importedKey: 'importedData',
    view: () => <ModelDataView />,
    region: MODEL_DATA.data.paneLabel,
    setter: 'setData',
  },
  {
    file: TEXT.file,
    key: 'editorValue',
    importedKey: 'importedTemplateMarkdown',
    view: () => <TextView />,
    region: TEXT.paneLabel,
    setter: 'setTemplateMarkdown',
  },
  {
    file: LOGIC.file,
    key: 'editorLogicTs',
    importedKey: 'importedLogicTs',
    view: () => <LogicView />,
    setter: 'setLogicTs',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(message, 'success').mockImplementation(vi.fn());
  useDesignV2Store.setState({ modelDataPanes: { model: true, data: true }, helpRailOpen: false, previewOpen: false });
  useAppStore.setState(setters);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(FILES)('"reset" of $file', ({ file, key, importedKey, view, region, setter }) => {
  const button = () => {
    const scope = region ? within(screen.getByRole('region', { name: region })) : screen;
    return scope.getByRole('button', { name: FILE_RESET.label });
  };

  it('is disabled while the file is as the sample has it', () => {
    load(sampleSources);
    render(view());
    expect(button()).toBeDisabled();
  });

  it('restores this file from the sample and leaves the other files alone', () => {
    const edited = {
      editorValue: 'edited text',
      editorModelCto: 'edited model',
      editorAgreementData: '{ "edited": true }',
      editorLogicTs: 'edited logic',
    };
    load(edited);
    render(view());
    expect(button()).toHaveAttribute('title', FILE_RESET.title(file, latePayment.NAME));
    fireEvent.click(button());

    expect(setters[setter]).toHaveBeenCalledWith(sampleSources[key]);
    const state = useAppStore.getState();
    for (const other of Object.keys(sampleSources) as SourceKey[]) {
      expect(state[other]).toBe(other === key ? sampleSources[key] : edited[other]);
    }
    expect(message.success).toHaveBeenCalledWith(FILE_RESET.done(file, latePayment.NAME));
    expect(button()).toBeDisabled();
  });

  it('on an imported template restores what was imported, not a bundled sample of the same name', () => {
    load({ ...sampleSources, [key]: 'edited' }, imported);
    render(view());
    expect(button()).toHaveAttribute('title', FILE_RESET.title(file));
    fireEvent.click(button());

    expect(setters[setter]).toHaveBeenCalledWith(imported[importedKey]);
    expect(useAppStore.getState()[key]).toBe(imported[importedKey]);
    expect(message.success).toHaveBeenCalledWith(FILE_RESET.done(file));
    expect(button()).toBeDisabled();
  });

  it('does not count line endings or a byte order mark as a change', () => {
    load(
      { ...sampleSources, [key]: 'one\ntwo\n' },
      { ...imported, [importedKey]: '\uFEFFone\r\ntwo\r\n' }
    );
    render(view());
    expect(button()).toBeDisabled();
  });

  it('is disabled when there is nothing to reset to', () => {
    load(sampleSources, { sampleName: 'No such sample', [key]: 'edited' });
    render(view());
    expect(button()).toBeDisabled();
    expect(button()).not.toHaveAttribute('title');
  });

  it('follows the template when another one is loaded', () => {
    load({ ...sampleSources, [key]: 'edited' });
    render(view());
    expect(button()).toBeEnabled();
    act(() => void load({ ...sampleSources, [key]: imported[importedKey] }, imported));
    expect(button()).toBeDisabled();
  });
});

describe('"reset" on the Logic step', () => {
  const button = () => screen.getByRole('button', { name: FILE_RESET.label });
  const editor = () => screen.queryByTestId('monaco-typescript');
  /** helloworld ships without logic. */
  const withoutLogic = (editorLogicTs: string) =>
    load({ ...sampleSources, editorLogicTs }, { sampleName: helloworld.NAME });

  it('asks before emptying logic.ts on a template without logic, then returns to the empty card', async () => {
    withoutLogic('class Mine {}');
    render(<LogicView />);
    expect(await screen.findByTestId('monaco-typescript')).toBeInTheDocument();

    fireEvent.click(button());
    expect(await screen.findByText(LOGIC.resetConfirm.title)).toBeInTheDocument();
    expect(setters.setLogicTs).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: LOGIC.resetConfirm.ok }));
    expect(setters.setLogicTs).toHaveBeenCalledWith('');
    await waitFor(() => expect(screen.getByText(LOGIC.empty.title)).toBeInTheDocument());
    expect(editor()).not.toBeInTheDocument();
    expect(button()).toBeDisabled();
  });

  it('keeps the logic when the question is declined', async () => {
    withoutLogic('class Mine {}');
    render(<LogicView />);
    fireEvent.click(button());
    fireEvent.click(await screen.findByRole('button', { name: LOGIC.resetConfirm.cancel }));

    expect(setters.setLogicTs).not.toHaveBeenCalled();
    expect(useAppStore.getState().editorLogicTs).toBe('class Mine {}');
    expect(screen.queryByText(LOGIC.empty.title)).not.toBeInTheDocument();
  });

  it('puts focus on Keep, so Enter does not remove the logic', async () => {
    withoutLogic('class Mine {}');
    render(<LogicView />);
    fireEvent.click(button());

    const keep = await screen.findByRole('button', { name: LOGIC.resetConfirm.cancel });
    await waitFor(() => expect(keep).toHaveFocus());
    expect(screen.getByRole('button', { name: LOGIC.resetConfirm.ok })).not.toHaveFocus();
  });

  it('moves focus to "Start from boilerplate" once the logic is removed', async () => {
    withoutLogic('class Mine {}');
    render(<LogicView />);
    fireEvent.click(button());
    fireEvent.click(await screen.findByRole('button', { name: LOGIC.resetConfirm.ok }));

    const start = await screen.findByRole('button', { name: LOGIC.empty.start });
    await waitFor(() => expect(start).toHaveFocus());
  });

  it('does not take focus when the question is declined', async () => {
    withoutLogic('class Mine {}');
    render(<LogicView />);
    fireEvent.click(button());
    fireEvent.click(await screen.findByRole('button', { name: LOGIC.resetConfirm.cancel }));

    await waitFor(() => expect(screen.queryByText(LOGIC.resetConfirm.title)).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: LOGIC.empty.start })).not.toBeInTheDocument();
  });

  it('does not ask when only blank lines would go', () => {
    withoutLogic('class Mine {}');
    render(<LogicView />);
    act(() => void useAppStore.setState({ editorLogicTs: '\n\n' }));
    fireEvent.click(button());

    expect(screen.queryByText(LOGIC.resetConfirm.title)).not.toBeInTheDocument();
    expect(setters.setLogicTs).toHaveBeenCalledWith('');
    expect(screen.getByText(LOGIC.empty.title)).toBeInTheDocument();
  });

  it('brings the editor back when the step opened on the empty card', async () => {
    load({ ...sampleSources, editorLogicTs: '' });
    render(<LogicView />);
    expect(screen.getByText(LOGIC.empty.title)).toBeInTheDocument();

    fireEvent.click(button());

    expect(screen.queryByText(LOGIC.resetConfirm.title)).not.toBeInTheDocument();
    expect(setters.setLogicTs).toHaveBeenCalledWith(latePayment.LOGIC);
    expect(await screen.findByTestId('monaco-typescript')).toBeInTheDocument();
    expect(screen.queryByText(LOGIC.empty.title)).not.toBeInTheDocument();
  });

  it('treats an import without logic like a sample without logic', async () => {
    load({ ...sampleSources, editorLogicTs: 'class Mine {}' }, { ...imported, importedLogicTs: '' });
    render(<LogicView />);
    fireEvent.click(button());
    fireEvent.click(await screen.findByRole('button', { name: LOGIC.resetConfirm.ok }));

    expect(setters.setLogicTs).toHaveBeenCalledWith('');
    await waitFor(() => expect(screen.getByText(LOGIC.empty.title)).toBeInTheDocument());
  });
});
