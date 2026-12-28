import { render, screen, waitFor } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConcertoEditor from "../../editors/ConcertoEditor";
import useAppStore from "../../store/store";

const hoisted = vi.hoisted(() => {
  const setModelMarkers = vi.fn();
  const model = { id: "concerto-model" };
  const editor = {
    getModel: () => model,
    onDidChangeCursorSelection: vi.fn(),
  };
  const api = {
    MarkerSeverity: { Error: 8 },
    editor: { setModelMarkers },
  };
  return { setModelMarkers, model, editor, api };
});

// Monaco stands in as a component that calls onMount, as the real one does.
vi.mock("@monaco-editor/react", () => ({
  Editor: ({ onMount }: { onMount?: (editor: unknown, api: unknown) => void }) => {
    setTimeout(() => onMount?.(hoisted.editor, hoisted.api), 0);
    return <div data-testid="monaco" />;
  },
}));

vi.mock("../../components/CodeSelectionMenu", () => ({
  useCodeSelection: () => ({ handleSelection: vi.fn(), MenuComponent: null }),
}));

vi.mock("../../hooks/useThemeName", () => ({
  default: () => "vs",
}));

vi.mock("../../utils/editorNavigation", () => ({
  registerEditor: vi.fn(),
  unregisterEditor: vi.fn(),
}));

vi.mock("../../editors/editorThemes", () => ({
  default: vi.fn(),
}));

const mountEditor = async () => {
  render(<ConcertoEditor value="namespace example@1.0.0" />);
  await screen.findByTestId("monaco");
  await waitFor(() => expect(hoisted.setModelMarkers).toHaveBeenCalled());
};

describe("ConcertoEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      editorModelCto: "namespace example@1.0.0",
      error: undefined,
      showLineNumbers: true,
      backgroundColor: "#ffffff",
      textColor: "#121212",
      aiConfig: null,
    });
  });

  it("marks the editor's own model when the store already holds a model error on mount", async () => {
    const error = 'Error: Invalid CTO model: Expected "}" but "n" found. File UNKNOWN line 4 column 3';
    useAppStore.setState({ error });

    await mountEditor();

    expect(hoisted.setModelMarkers).toHaveBeenLastCalledWith(hoisted.model, "concerto", [
      {
        severity: 8,
        startLineNumber: 4,
        startColumn: 3,
        endLineNumber: 4,
        endColumn: 4,
        message: error,
      },
    ]);
  });

  it("updates the markers when the model error changes and clears them when it goes", async () => {
    await mountEditor();
    expect(hoisted.setModelMarkers).toHaveBeenLastCalledWith(hoisted.model, "concerto", []);

    const error = "Error: Invalid CTO model: Line 2 Column 5";
    act(() => {
      useAppStore.setState({ error });
    });
    expect(hoisted.setModelMarkers).toHaveBeenLastCalledWith(hoisted.model, "concerto", [
      {
        severity: 8,
        startLineNumber: 2,
        startColumn: 5,
        endLineNumber: 2,
        endColumn: 6,
        message: error,
      },
    ]);

    act(() => {
      useAppStore.setState({ error: undefined });
    });
    expect(hoisted.setModelMarkers).toHaveBeenLastCalledWith(hoisted.model, "concerto", []);
  });

  it("does not mark the model editor for data or text errors", async () => {
    useAppStore.setState({ error: "Error: Invalid JSON data: Unexpected token } at line 2 column 5" });

    await mountEditor();

    expect(hoisted.setModelMarkers).toHaveBeenLastCalledWith(hoisted.model, "concerto", []);
  });
});
