import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorProps, Monaco } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import * as markdownFormattingState from "../../utils/markdownFormattingState";
import MarkdownEditor from "../../editors/MarkdownEditor";
import {
  MarkdownEditorProvider,
  useMarkdownEditorContext,
} from "../../contexts/MarkdownEditorContext";

const monacoEditorMock = vi.hoisted(() => ({
  onMount: undefined as EditorProps["onMount"] | undefined,
}));

vi.mock("@monaco-editor/react", () => ({
  Editor: (props: EditorProps) => {
    monacoEditorMock.onMount = props.onMount;
    return null;
  },
  useMonaco: () => null,
}));

vi.mock("../../components/CodeSelectionMenu", () => ({
  useCodeSelection: () => ({
    handleSelection: vi.fn(),
    MenuComponent: null,
  }),
}));

vi.mock("../../ai-assistant/autocompletion", () => ({
  registerAutocompletion: vi.fn(),
}));

vi.mock("../../utils/editorNavigation", () => ({
  registerEditor: vi.fn(),
  unregisterEditor: vi.fn(),
}));

interface MockSelection {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

interface MockEditor {
  getModel: () => { getValue: () => string } | null;
  getSelection: () => MockSelection | null;
  onDidChangeCursorSelection: (listener: () => void) => { dispose: () => void };
  onDidChangeModelContent: (listener: () => void) => { dispose: () => void };
  onDidChangeModel: (listener: () => void) => { dispose: () => void };
}

const FormattingStateDisplay = ({
  onStateChange,
}: {
  onStateChange: () => void;
}) => {
  const { formattingState } = useMarkdownEditorContext();
  useEffect(() => {
    onStateChange();
  }, [formattingState, onStateChange]);

  return (
    <output data-testid="formatting-state">
      {JSON.stringify(formattingState)}
    </output>
  );
};

async function renderFormattingEditor(
  initialContent: string,
  initialSelection: MockSelection
) {
  let content = initialContent;
  let model = { getValue: () => content };
  let selection: MockSelection | null = initialSelection;
  const selectionListeners: Array<() => void> = [];
  const contentListeners: Array<() => void> = [];
  const modelListeners: Array<() => void> = [];
  const disposedListeners: boolean[] = [];
  const stateChangeCount = { value: 0 };
  const onStateChange = () => {
    stateChangeCount.value += 1;
  };
  const addListener = (
    listeners: Array<() => void>,
    listener: () => void
  ) => {
    listeners.push(listener);
    const listenerIndex = disposedListeners.push(false) - 1;
    return {
      dispose: () => {
        disposedListeners[listenerIndex] = true;
      },
    };
  };
  const mockEditor: MockEditor = {
    getModel: () => model,
    getSelection: () => selection,
    onDidChangeCursorSelection: (listener) =>
      addListener(selectionListeners, listener),
    onDidChangeModelContent: (listener) =>
      addListener(contentListeners, listener),
    onDidChangeModel: (listener) => addListener(modelListeners, listener),
  };

  const renderTree = (includeEditor: boolean) => (
    <MarkdownEditorProvider>
      {includeEditor && <MarkdownEditor value={content} />}
      <FormattingStateDisplay onStateChange={onStateChange} />
      <button
        data-testid="mount-editor"
        onClick={() =>
          monacoEditorMock.onMount?.(
            mockEditor as unknown as editor.IStandaloneCodeEditor,
            {} as Monaco
          )
        }
      />
      <button
        data-testid="selection-change"
        onClick={() => selectionListeners[0]?.()}
      />
      <button
        data-testid="content-change"
        onClick={() => contentListeners[0]?.()}
      />
      <button
        data-testid="model-change"
        onClick={() => modelListeners[0]?.()}
      />
      <button
        data-testid="typing-cycle"
        onClick={() => {
          content = "# updated";
          selection = {
            startLineNumber: 1,
            startColumn: 2,
            endLineNumber: 1,
            endColumn: 2,
          };
          contentListeners[0]?.();
          selectionListeners[0]?.();
        }}
      />
    </MarkdownEditorProvider>
  );
  const rendered = render(renderTree(true));

  await waitFor(() => expect(monacoEditorMock.onMount).toBeDefined());
  expectFormattingState({
    heading1: "unavailable",
    heading2: "unavailable",
    heading3: "unavailable",
    unorderedList: "unavailable",
    orderedList: "unavailable",
  });
  fireEvent.click(screen.getByTestId("mount-editor"));

  return {
    ...rendered,
    contentListeners,
    disposedListeners,
    modelListeners,
    selectionListeners,
    stateChangeCount,
    setContent: (value: string) => {
      content = value;
    },
    replaceModel: (value: string) => {
      content = value;
      model = { getValue: () => content };
    },
    setSelection: (value: MockSelection) => {
      selection = value;
    },
    unmountEditor: () => rendered.rerender(renderTree(false)),
  };
}

const expectFormattingState = (expected: Record<string, string>) => {
  expect(screen.getByTestId("formatting-state")).toHaveTextContent(
    JSON.stringify(expected)
  );
};

async function fireMonacoEvent(testId: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testId));
    await Promise.resolve();
  });
}

describe("MarkdownEditor formatting state integration", () => {
  beforeEach(() => {
    monacoEditorMock.onMount = undefined;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calculates formatting state when the editor initially mounts", async () => {
    await renderFormattingEditor("# first\n- second", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });

    expectFormattingState({
      heading1: "active",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    });
  });

  it("updates formatting state when the cursor moves", async () => {
    const harness = await renderFormattingEditor("# first\n- second", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });

    harness.setSelection({
      startLineNumber: 2,
      startColumn: 1,
      endLineNumber: 2,
      endColumn: 1,
    });
    await fireMonacoEvent("selection-change");

    expectFormattingState({
      heading1: "inactive",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "active",
      orderedList: "inactive",
    });
  });

  it("aggregates formatting state for a multi-line selection", async () => {
    await renderFormattingEditor("# first\n## second\nplain", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 3,
      endColumn: 6,
    });

    expectFormattingState({
      heading1: "mixed",
      heading2: "mixed",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    });
  });

  it("recalculates after document content changes without cursor movement", async () => {
    const harness = await renderFormattingEditor("plain", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });

    harness.setContent("# updated");
    await fireMonacoEvent("content-change");

    expectFormattingState({
      heading1: "active",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    });
  });

  it("recalculates when Monaco replaces the editor model", async () => {
    const harness = await renderFormattingEditor("# first", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });

    harness.replaceModel("plain");
    await fireMonacoEvent("model-change");

    await waitFor(() =>
      expectFormattingState({
        heading1: "inactive",
        heading2: "inactive",
        heading3: "inactive",
        unorderedList: "inactive",
        orderedList: "inactive",
      })
    );
  });

  it("coalesces content and cursor events from one typing cycle", async () => {
    const harness = await renderFormattingEditor("plain", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });
    const formattingStateSpy = vi.spyOn(
      markdownFormattingState,
      "getFormattingState"
    );
    formattingStateSpy.mockClear();
    const stateChangesBeforeTyping = harness.stateChangeCount.value;

    await fireMonacoEvent("typing-cycle");

    await waitFor(() => {
      expect(formattingStateSpy).toHaveBeenCalledOnce();
      expect(harness.stateChangeCount.value).toBe(stateChangesBeforeTyping + 1);
    });
    expectFormattingState({
      heading1: "active",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    });
  });

  it("classifies a collapsed selection using its current line", async () => {
    await renderFormattingEditor("# first\n- second", {
      startLineNumber: 2,
      startColumn: 1,
      endLineNumber: 2,
      endColumn: 1,
    });

    expectFormattingState({
      heading1: "inactive",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "active",
      orderedList: "inactive",
    });
  });

  it("excludes the end line when a selection ends at its start", async () => {
    await renderFormattingEditor("# first\n## second", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 2,
      endColumn: 1,
    });

    expectFormattingState({
      heading1: "active",
      heading2: "inactive",
      heading3: "inactive",
      unorderedList: "inactive",
      orderedList: "inactive",
    });
  });

  it("does not publish an unchanged formatting state", async () => {
    const harness = await renderFormattingEditor("# first", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });
    const formattingStateSpy = vi.spyOn(
      markdownFormattingState,
      "getFormattingState"
    );
    formattingStateSpy.mockClear();
    const stateChangesBeforeMove = harness.stateChangeCount.value;

    harness.setSelection({
      startLineNumber: 1,
      startColumn: 2,
      endLineNumber: 1,
      endColumn: 2,
    });
    await fireMonacoEvent("selection-change");

    await waitFor(() =>
      expect(formattingStateSpy).toHaveBeenCalledOnce()
    );
    expect(harness.stateChangeCount.value).toBe(stateChangesBeforeMove);
  });

  it("disposes Monaco listeners when the editor unmounts", async () => {
    const harness = await renderFormattingEditor("plain", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });

    harness.unmountEditor();

    expect(harness.disposedListeners).toEqual([true, true, true]);
    expectFormattingState({
      heading1: "unavailable",
      heading2: "unavailable",
      heading3: "unavailable",
      unorderedList: "unavailable",
      orderedList: "unavailable",
    });
  });

  it("disposes previous Monaco listeners when the editor mounts again", async () => {
    const harness = await renderFormattingEditor("plain", {
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1,
    });

    fireEvent.click(screen.getByTestId("mount-editor"));

    expect(harness.disposedListeners).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    harness.unmountEditor();
    expect(harness.disposedListeners).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });
});
