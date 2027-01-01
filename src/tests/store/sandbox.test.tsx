import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import useAppStore from "../../store/store";
import { sandboxResolvers } from "../../store/sandboxResolvers";
import { EXECUTION_RESULT } from "../../constants/sandbox";

describe("useAppStore - Sandbox State", () => {
  beforeEach(() => {
    localStorage.clear();
    sandboxResolvers.clear();

    useAppStore.setState({
      sandboxIframe: null,
      isSandboxReady: false,
      isExecuting: false,
      executionId: 0,
    });
  });

  afterEach(() => {
    sandboxResolvers.clear();
    vi.useRealTimers();
  });

  describe("setSandboxRef", () => {
    it("should store the iframe reference", () => {
      const mockIframe = document.createElement("iframe");

      useAppStore.getState().setSandboxRef(mockIframe);

      expect(useAppStore.getState().sandboxIframe).toBe(mockIframe);
    });

    it("should accept null to clear the reference", () => {
      const mockIframe = document.createElement("iframe");

      useAppStore.getState().setSandboxRef(mockIframe);
      useAppStore.getState().setSandboxRef(null);

      expect(useAppStore.getState().sandboxIframe).toBeNull();
    });
  });

  describe("setSandboxReady", () => {
    it("should update the readiness flag", () => {
      expect(useAppStore.getState().isSandboxReady).toBe(false);

      useAppStore.getState().setSandboxReady(true);

      expect(useAppStore.getState().isSandboxReady).toBe(true);
    });
  });

  describe("executeInSandbox", () => {
    it("should reject when sandbox is not ready", async () => {
      const mockIframe = document.createElement("iframe");
      const mockPostMessage = vi.fn();

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: { postMessage: mockPostMessage },
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: false,
      });

      await expect(
        useAppStore.getState().executeInSandbox("code", "trigger", []),
      ).rejects.toThrow("Sandbox is not ready");

      expect(mockPostMessage).not.toHaveBeenCalled();
    });

    it("should reject when iframe reference is null", async () => {
      useAppStore.setState({ isSandboxReady: true, sandboxIframe: null });

      await expect(
        useAppStore.getState().executeInSandbox("code", "trigger", []),
      ).rejects.toThrow("Sandbox is not ready");
    });

    it("should reject when iframe contentWindow is null", async () => {
      const mockIframe = document.createElement("iframe");

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: null,
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: true,
      });

      await expect(
        useAppStore.getState().executeInSandbox("code", "trigger", []),
      ).rejects.toThrow("Sandbox is not ready");
    });

    it("should reject when an execution is already in progress", async () => {
      const mockIframe = document.createElement("iframe");

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: { postMessage: vi.fn() },
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: true,
        isExecuting: true,
      });

      await expect(
        useAppStore.getState().executeInSandbox("code", "trigger", []),
      ).rejects.toThrow("An execution is already in progress");

      expect(useAppStore.getState().executionId).toBe(0);
    });

    it("should increment executionId, set isExecuting, and dispatch the expected message", async () => {
      const mockPostMessage = vi.fn();
      const mockIframe = document.createElement("iframe");

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: { postMessage: mockPostMessage },
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: true,
        executionId: 0,
      });

      const promise = useAppStore
        .getState()
        .executeInSandbox("compiled-code", "init", [{ data: "test" }]);

      expect(useAppStore.getState().executionId).toBe(1);
      expect(useAppStore.getState().isExecuting).toBe(true);

      expect(mockPostMessage).toHaveBeenCalledWith(
        {
          type: "execute",
          code: "compiled-code",
          method: "init",
          args: [{ data: "test" }],
          executionId: 1,
        },
        "*",
      );

      const resolver = sandboxResolvers.get(1);
      if (!resolver) throw new Error("Resolver not found");

      resolver({
        type: EXECUTION_RESULT,
        success: true,
        result: { count: 5 },
      });

      await expect(promise).resolves.toEqual({ count: 5 });
      expect(useAppStore.getState().isExecuting).toBe(false);
    });

    it("should reject when the resolver is called with failure", async () => {
      const mockIframe = document.createElement("iframe");

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: { postMessage: vi.fn() },
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: true,
      });

      const promise = useAppStore
        .getState()
        .executeInSandbox("code", "trigger", []);

      const resolver = sandboxResolvers.get(1);
      if (!resolver) throw new Error("Resolver not found");

      resolver({
        type: EXECUTION_RESULT,
        success: false,
        error: "Logic threw an error",
      });

      await expect(promise).rejects.toThrow("Logic threw an error");
      expect(useAppStore.getState().isExecuting).toBe(false);
    });

    it("should resolve with an empty object when the result is nullish", async () => {
      const mockIframe = document.createElement("iframe");

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: { postMessage: vi.fn() },
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: true,
      });

      const promise = useAppStore
        .getState()
        .executeInSandbox("code", "trigger", []);

      const resolver = sandboxResolvers.get(1);
      if (!resolver) throw new Error("Resolver not found");

      resolver({
        type: EXECUTION_RESULT,
        success: true,
        result: null,
      });

      await expect(promise).resolves.toEqual({});
      expect(useAppStore.getState().isExecuting).toBe(false);
    });

    it("should reject if the client-side timeout is reached", async () => {
      vi.useFakeTimers();

      const mockIframe = document.createElement("iframe");

      Object.defineProperty(mockIframe, "contentWindow", {
        configurable: true,
        value: { postMessage: vi.fn() },
      });

      useAppStore.setState({
        sandboxIframe: mockIframe,
        isSandboxReady: true,
      });

      const promise = useAppStore
        .getState()
        .executeInSandbox("code", "trigger", []);

      vi.advanceTimersByTime(6000);

      await expect(promise).rejects.toThrow(
        "Execution timed out after 6000ms (client-side fallback)",
      );

      expect(useAppStore.getState().isExecuting).toBe(false);
      expect(sandboxResolvers.has(1)).toBe(false);
    });
  });
  describe("initContract", () => {
    it("should do nothing if compiledLogicJs is null", async () => {
      useAppStore.setState({ compiledLogicJs: null });
      await useAppStore.getState().initContract();
      expect(useAppStore.getState().executionState).toBe("");
    });

    it("should populate executionState and executionEvents on success", async () => {
      const executeInSandboxMock = vi.fn().mockResolvedValue({
        state: { $class: "test", id: 123 },
        events: [{ $class: "event", name: "test_event" }],
      });

      useAppStore.setState({
        compiledLogicJs: "some_code",
        data: '{"owner": "Alice"}',
        executeInSandbox: executeInSandboxMock,
      });

      await useAppStore.getState().initContract();

      const state = useAppStore.getState();
      expect(executeInSandboxMock).toHaveBeenCalledWith(
        "some_code",
        "init",
        [{ owner: "Alice" }],
      );
      expect(state.executionState).toContain('"id": 123');
      expect(state.executionEvents).toContain('"name": "test_event"');
      expect(state.compilationErrors).toEqual([]);
    });

    it("should catch errors, format them, and open the problems panel", async () => {
      const executeInSandboxMock = vi
        .fn()
        .mockRejectedValue(new Error("Init failed"));

      useAppStore.setState({
        compiledLogicJs: "some_code",
        data: '{"owner": "Alice"}',
        executeInSandbox: executeInSandboxMock,
        compilationErrors: [],
        isProblemPanelVisible: false,
      });

      await useAppStore.getState().initContract();

      const state = useAppStore.getState();
      expect(state.compilationErrors).toHaveLength(1);
      expect(state.compilationErrors[0].message).toContain(
        "Execution Error: Error: Init failed",
      );
      expect(state.isProblemPanelVisible).toBe(true);
    });
  });

  describe("triggerContract", () => {
    it("should do nothing if compiledLogicJs is null", async () => {
      useAppStore.setState({ compiledLogicJs: null });
      await useAppStore.getState().triggerContract();
      expect(useAppStore.getState().executionResponse).toBe("");
    });

    it("should block execution and open Problems panel if contract is not initialized", async () => {
      useAppStore.setState({
        compiledLogicJs: "some_code",
        executionState: "",
        isContractInitialized: false,
        compilationErrors: [],
        isProblemPanelVisible: false,
      });

      await useAppStore.getState().triggerContract();

      const state = useAppStore.getState();
      expect(state.compilationErrors).toHaveLength(1);
      expect(state.compilationErrors[0].message).toContain(
        "Execution Error: Contract must be initialized before triggering.",
      );
      expect(state.isProblemPanelVisible).toBe(true);
    });

    it("should successfully trigger the contract and update the executionResponse", async () => {
      const executeInSandboxMock = vi.fn().mockResolvedValue({
        result: { $class: "test_response", value: 42 },
        state: { $class: "test_state", count: 2 },
        events: [],
      });

      useAppStore.setState({
        compiledLogicJs: "some_code",
        data: '{"owner": "Alice"}',
        requestJson: '{"increment": 1}',
        executionState: '{"count": 1}',
        isContractInitialized: true,
        executeInSandbox: executeInSandboxMock,
      });

      await useAppStore.getState().triggerContract();

      const state = useAppStore.getState();
      expect(executeInSandboxMock).toHaveBeenCalledWith("some_code", "trigger", [
        { owner: "Alice" },
        { increment: 1 },
        { count: 1 },
      ]);
      expect(state.executionResponse).toContain('"value": 42');
      expect(state.executionState).toContain('"count": 2');
      expect(state.executionEvents).toBe("[]");
      expect(state.compilationErrors).toEqual([]);
    });

    it("should handle runtime errors in trigger pipeline", async () => {
      const executeInSandboxMock = vi
        .fn()
        .mockRejectedValue(new Error("Trigger failed"));

      useAppStore.setState({
        compiledLogicJs: "some_code",
        data: '{"owner": "Alice"}',
        requestJson: '{}',
        executionState: '{}',
        isContractInitialized: true,
        executeInSandbox: executeInSandboxMock,
        compilationErrors: [],
        isProblemPanelVisible: false,
      });

      await useAppStore.getState().triggerContract();

      const state = useAppStore.getState();
      expect(state.compilationErrors).toHaveLength(1);
      expect(state.compilationErrors[0].message).toContain(
        "Execution Error: Error: Trigger failed",
      );
      expect(state.isProblemPanelVisible).toBe(true);
    });
  });
});
