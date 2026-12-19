import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import useAppStore from "../../store/store";
import * as llmProviders from "../../ai-assistant/llmProviders";
import { sendMessage } from "../../ai-assistant/chatRelay";
import type { AIConfig, Message, editorsContent } from "../../types/components/AIAssistant.types";

interface CapturedStream {
  onChunk: (chunk: string) => void;
  onComplete: () => void;
  resolve: () => void;
}

class MockLLMProvider extends llmProviders.LLMProvider {
  private readonly captured: CapturedStream[];

  constructor(config: AIConfig, captured: CapturedStream[]) {
    super(config);
    this.captured = captured;
  }

  streamChat(
    _messages: Message[],
    onChunk: (chunk: string) => void,
    _onError: (error: Error) => void,
    onComplete: () => void,
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      this.captured.push({ onChunk, onComplete, resolve });
    });
  }
}

const TEST_CONFIG: AIConfig = {
  provider: "openai",
  model: "gpt-4o-mini",
  apiKey: "test-key",
  includeTemplateMarkContent: false,
  includeConcertoModelContent: false,
  includeDataContent: false,
};

const EMPTY_EDITORS: editorsContent = {
  editorTemplateMark: "",
  editorModelCto: "",
  editorAgreementData: "",
};

describe("sendMessage", () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      aiConfig: TEST_CONFIG,
      chatAbortController: null,
      chatState: {
        messages: [],
        isLoading: false,
        error: null,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not abort an active chat stream when a non-chat request runs", async () => {
    const captured: CapturedStream[] = [];
    vi.spyOn(llmProviders, "getLLMProvider").mockImplementation(
      (config) => new MockLLMProvider(config, captured),
    );

    const chatPromise = sendMessage("hello", null, EMPTY_EDITORS, true);
    expect(captured).toHaveLength(1);
    const chatController = useAppStore.getState().chatAbortController;
    expect(chatController).not.toBeNull();
    expect(useAppStore.getState().chatState.isLoading).toBe(true);

    const backgroundPromise = sendMessage(
      "selected code",
      "explainCode",
      EMPTY_EDITORS,
      false,
      "markdown",
    );
    expect(captured).toHaveLength(2);
    expect(chatController?.signal.aborted).toBe(false);
    expect(useAppStore.getState().chatAbortController).toBe(chatController);

    // Finish the background request first; chat should remain active.
    captured[1].onChunk("explanation");
    captured[1].onComplete();
    captured[1].resolve();
    await backgroundPromise;

    expect(useAppStore.getState().chatState.isLoading).toBe(true);
    expect(useAppStore.getState().chatAbortController).toBe(chatController);

    // Finish the chat stream; it should complete cleanly and clear loading state.
    captured[0].onChunk("world");
    captured[0].onComplete();
    captured[0].resolve();
    await chatPromise;

    const state = useAppStore.getState();
    const lastMessage = state.chatState.messages[state.chatState.messages.length - 1];
    expect(lastMessage?.content).toBe("world");
    expect(state.chatState.isLoading).toBe(false);
    expect(state.chatAbortController).toBeNull();
  });

  it("aborts the previous chat stream when a new chat message is sent", async () => {
    const captured: CapturedStream[] = [];
    vi.spyOn(llmProviders, "getLLMProvider").mockImplementation(
      (config) => new MockLLMProvider(config, captured),
    );

    const firstChat = sendMessage("first", null, EMPTY_EDITORS, true);
    const firstController = useAppStore.getState().chatAbortController;
    expect(firstController).not.toBeNull();

    const secondChat = sendMessage("second", null, EMPTY_EDITORS, true);
    const secondController = useAppStore.getState().chatAbortController;

    expect(firstController?.signal.aborted).toBe(true);
    expect(secondController).not.toBe(firstController);

    captured[0].resolve();
    captured[1].onChunk("second reply");
    captured[1].onComplete();
    captured[1].resolve();
    await Promise.all([firstChat, secondChat]);

    const state = useAppStore.getState();
    expect(state.chatState.isLoading).toBe(false);
    expect(state.chatAbortController).toBeNull();
  });
});
