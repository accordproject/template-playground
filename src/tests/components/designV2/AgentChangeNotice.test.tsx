import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import '@testing-library/jest-dom';
import { message } from 'antd';
import useAppStore, { currentRenderRevision } from '../../../store/store';
import AgentChangeNotice from '../../../components/designV2/AgentChangeNotice';
import { AGENT_CHANGE } from '../../../components/designV2/constants';
import { commitDraft, recordAgentChange, useAgentChangeStore } from '../../../webmcp/agentChange';

const TEXT = 'Hello {{name}}.';
const DATA = '{"$class":"hello@1.0.0.Hello","name":"Ada"}';

/** What playground_apply_draft leaves behind: the change committed and recorded. */
function agentChanged(edit: { text?: string; data?: string }) {
  const previous = { ...(edit.text !== undefined ? { text: TEXT } : {}), ...(edit.data !== undefined ? { data: DATA } : {}) };
  commitDraft(edit);
  recordAgentChange({ previous, fields: (['text', 'data'] as const).filter((f) => f in previous), revision: currentRenderRevision() });
}

describe('AgentChangeNotice', () => {
  beforeEach(() => {
    useAgentChangeStore.setState({ change: null });
    useAppStore.setState({
      templateMarkdown: TEXT,
      editorValue: TEXT,
      data: DATA,
      editorAgreementData: DATA,
      rebuild: vi.fn(() => Promise.resolve()),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing until the agent applies a change', () => {
    const { container } = render(<AgentChangeNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names every part the agent changed, as a polite status', () => {
    agentChanged({ text: "Agent's text.", data: DATA.replace('Ada', 'Grace') });
    render(<AgentChangeNotice />);

    const region = screen.getByRole('region', { name: AGENT_CHANGE.label });
    expect(region).toHaveTextContent(`${AGENT_CHANGE.title}: the text and the data.`);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('puts the draft back and goes away on Undo', () => {
    const success = vi.spyOn(message, 'success').mockImplementation(() => Promise.resolve() as never);
    agentChanged({ text: "Agent's text." });
    render(<AgentChangeNotice />);

    fireEvent.click(screen.getByRole('button', { name: AGENT_CHANGE.undo }));

    expect(useAppStore.getState().templateMarkdown).toBe(TEXT);
    expect(useAppStore.getState().editorValue).toBe(TEXT);
    expect(success).toHaveBeenCalledWith(AGENT_CHANGE.undone);
    expect(screen.queryByRole('region', { name: AGENT_CHANGE.label })).not.toBeInTheDocument();
  });

  it('keeps the change and goes away on Keep', () => {
    agentChanged({ text: "Agent's text." });
    render(<AgentChangeNotice />);

    fireEvent.click(screen.getByRole('button', { name: AGENT_CHANGE.dismiss }));

    expect(useAppStore.getState().templateMarkdown).toBe("Agent's text.");
    expect(screen.queryByRole('region', { name: AGENT_CHANGE.label })).not.toBeInTheDocument();
  });

  it('goes away as soon as the user edits, so Undo cannot discard their edit', () => {
    agentChanged({ text: "Agent's text." });
    render(<AgentChangeNotice />);

    act(() => {
      useAppStore.setState({ templateMarkdown: "Agent's text, edited." });
    });

    expect(screen.queryByRole('region', { name: AGENT_CHANGE.label })).not.toBeInTheDocument();
  });
});
