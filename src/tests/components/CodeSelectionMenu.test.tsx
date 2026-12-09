import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type * as monaco from 'monaco-editor';
import CodeSelectionMenu, { useCodeSelection } from '../../components/CodeSelectionMenu';

vi.mock('../../ai-assistant/chatRelay', () => ({
  sendMessage: vi.fn(),
}));

const rect = (left: number, top: number, right: number, bottom: number) =>
  ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;

// editor placed away from the viewport origin, with a selection whose start (and,
// for multi-line selections, end) is at the given editor-relative position, as
// returned by getScrolledVisiblePosition
type Pos = { left: number; top: number };
const makeEditor = (start: Pos, end: Pos = start) => {
  const wrapper = document.createElement('div');
  wrapper.className = 'editorwrapper';
  const editorNode = document.createElement('div');
  wrapper.appendChild(editorNode);
  wrapper.getBoundingClientRect = () => rect(80, 270, 1000, 760);
  editorNode.getBoundingClientRect = () => rect(80, 270, 1000, 760);
  return {
    getSelection: () => ({
      isEmpty: () => false,
      getStartPosition: () => start,
      getEndPosition: () => end,
    }),
    getModel: () => ({ getValueInRange: () => 'selected code' }),
    getScrolledVisiblePosition: (pos: Pos) => ({ ...pos, height: 18 }),
    getDomNode: () => editorNode,
  } as unknown as monaco.editor.IStandaloneCodeEditor;
};

const SelectionHarness = ({ editor }: { editor: monaco.editor.IStandaloneCodeEditor }) => {
  const { handleSelection, MenuComponent } = useCodeSelection('markdown');
  return (
    <>
      <button onClick={() => handleSelection(editor)}>select</button>
      {MenuComponent}
    </>
  );
};

const menuForSelection = (editor: monaco.editor.IStandaloneCodeEditor) => {
  render(<SelectionHarness editor={editor} />);
  fireEvent.click(screen.getByRole('button', { name: 'select' }));
  return screen.getByRole('button', { name: 'Explain' }).parentElement;
};

it('follows the selection horizontally while staying within the viewport', () => {
  const props = {
    selectedText: 'selected code',
    onClose: vi.fn(),
    editorType: 'markdown' as const,
  };
  const { rerender } = render(
    <CodeSelectionMenu {...props} position={{ x: 320, y: 100 }} />
  );
  const menu = screen.getByRole('button', { name: 'Explain' }).parentElement;

  expect(menu).toHaveStyle({ left: '320px', top: '100px' });

  rerender(<CodeSelectionMenu {...props} position={{ x: 500, y: 100 }} />);
  expect(menu).toHaveStyle({ left: '500px', top: '100px' });

  rerender(<CodeSelectionMenu {...props} position={{ x: -20, y: 100 }} />);
  expect(menu).toHaveStyle({ left: '10px' });

  rerender(
    <CodeSelectionMenu {...props} position={{ x: window.innerWidth, y: 100 }} />
  );
  expect(menu).toHaveStyle({ left: `${window.innerWidth - 150}px` });
});

it('positions the menu below the selection in viewport coordinates', () => {
  const menu = menuForSelection(makeEditor({ left: 400, top: 100 }));

  expect(menu).toHaveStyle({ left: '480px', top: '388px' });
});

it('positions the menu below the last line of a multi-line selection', () => {
  const menu = menuForSelection(
    makeEditor({ left: 400, top: 100 }, { left: 120, top: 154 })
  );

  expect(menu).toHaveStyle({ left: '480px', top: '442px' });
});

it('places the menu above the selection when there is no room below it', () => {
  const menu = menuForSelection(makeEditor({ left: 900, top: 460 }));

  // the selected line spans 730px to 748px
  expect(menu).toHaveStyle({ left: '850px', top: '690px' });
});
