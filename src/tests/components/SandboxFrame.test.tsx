import { render, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom";
import { SANDBOX_READY, EXECUTION_RESULT } from "../../constants/sandbox";
import useAppStore from "../../store/store";
import { sandboxResolvers } from "../../store/sandboxResolvers";
import SandboxFrame from "../../components/SandboxFrame";

describe("SandboxFrame", () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      sandboxIframe: null,
      isSandboxReady: false,
    });
    sandboxResolvers.clear();
  });

  afterEach(() => {
    sandboxResolvers.clear();
    cleanup();
  });

  it("should render a hidden iframe with correct sandbox attributes", () => {
    const { container } = render(<SandboxFrame />);
    const iframe = container.querySelector("iframe");

    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
    expect(iframe).toHaveAttribute("src", "/logic-handler.html");
    expect(iframe).toHaveAttribute("title", "Logic Sandbox");
    expect(iframe).toHaveAttribute("aria-hidden", "true");
    expect(iframe).toHaveClass("sandbox-frame-hidden");
  });

  it("should handle sandbox-ready message from iframe", () => {
    const { container } = render(<SandboxFrame />);
    const iframe = container.querySelector("iframe");
    if (!iframe) throw new Error("iframe missing");

    // Simulate the sandbox-ready message from this null-origin iframe
    const readyEvent = new MessageEvent("message", {
      data: { type: SANDBOX_READY },
      origin: "null",
      source: iframe.contentWindow,
    });
    window.dispatchEvent(readyEvent);

    expect(useAppStore.getState().isSandboxReady).toBe(true);
  });

  it("should ignore messages from non-null origins", () => {
    const { container } = render(<SandboxFrame />);
    const iframe = container.querySelector("iframe");
    if (!iframe) throw new Error("iframe missing");

    const maliciousEvent = new MessageEvent("message", {
      data: { type: SANDBOX_READY },
      origin: "https://malicious.com",
      source: iframe.contentWindow,
    });
    window.dispatchEvent(maliciousEvent);

    expect(useAppStore.getState().isSandboxReady).toBe(false);
  });

  it("should ignore null-origin sandbox-ready messages from other sources", () => {
    render(<SandboxFrame />);

    const spoofedEvent = new MessageEvent("message", {
      data: { type: SANDBOX_READY },
      origin: "null",
      source: null,
    });
    window.dispatchEvent(spoofedEvent);

    expect(useAppStore.getState().isSandboxReady).toBe(false);
  });

  it("should ignore null-origin execution-result messages from other sources", () => {
    render(<SandboxFrame />);

    const mockResolver = vi.fn();
    sandboxResolvers.set(42, mockResolver);

    const spoofedResult = new MessageEvent("message", {
      data: {
        type: EXECUTION_RESULT,
        executionId: 42,
        success: true,
        result: { count: 999 },
      },
      origin: "null",
      source: null,
    });
    window.dispatchEvent(spoofedResult);

    expect(mockResolver).not.toHaveBeenCalled();
    expect(sandboxResolvers.has(42)).toBe(true);
  });

  it("should ignore messages with unrecognized types", () => {
    const { container } = render(<SandboxFrame />);
    const iframe = container.querySelector("iframe");
    if (!iframe) throw new Error("iframe missing");

    const unknownEvent = new MessageEvent("message", {
      data: { type: "unknown-type" },
      origin: "null",
      source: iframe.contentWindow,
    });
    window.dispatchEvent(unknownEvent);

    expect(useAppStore.getState().isSandboxReady).toBe(false);
  });

  it("should route execution-result messages to resolvers", () => {
    const { container } = render(<SandboxFrame />);
    const iframe = container.querySelector("iframe");
    if (!iframe) throw new Error("iframe missing");

    // Set up a mock resolver in the module-scoped map
    const mockResolver = vi.fn();
    sandboxResolvers.set(42, mockResolver);

    const resultEvent = new MessageEvent("message", {
      data: {
        type: EXECUTION_RESULT,
        executionId: 42,
        success: true,
        result: { count: 5 },
      },
      origin: "null",
      source: iframe.contentWindow,
    });
    window.dispatchEvent(resultEvent);

    expect(mockResolver).toHaveBeenCalledWith({
      type: EXECUTION_RESULT,
      executionId: 42,
      success: true,
      result: { count: 5 },
    });
    // Resolver should be cleaned up after use
    expect(sandboxResolvers.has(42)).toBe(false);
  });

  it("should reject pending resolvers and reset state on unmount", () => {
    const { unmount } = render(<SandboxFrame />);

    // Simulate a pending execution
    const mockResolver = vi.fn();
    sandboxResolvers.set(99, mockResolver);

    // Unmount the component
    unmount();

    // The pending resolver should have been called with an error
    expect(mockResolver).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: "Sandbox iframe was unmounted",
      }),
    );
    // Resolver map should be cleared
    expect(sandboxResolvers.size).toBe(0);
    // Store should be reset
    expect(useAppStore.getState().isSandboxReady).toBe(false);
    expect(useAppStore.getState().sandboxIframe).toBeNull();
  });
});
