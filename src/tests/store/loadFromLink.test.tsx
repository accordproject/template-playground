import useAppStore, { DecompressedData, SHARED_TEMPLATE_NAME } from "../../store/store";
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
  });

  it("remembers every imported file for reset, and forgets them when a sample is loaded", async () => {
    useAppStore.setState({ rebuild: vi.fn(), compileLogic: vi.fn() });
    const files = {
      templateMarkdown: "Hi {{name}}",
      modelCto: "namespace org.acme.hello@1.0.0",
      data: '{"name":"Ana"}',
    };

    await useAppStore.getState().loadImportedTemplate({ name: "Mine", ...files, logicTs: "class Mine {}" });
    expect(useAppStore.getState()).toMatchObject({
      importedTemplateMarkdown: files.templateMarkdown,
      importedModelCto: files.modelCto,
      importedData: files.data,
      importedLogicTs: "class Mine {}",
    });

    // The next import has no logic: none of the previous one's may survive.
    await useAppStore.getState().loadImportedTemplate({ name: "Other", ...files });
    expect(useAppStore.getState().importedLogicTs).toBe("");

    // Editing does not move the originals.
    useAppStore.getState().setEditorValue("changed");
    useAppStore.getState().setEditorModelCto("changed");
    expect(useAppStore.getState().importedTemplateMarkdown).toBe(files.templateMarkdown);
    expect(useAppStore.getState().importedModelCto).toBe(files.modelCto);

    await useAppStore.getState().loadSample(useAppStore.getState().samples[0].NAME);
    expect(useAppStore.getState()).toMatchObject({
      importedTemplateMarkdown: null,
      importedModelCto: null,
      importedData: null,
      importedLogicTs: null,
    });
  });
});
