import { vi } from "vitest";

vi.hoisted(() => {
  if (typeof window !== "undefined" && typeof window.localStorage?.getItem !== "function") {
    let store: Record<string, string> = {};
    const mockStorage = {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, value: string) => {
        store[key] = String(value);
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        store = {};
      },
      key: (index: number) => Object.keys(store)[index] ?? null,
      get length() {
        return Object.keys(store).length;
      },
    };
    Object.defineProperty(window, "localStorage", { value: mockStorage, writable: true, configurable: true });
    Object.defineProperty(globalThis, "localStorage", { value: mockStorage, writable: true, configurable: true });
  }
});

import useAppStore, { DecompressedData, SHARED_TEMPLATE_NAME } from "../../store/store";
import { decompress } from "../../utils/compression/compression";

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

  describe("init deep link hydration", () => {
    afterEach(() => {
      window.history.pushState({}, "", "/");
    });

    it("hydrates template from window.location.hash with #data=", async () => {
      const mockData: DecompressedData = {
        templateMarkdown: "Hash Template",
        modelCto: "namespace hash@1.0.0",
        data: '{"hash": true}',
        agreementHtml: "<p>Hash</p>",
      };
      vi.mocked(decompress).mockReturnValue(mockData);
      useAppStore.setState({ rebuild: vi.fn() });

      window.history.pushState({}, "", "/#data=compressed-hash-data");

      await useAppStore.getState().init();

      const state = useAppStore.getState();
      expect(state.sampleName).toBe(SHARED_TEMPLATE_NAME);
      expect(state.templateMarkdown).toBe("Hash Template");
      expect(state.modelCto).toBe("namespace hash@1.0.0");
    });

    it("hydrates template from window.location.search with ?data= as legacy fallback", async () => {
      const mockData: DecompressedData = {
        templateMarkdown: "Query Template",
        modelCto: "namespace query@1.0.0",
        data: '{"query": true}',
        agreementHtml: "<p>Query</p>",
      };
      vi.mocked(decompress).mockReturnValue(mockData);
      useAppStore.setState({ rebuild: vi.fn() });

      window.history.pushState({}, "", "/?data=compressed-query-data");

      await useAppStore.getState().init();

      const state = useAppStore.getState();
      expect(state.sampleName).toBe(SHARED_TEMPLATE_NAME);
      expect(state.templateMarkdown).toBe("Query Template");
      expect(state.modelCto).toBe("namespace query@1.0.0");
    });

    it("prioritizes #data= in hash over ?data= in search query", async () => {
      const mockHashData: DecompressedData = {
        templateMarkdown: "Priority Hash Template",
        modelCto: "namespace hash@1.0.0",
        data: '{"priority": "hash"}',
        agreementHtml: "<p>Hash</p>",
      };
      vi.mocked(decompress).mockImplementation((compressed) => {
        if (compressed === "from-hash") return mockHashData;
        throw new Error("Unexpected compression payload");
      });
      useAppStore.setState({ rebuild: vi.fn() });

      window.history.pushState({}, "", "/?data=from-query#data=from-hash");

      await useAppStore.getState().init();

      const state = useAppStore.getState();
      expect(state.sampleName).toBe(SHARED_TEMPLATE_NAME);
      expect(state.templateMarkdown).toBe("Priority Hash Template");
    });
  });
});
