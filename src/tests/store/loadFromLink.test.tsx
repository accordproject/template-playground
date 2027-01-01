import useAppStore, { DecompressedData, SHARED_TEMPLATE_NAME } from "../../store/store";
import { hasUnsavedChangesForLeave } from "../../utils/templateChanges";
import { decompress } from "../../utils/compression/compression";
import { vi } from "vitest";

vi.mock("../../utils/compression/compression");

describe("useAppStore loadFromLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAppStore.setState({
      logicTs: "",
      editorLogicTs: "",
      isLogicPanelVisible: false,
      isProblemPanelVisible: false,
      error: undefined,
    });
  });

  it("should load data from a valid shareable link without logic", async () => {
    const mockData: DecompressedData = {
      templateMarkdown: "Sample Template",
      modelCto: "namespace test@1.0.0",
      data: '{"key": "value"}',
      agreementHtml: "<p>Sample</p>",
    };

    vi.mocked(decompress).mockReturnValue(mockData);

    // Mock rebuild to avoid side effects
    useAppStore.setState({ rebuild: vi.fn() });

    await useAppStore.getState().loadFromLink("some-compressed-data");

    const state = useAppStore.getState();
    expect(state.templateMarkdown).toBe(mockData.templateMarkdown);
    expect(state.modelCto).toBe(mockData.modelCto);
    expect(state.logicTs).toBe("");
    expect(state.isLogicPanelVisible).toBe(false);
  });

  it("should load data and trigger logic panel when logic is present", async () => {
    const mockData: DecompressedData = {
      templateMarkdown: "Sample Template",
      modelCto: "namespace test@1.0.0",
      data: '{"key": "value"}',
      agreementHtml: "<p>Sample</p>",
      logicTs: "console.log('logic code');",
    };

    vi.mocked(decompress).mockReturnValue(mockData);

    useAppStore.setState({ rebuild: vi.fn(), compileLogic: vi.fn(), isLogicPanelVisible: false });

    await useAppStore.getState().loadFromLink("some-compressed-data-with-logic");

    const state = useAppStore.getState();
    expect(state.logicTs).toBe(mockData.logicTs);
    expect(state.editorLogicTs).toBe(mockData.logicTs);
    expect(state.isLogicPanelVisible).toBe(true);
    expect(localStorage.getItem("ui-panels")).toContain('"isLogicPanelVisible":true');
  });

  it("uses the shared logic and request as the baseline until they are edited", async () => {
    const shared = {
      templateMarkdown: "Sample Template",
      modelCto: "namespace test@1.0.0",
      data: '{"key": "value"}',
      logicTs: "export function run() {}",
      requestJson: '{"amount":42}',
    };
    vi.mocked(decompress).mockReturnValue(shared);
    useAppStore.setState({ rebuild: vi.fn(), compileLogic: vi.fn() });
    await useAppStore.getState().loadFromLink("shared-template");

    const state = useAppStore.getState();
    expect(state.requestJson).toBe(shared.requestJson);
    expect(hasUnsavedChangesForLeave(state)).toBe(false);
    state.setEditorLogicTs("");
    expect(hasUnsavedChangesForLeave(useAppStore.getState())).toBe(true);
    state.setEditorLogicTs(shared.logicTs);
    expect(hasUnsavedChangesForLeave(useAppStore.getState())).toBe(false);
  });

  it("should set an error when mandatory fields are missing", async () => {
    const mockData: Partial<DecompressedData> = {
      templateMarkdown: "Sample Template",
    };

    vi.mocked(decompress).mockReturnValue(mockData as DecompressedData);

    await useAppStore.getState().loadFromLink("invalid-data");

    const state = useAppStore.getState();
    expect(state.isProblemPanelVisible).toBe(true);
    expect(state.error).toContain("Invalid share link data");
  });

  it("marks the template as shared and drops the previous template's request", async () => {
    vi.mocked(decompress).mockReturnValue({
      templateMarkdown: "Sample Template",
      modelCto: "namespace test@1.0.0",
      data: '{"key": "value"}',
      agreementHtml: "<p>Sample</p>",
    });
    useAppStore.setState({ rebuild: vi.fn(), requestJson: '{"$class":"org.acme.counter@1.0.0.CounterRequest"}' });

    await useAppStore.getState().loadFromLink("some-compressed-data");

    const state = useAppStore.getState();
    expect(state.sampleName).toBe(SHARED_TEMPLATE_NAME);
    expect(state.requestJson).toBe("");
  });

  it("never names an import after a bundled sample, and remembers its data for reset", async () => {
    useAppStore.setState({ rebuild: vi.fn() });
    await useAppStore.getState().loadImportedTemplate({
      name: "Hello World",
      templateMarkdown: "Hi {{name}}",
      modelCto: "namespace org.acme.hello@1.0.0",
      data: '{"name":"Ana"}',
    });
    const state = useAppStore.getState();
    expect(state.sampleName).toBe("Hello World (imported)");
    expect(state.importedData).toBe('{"name":"Ana"}');
    expect(hasUnsavedChangesForLeave(state)).toBe(false);
  });
});
