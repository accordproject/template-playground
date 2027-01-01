import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import { message } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import DesignV2Layout from '../../../components/designV2/DesignV2Layout';
import { FOOTER, PREVIEW, RAIL, SHORTCUTS, START_SAMPLES } from '../../../components/designV2/constants';
import useAppStore from '../../../store/store';
import useDesignV2Store from '../../../store/designV2Store';
import { STEPS, STEP_ID, type DesignV2View } from '../../../types/designV2.types';
import * as latePayment from '../../../samples/latePaymentPenalty';

// Like Monaco, the stand-in takes the caret in a textarea.
vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: ({ language }: { language: string }) => <textarea data-testid={`monaco-${language}`} />,
}));

const renderLayout = () =>
  render(
    <MemoryRouter>
      <DesignV2Layout />
    </MemoryRouter>
  );

const view = () => useDesignV2Store.getState().view;
const previewOpen = () => useDesignV2Store.getState().previewOpen;

/** Press Alt+key; returns false when the shortcut took the key (preventDefault). */
const press = (code: string, init: KeyboardEventInit = {}, target: Element = document.body) =>
  fireEvent.keyDown(target, { code, altKey: true, ...init });

const onView = (start: DesignV2View) => {
  useDesignV2Store.setState({ view: start });
  return renderLayout();
};

/** setLogicTs stand-in: commits the source and reports the given outcome. */
const compileTo = (outcome: 'ok' | 'error') =>
  vi.fn(async (ts: string) => {
    await Promise.resolve();
    useAppStore.setState({
      logicTs: ts,
      editorLogicTs: ts,
      compiledModelCto: useAppStore.getState().modelCto,
      compiledLogicJs: outcome === 'ok' ? 'js' : null,
      compilationErrors: outcome === 'ok' ? [] : [{ message: "Cannot find name 'foo'." }],
    });
  });

const noLogic = () => useAppStore.setState({ editorLogicTs: '', logicTs: '', compiledLogicJs: null });

beforeEach(() => {
  useAppStore.setState({
    loadSample: vi.fn().mockResolvedValue(undefined),
    setLogicTs: compileTo('ok'),
    isSettingsOpen: false,
    modelCto: latePayment.MODEL,
    editorLogicTs: latePayment.LOGIC,
    logicTs: latePayment.LOGIC,
    compiledLogicJs: 'js',
    compiledModelCto: latePayment.MODEL,
    compilationErrors: [],
    isCompiling: false,
    executionHistory: [],
    executionState: '',
  });
  useDesignV2Store.setState({
    view: STEP_ID.template,
    selectedTemplate: START_SAMPLES[2].name,
    previewOpen: false,
    helpRailOpen: true,
  });
});

describe('design v2 shortcuts — steps', () => {
  it.each(STEPS.map((step, index) => [index + 1, step.label, step.id] as const))(
    'Alt+%i opens %s',
    async (number, _label, id) => {
      onView(id === STEP_ID.text ? STEP_ID.deploy : STEP_ID.text);
      expect(press(`Digit${number}`)).toBe(false);
      await waitFor(() => expect(view()).toBe(id));
    }
  );

  it('Alt+→ and Alt+← move one step at a time', () => {
    onView(STEP_ID.text);
    press('ArrowRight');
    expect(view()).toBe(STEP_ID.modelData);
    press('ArrowLeft');
    expect(view()).toBe(STEP_ID.text);
  });

  it('passes over Simulate when there is no logic, and Alt+5 stays put', () => {
    noLogic();
    onView(STEP_ID.logic);
    expect(press('Digit5')).toBe(false);
    expect(view()).toBe(STEP_ID.logic);
    press('ArrowRight');
    expect(view()).toBe(STEP_ID.deploy);
    press('ArrowLeft');
    expect(view()).toBe(STEP_ID.logic);
  });

  it('takes the key at either end too, so Alt+← never becomes the browser\'s Back', () => {
    onView(STEP_ID.template);
    expect(press('ArrowLeft')).toBe(false);
    expect(view()).toBe(STEP_ID.template);
    act(() => useDesignV2Store.setState({ view: STEP_ID.deploy }));
    expect(press('ArrowRight')).toBe(false);
    expect(view()).toBe(STEP_ID.deploy);
  });

  it('compiles before opening Simulate, and stays put on a compile error', async () => {
    const setLogicTs = compileTo('error');
    useAppStore.setState({ setLogicTs, editorLogicTs: `${latePayment.LOGIC}\n// edited` });
    onView(STEP_ID.text);
    const showError = vi.spyOn(message, 'error');
    press('Digit5');
    await waitFor(() => expect(showError).toHaveBeenCalledWith(FOOTER.logicBlocked));
    expect(setLogicTs).toHaveBeenCalledTimes(1);
    expect(view()).toBe(STEP_ID.text);
    showError.mockRestore();
  });

  it('moves once however long the keys are held', () => {
    onView(STEP_ID.text);
    expect(press('ArrowRight', { repeat: true })).toBe(false);
    expect(view()).toBe(STEP_ID.text);
  });
});

describe('design v2 shortcuts — Write | Preview', () => {
  it.each([STEP_ID.text, STEP_ID.modelData])('Alt+P toggles the preview on step %s', (step) => {
    onView(step);
    expect(press('KeyP')).toBe(false);
    expect(previewOpen()).toBe(true);
    expect(screen.getByRole('region', { name: PREVIEW.ariaLabel })).toBeInTheDocument();
    press('KeyP');
    expect(previewOpen()).toBe(false);
  });

  it.each([STEP_ID.template, STEP_ID.logic, STEP_ID.simulate, STEP_ID.deploy])(
    'leaves Alt+P alone on step %s',
    (step) => {
      onView(step);
      expect(press('KeyP')).toBe(true);
      expect(previewOpen()).toBe(false);
    }
  );

  // Monaco does this with Alt+P on Windows and Linux, in every editor.
  it('gets the key before a widget that would swallow it', () => {
    onView(STEP_ID.text);
    const widget = document.body.appendChild(document.createElement('textarea'));
    const swallow = vi.fn((event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    widget.addEventListener('keydown', swallow);
    press('KeyP', {}, widget);
    expect(previewOpen()).toBe(true);
    expect(swallow).not.toHaveBeenCalled();
    widget.remove();
  });

  it("leaves Alt+P to Monaco's find box", () => {
    onView(STEP_ID.text);
    const findWidget = document.body.appendChild(document.createElement('div'));
    findWidget.className = 'find-widget';
    const field = findWidget.appendChild(document.createElement('textarea'));
    expect(press('KeyP', {}, field)).toBe(true);
    expect(previewOpen()).toBe(false);
    findWidget.remove();
  });

  it('takes the caret out of the hidden editor and puts it back', async () => {
    onView(STEP_ID.text);
    const editor = await screen.findByTestId(/^monaco-/);
    editor.focus();

    press('KeyP', {}, editor);
    expect(editor).not.toBeVisible();
    expect(editor).not.toHaveFocus();

    press('KeyP');
    expect(editor).toBeVisible();
    expect(editor).toHaveFocus();
  });
});

describe('design v2 shortcuts — when they are off', () => {
  it('on the welcome screen', () => {
    onView('welcome');
    expect(press('Digit2')).toBe(true);
    expect(press('ArrowRight')).toBe(true);
    expect(view()).toBe('welcome');
  });

  it.each([
    ['no modifier', { altKey: false }],
    ['Ctrl too (AltGr on Windows)', { ctrlKey: true }],
    ['Cmd too', { metaKey: true }],
    ['Shift too', { shiftKey: true }],
    ['while an input method is composing', { isComposing: true }],
  ])('%s', (_name, init) => {
    onView(STEP_ID.text);
    expect(press('Digit3', init)).toBe(true);
    expect(view()).toBe(STEP_ID.text);
  });

  it.each(['Digit7', 'Digit0', 'Numpad3', 'KeyQ'])('for %s', (code) => {
    onView(STEP_ID.text);
    expect(press(code)).toBe(true);
    expect(view()).toBe(STEP_ID.text);
  });

  it('while a modal is open, and on again once it has closed', async () => {
    onView(STEP_ID.text);
    fireEvent.click(screen.getByRole('button', { name: RAIL.settings }));
    await screen.findByRole('dialog');
    expect(press('Digit3')).toBe(true);
    expect(press('KeyP')).toBe(true);
    expect(view()).toBe(STEP_ID.text);
    expect(previewOpen()).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.querySelector('.ant-modal-wrap')).toHaveStyle({ display: 'none' }));
    // antd keeps the closed modal in the DOM; it must not count.
    expect(document.querySelector('.ant-modal-root .ant-modal')).toBeInTheDocument();
    expect(press('Digit3')).toBe(false);
    expect(view()).toBe(STEP_ID.modelData);
  });

  it('once the layout is gone', () => {
    const { unmount } = onView(STEP_ID.text);
    unmount();
    expect(press('Digit3')).toBe(true);
    expect(view()).toBe(STEP_ID.text);
  });
});

describe('design v2 shortcuts — typing on a Mac', () => {
  beforeEach(() => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const editorOnTextStep = async () => {
    onView(STEP_ID.text);
    return screen.findByTestId(/^monaco-/);
  };

  it.each(['ArrowLeft', 'ArrowRight'])('leaves Option+%s to the editor, which moves by word', async (code) => {
    const editor = await editorOnTextStep();
    expect(press(code, { key: code }, editor)).toBe(true);
    expect(view()).toBe(STEP_ID.text);
  });

  it('still moves with Option+arrows outside a text field', () => {
    onView(STEP_ID.text);
    press('ArrowRight', { key: 'ArrowRight' });
    expect(view()).toBe(STEP_ID.modelData);
  });

  it.each([
    ['Digit3', '#'], // UK
    ['Digit2', '€'], // UK
    ['Digit5', '['], // German
    ['Digit5', '{'], // French
    ['Digit1', '|'], // Spanish
  ])('lets %s type "%s"', async (code, key) => {
    const editor = await editorOnTextStep();
    expect(press(code, { key }, editor)).toBe(true);
    expect(view()).toBe(STEP_ID.text);
  });

  it.each([
    ['Digit3', '£', STEP_ID.modelData],
    ['Digit4', '¢', STEP_ID.logic],
    ['Digit6', '§', STEP_ID.deploy],
  ])('%s still opens a step from the editor on a US keyboard (%s)', async (code, key, expected) => {
    const editor = await editorOnTextStep();
    expect(press(code, { key }, editor)).toBe(false);
    expect(view()).toBe(expected);
  });

  it('Option+P still opens the preview from the editor', async () => {
    const editor = await editorOnTextStep();
    expect(press('KeyP', { key: 'π' }, editor)).toBe(false);
    expect(previewOpen()).toBe(true);
  });
});

describe('design v2 shortcuts — typing on Windows and Linux', () => {
  it('Alt+arrows and Alt+digits work inside the editor, whatever the layout puts on the key', async () => {
    onView(STEP_ID.text);
    const editor = await screen.findByTestId(/^monaco-/);
    // AZERTY: the unshifted 3 key is ", but Alt+3 types nothing here.
    expect(press('Digit3', { key: '"' }, editor)).toBe(false);
    expect(view()).toBe(STEP_ID.modelData);
    expect(press('ArrowLeft', { key: 'ArrowLeft' }, (await screen.findAllByTestId(/^monaco-/))[0])).toBe(false);
    expect(view()).toBe(STEP_ID.text);
  });
});

describe('design v2 shortcuts — the header list', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const openList = () => {
    const button = screen.getByRole('button', { name: SHORTCUTS.button });
    fireEvent.click(button);
    return button;
  };

  it('is not offered on the welcome screen', () => {
    onView('welcome');
    expect(screen.queryByRole('button', { name: SHORTCUTS.button })).not.toBeInTheDocument();
  });

  it('lists the shortcuts with Alt, and closes on Escape', () => {
    onView(STEP_ID.text);
    const button = openList();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Alt+1 – Alt+6')).toBeInTheDocument();
    expect(screen.getByText('Alt+←')).toBeInTheDocument();
    expect(screen.getByText('Alt+P')).toBeInTheDocument();
    expect(screen.queryByText(SHORTCUTS.macNote)).not.toBeInTheDocument();

    fireEvent.keyDown(button, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when a shortcut changes the step, and can be opened again', async () => {
    onView(STEP_ID.text);
    const button = openList();
    expect(button).toHaveAttribute('aria-expanded', 'true');

    press('Digit3');
    await waitFor(() => expect(view()).toBe(STEP_ID.modelData));
    expect(screen.getByRole('button', { name: SHORTCUTS.button })).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.queryByText('Alt+1 – Alt+6')?.checkVisibility?.() ?? false).toBe(false));

    expect(openList()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Alt+1 – Alt+6')).toBeInTheDocument();
  });

  it('stays open when the shortcut did not change the step', () => {
    useAppStore.setState({ editorLogicTs: '', logicTs: '', compiledLogicJs: null });
    onView(STEP_ID.logic);
    const button = openList();
    press('Digit5'); // Simulate is skipped: nowhere to go
    expect(view()).toBe(STEP_ID.logic);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('closes the compact step picker when a shortcut changes the step', async () => {
    onView(STEP_ID.text);
    fireEvent.click(screen.getByRole('button', { name: /^Step 2 of 6/ }));
    expect(await screen.findAllByRole('menuitem')).toHaveLength(STEPS.length);

    press('Digit3');
    await waitFor(() => expect(view()).toBe(STEP_ID.modelData));
    await waitFor(() => expect(screen.queryAllByRole('menuitem').filter((item) => item.checkVisibility?.() !== false)).toHaveLength(0));
  });

  it('shows ⌥ on a Mac, with the note about moving by word', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    onView(STEP_ID.text);
    openList();
    expect(screen.getByText('⌥1 – ⌥6')).toBeInTheDocument();
    expect(screen.getByText(SHORTCUTS.macNote)).toBeInTheDocument();
  });
});
