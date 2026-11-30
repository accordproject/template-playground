import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { AIChatPanel } from '../../components/AIChatPanel';

const mockStore = vi.hoisted(() => ({
  editorValue: '',
  editorModelCto: '',
  editorAgreementData: '',
  chatState: {
    messages: [] as Array<{ id: string; role: 'system' | 'user' | 'assistant'; content: string }>,
    isLoading: false,
    error: null as string | null,
  },
  resetChat: vi.fn(),
  aiConfig: {
    provider: 'openai',
    apiKey: 'test-key',
    model: 'gpt-4o',
    showFullPrompt: true,
  },
  setAIConfig: vi.fn(),
  setSettingsOpen: vi.fn(),
  setAIChatOpen: vi.fn(),
  textColor: '#121212',
  backgroundColor: '#ffffff',
}));

vi.mock('../../store/store', () => ({
  default: vi.fn((selector?: (state: typeof mockStore) => unknown) =>
    selector ? selector(mockStore) : mockStore
  ),
}));

vi.mock('../../ai-assistant/chatRelay', () => ({
  sendMessage: vi.fn(),
  stopMessage: vi.fn(),
}));

describe('AIChatPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockStore.chatState = {
      messages: [],
      isLoading: false,
      error: null,
    };
    mockStore.aiConfig.showFullPrompt = true;
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('does not crash when showFullPrompt is true and the first message is a user message', () => {
    mockStore.chatState.messages = [
      { id: '1', role: 'user', content: 'Explain this clause' },
    ];

    render(<AIChatPanel />);

    expect(screen.getByText('Explain this clause')).toBeInTheDocument();
  });

  it('renders both system and user messages when showFullPrompt is true and a system message precedes the user message', () => {
    mockStore.chatState.messages = [
      { id: '1', role: 'system', content: 'You are a legal assistant.' },
      { id: '2', role: 'user', content: 'Explain this clause' },
    ];

    render(<AIChatPanel />);

    expect(screen.getByText(/You are a legal assistant\./)).toBeInTheDocument();
    expect(screen.getByText(/Explain this clause/)).toBeInTheDocument();
  });

  it('does not label a preceding assistant message as System message when showFullPrompt is true', () => {
    mockStore.chatState.messages = [
      { id: '1', role: 'assistant', content: 'Previous assistant reply' },
      { id: '2', role: 'user', content: 'Follow-up question' },
    ];

    render(<AIChatPanel />);

    expect(screen.getByText('Follow-up question')).toBeInTheDocument();
    expect(screen.queryByText(/System message:/)).not.toBeInTheDocument();
  });
});

