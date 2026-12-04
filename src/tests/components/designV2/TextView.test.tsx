import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import type { ReactNode } from "react";
import { message } from 'antd';
import '@testing-library/jest-dom';
import { TextView } from '../../../components/designV2/TextView';
import { HELP_RAIL, TEXT } from '../../../components/designV2/constants';
import useAppStore from '../../../store/store';
import useDesignV2Store from '../../../store/designV2Store';
import * as latePayment from '../../../samples/latePaymentPenalty';

const toolbarMock = vi.hoisted(() => ({
  context: {
    formattingState: {
      heading1: "inactive",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    },
    commands: {
      toggleBold: vi.fn(),
      toggleItalic: vi.fn(),
      insertLink: vi.fn(),
      toggleHeading1: vi.fn(),
      toggleHeading2: vi.fn(),
      toggleHeading3: vi.fn(),
      toggleUnorderedList: vi.fn(),
      toggleOrderedList: vi.fn(),
      insertImage: vi.fn(),
    },
    setCommands: vi.fn(),
    setFormattingState: vi.fn(),
  },
}));

vi.mock('../../../contexts/MarkdownEditorContext', () => ({
  MarkdownEditorProvider: ({ children }: { children: ReactNode }) => children,
  useMarkdownEditorContext: () => toolbarMock.context,
}));

/*
 * Monaco is replaced by a plain div: the view under test is the chrome around
 * the editor (header, toolbar, status bar, help rail) and its wiring to the
 * app store, not the editor itself.
 */
vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: ({ language }: { language: string }) => <div data-testid={`monaco-${language}`} />,
}));

describe('TextView', () => {
  beforeEach(() => {
    useDesignV2Store.setState({ helpRailOpen: true });
    useAppStore.setState({ editorValue: latePayment.TEMPLATE, templateMarkdown: latePayment.TEMPLATE, error: undefined });
    toolbarMock.context.formattingState = {
      heading1: "inactive",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    };
    vi.clearAllMocks();
  });

  const pane = () => within(screen.getByRole('region', { name: TEXT.paneLabel }));

  it('shows text.md in the markdown editor with the formatting toolbar', async () => {
    render(<TextView />);
    expect(pane().getByText(TEXT.file)).toBeInTheDocument();
    expect(pane().getByText(TEXT.badge)).toBeInTheDocument();
    const toolbar = within(screen.getByRole('toolbar', { name: TEXT.toolbarLabel }));
    for (const button of TEXT.toolbar) {
      expect(toolbar.getByRole('button', { name: button.title })).toBeInTheDocument();
    }
    expect(await pane().findByTestId('monaco-markdown')).toBeInTheDocument();
  });

  it.each([
    {
      heading1: "active",
      heading2: "inactive",
      unorderedList: "mixed",
    },
    {
      heading1: "unavailable",
      heading2: "active",
      unorderedList: "inactive",
    },
    {
      heading1: "mixed",
      heading2: "unavailable",
      unorderedList: "active",
    },
    {
      heading1: "inactive",
      heading2: "mixed",
      unorderedList: "unavailable",
    },
  ])('maps supported formatting states to toolbar buttons: %o', (states) => {
    toolbarMock.context.formattingState = {
      ...toolbarMock.context.formattingState,
      ...states,
    };
    render(<TextView />);

    const toolbar = within(screen.getByRole('toolbar', { name: TEXT.toolbarLabel }));
    const buttons = [
      { title: "Heading 1", state: states.heading1 },
      { title: "Heading 2", state: states.heading2 },
      { title: "Bulleted list", state: states.unorderedList },
    ];

    for (const { title, state } of buttons) {
      const button = toolbar.getByRole("button", { name: title });
      expect(button).toHaveAttribute("data-format-state", state);
      if (state === "unavailable") {
        expect(button).not.toHaveAttribute("aria-pressed");
        expect(button).toBeEnabled();
      } else {
        expect(button).toHaveAttribute(
          "aria-pressed",
          state === "mixed" ? "mixed" : String(state === "active")
        );
      }
    }

    for (const title of ["Bold", "Italic", "Insert link"]) {
      const button = toolbar.getByRole("button", { name: title });
      expect(button).not.toHaveAttribute("data-format-state");
      expect(button).not.toHaveAttribute("aria-pressed");
    }
  });

  it('preserves every Design V2 formatting command handler', () => {
    render(<TextView />);
    const toolbar = within(screen.getByRole('toolbar', { name: TEXT.toolbarLabel }));

    for (const { key, title } of TEXT.toolbar) {
      fireEvent.click(toolbar.getByRole("button", { name: title }));
      expect(toolbarMock.context.commands[key]).toHaveBeenCalledOnce();
    }
  });

  it('mirrors the store error in the status bar and the checklist', () => {
    const { unmount } = render(<TextView />);
    expect(pane().getByText(TEXT.ok)).toBeInTheDocument();
    expect(within(screen.getByRole('complementary')).getByText(HELP_RAIL.count(1, 1))).toBeInTheDocument();
    unmount();

    useAppStore.setState({ error: 'Error: Unknown variable {{ownerr}}' });
    render(<TextView />);
    expect(pane().getByText(TEXT.error)).toHaveAttribute('title', 'Error: Unknown variable {{ownerr}}');
    const rail = within(screen.getByRole('complementary'));
    expect(rail.getByText(TEXT.help.checks.renders).closest('li')).toHaveClass('nd-check-error');
    expect(rail.getByText(HELP_RAIL.count(0, 1))).toBeInTheDocument();
  });

  it('fills the help rail with the "why" note, its link and the "how" steps', () => {
    render(<TextView />);
    const rail = within(screen.getByRole('complementary'));
    expect(rail.getByText(TEXT.help.why.note)).toBeInTheDocument();
    for (const link of TEXT.help.why.links) {
      expect(rail.getByRole('link', { name: `↗ ${link.label}` })).toHaveAttribute('href', link.href);
    }
    fireEvent.click(rail.getByRole('tab', { name: HELP_RAIL.tabHow }));
    for (const step of TEXT.help.how) {
      expect(rail.getByText(step)).toBeInTheDocument();
    }
  });

  describe('copy', () => {
    let clipboardDescriptor: PropertyDescriptor | undefined;

    beforeEach(() => {
      clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { configurable: true, writable: true, value: undefined });
      vi.spyOn(message, 'success').mockImplementation(vi.fn());
      vi.spyOn(message, 'error').mockImplementation(vi.fn());
    });

    afterEach(() => {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
      vi.restoreAllMocks();
    });

    it('reports failure when the Clipboard API is unavailable', async () => {
      render(<TextView />);
      await act(() => {
        fireEvent.click(pane().getByRole('button', { name: TEXT.copy }));
        return Promise.resolve();
      });
      expect(message.error).toHaveBeenCalledWith(TEXT.copyFailed);
      expect(message.success).not.toHaveBeenCalled();
    });

    it('waits for the write to resolve before reporting success', async () => {
      let resolveWrite!: () => void;
      const pendingWrite = new Promise<void>((resolve) => { resolveWrite = resolve; });
      const writeText = vi.fn(() => pendingWrite);
      Object.assign(navigator, { clipboard: { writeText } });
      render(<TextView />);
      fireEvent.click(pane().getByRole('button', { name: TEXT.copy }));
      expect(writeText).toHaveBeenCalledWith(latePayment.TEMPLATE);
      expect(message.success).not.toHaveBeenCalled();
      expect(message.error).not.toHaveBeenCalled();

      await act(() => { resolveWrite(); return pendingWrite; });
      expect(message.success).toHaveBeenCalledWith(TEXT.copied);
      expect(message.error).not.toHaveBeenCalled();
    });

    it('handles a rejected clipboard write without reporting success', async () => {
      const writeText = vi.fn().mockRejectedValue(new DOMException('Clipboard denied', 'NotAllowedError'));
      Object.assign(navigator, { clipboard: { writeText } });
      render(<TextView />);
      await act(() => {
        fireEvent.click(pane().getByRole('button', { name: TEXT.copy }));
        return Promise.resolve();
      });
      expect(message.error).toHaveBeenCalledWith(TEXT.copyFailed);
      expect(message.success).not.toHaveBeenCalled();
    });

    it('copies the exact editor text and reports success', async () => {
      const text = 'Edited agreement\n\n{{party}}\n';
      useAppStore.setState({ editorValue: text });
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      render(<TextView />);
      await act(() => {
        fireEvent.click(pane().getByRole('button', { name: TEXT.copy }));
        return Promise.resolve();
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith(text);
      expect(message.success).toHaveBeenCalledWith(TEXT.copied);
      expect(message.error).not.toHaveBeenCalled();
    });
  });
});
