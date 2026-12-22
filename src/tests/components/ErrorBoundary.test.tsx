import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import "@testing-library/jest-dom";
import ErrorBoundary from "../../components/ErrorBoundary";
import useAppStore from "../../store/store";
import { APP_OFFLINE, APP_UPDATED } from "../../utils/appUpdate";
import { decompress } from "../../utils/compression/compression";

// Component that throws an error for testing
const ThrowError = ({ shouldThrow }: { shouldThrow: boolean }) => {
  if (shouldThrow) {
    throw new Error("Test error");
  }
  return <div>Child component</div>;
};

describe("ErrorBoundary", () => {
  let consoleErrorSpy: MockInstance;

  beforeEach(() => {
    // Suppress console.error for cleaner test output
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("should render children when there is no error", () => {
    render(
      <ErrorBoundary>
        <ThrowError shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Child component")).toBeInTheDocument();
  });

  it("should catch error and render fallback UI", () => {
    render(
      <ErrorBoundary>
        <ThrowError shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByText(/We apologize for the inconvenience/)
    ).toBeInTheDocument();
    expect(screen.queryByText("Child component")).not.toBeInTheDocument();
  });

  it("should render reload button that calls window.location.reload", () => {
    const reloadMock = vi.fn();
    // Mock the entire location object
    const originalLocation = window.location;
    delete (window as any).location;
    window.location = { ...originalLocation, reload: reloadMock } as any;

    render(
      <ErrorBoundary>
        <ThrowError shouldThrow={true} />
      </ErrorBoundary>
    );

    const reloadButton = screen.getByRole("button", { name: /Reload Page/i });
    expect(reloadButton).toBeInTheDocument();

    reloadButton.click();
    expect(reloadMock).toHaveBeenCalledTimes(1);

    // Restore original location
    delete (window as any).location;
    window.location = originalLocation as any;
  });

  it("should display error details in development mode", () => {
    render(
      <ErrorBoundary showDevDetails={true}>
        <ThrowError shouldThrow={true} />
      </ErrorBoundary>
    );

    const errorDetails = screen.getByText("Error details");
    expect(errorDetails).toBeInTheDocument();

    const errorMessage = screen.getByText(/Error: Test error/);
    expect(errorMessage).toBeInTheDocument();
  });

  it("should not display error details in production mode", () => {
    render(
      <ErrorBoundary showDevDetails={false}>
        <ThrowError shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.queryByText("Error details")).not.toBeInTheDocument();
  });

  it("should call componentDidCatch and log error", () => {
    render(
      <ErrorBoundary>
        <ThrowError shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "ErrorBoundary caught an error:",
      expect.any(Error),
      expect.any(Object)
    );
  });

  it("should use theme colors from store", () => {
    // Capture previous state and set dark mode
    const previousBackgroundColor = useAppStore.getState().backgroundColor;
    const previousTextColor = useAppStore.getState().textColor;
    useAppStore.setState({ backgroundColor: '#121212', textColor: '#ffffff' });

    try {
      render(
        <ErrorBoundary>
          <ThrowError shouldThrow={true} />
        </ErrorBoundary>
      );

      const container = screen.getByText("Something went wrong").parentElement;
      expect(container).toHaveStyle({ backgroundColor: '#121212' });
    } finally {
      // Restore previous state to avoid test order-dependency
      useAppStore.setState({ 
        backgroundColor: previousBackgroundColor, 
        textColor: previousTextColor 
      });
    }
  });

  it("should display component stack in development mode", async () => {
    render(
      <ErrorBoundary showDevDetails={true}>
        <ThrowError shouldThrow={true} />
      </ErrorBoundary>
    );

    const errorDetails = screen.getByText("Error details");
    expect(errorDetails).toBeInTheDocument();

    // Component stack should be present in the pre element
    // Use waitFor since errorInfo is set via setState in componentDidCatch
    await waitFor(() => {
      const preElement = screen.getByText(/Error: Test error/).closest('pre');
      expect(preElement?.textContent).toContain('Component Stack:');
    });
  });

  describe("when a deploy removed a file the page still needs", () => {
    // What a lazily loaded page (React.lazy) throws once its file is gone.
    const ThrowChunkLoadError = () => {
      throw new TypeError(
        "Failed to fetch dynamically imported module: https://playground.accordproject.org/assets/LearnNow-1d23ed58.js"
      );
    };

    it("says the playground was updated instead of that something went wrong", () => {
      render(
        <ErrorBoundary>
          <ThrowChunkLoadError />
        </ErrorBoundary>
      );

      expect(screen.getByRole("heading", { name: APP_UPDATED.title })).toBeInTheDocument();
      expect(screen.getByText(APP_UPDATED.content)).toBeInTheDocument();
      expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
    });

    it("says the browser is offline instead, when it is", () => {
      const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      try {
        render(
          <ErrorBoundary>
            <ThrowChunkLoadError />
          </ErrorBoundary>
        );
        expect(screen.getByRole("heading", { name: APP_OFFLINE.title })).toBeInTheDocument();
        expect(screen.getByText(APP_OFFLINE.content)).toBeInTheDocument();
        expect(screen.queryByText(APP_UPDATED.title)).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: APP_UPDATED.reload })).toBeInTheDocument();
      } finally {
        onLine.mockRestore();
      }
    });

    it("reloads into a share link of the work, so the reload keeps it", () => {
      const reloadMock = vi.fn();
      const originalLocation = window.location;
      // jsdom cannot navigate, so stand in for location while the test reloads.
      const setLocation = (value: unknown) => Object.defineProperty(window, "location", { configurable: true, writable: true, value });
      setLocation({ ...originalLocation, origin: originalLocation.origin, reload: reloadMock });
      const replaceState = vi.spyOn(window.history, "replaceState").mockReturnValue(undefined);
      const previous = useAppStore.getState().templateMarkdown;
      useAppStore.setState({ templateMarkdown: "Work in progress" });

      try {
        render(
          <ErrorBoundary>
            <ThrowChunkLoadError />
          </ErrorBoundary>
        );
        screen.getByRole("button", { name: APP_UPDATED.reload }).click();

        const url = String(replaceState.mock.calls[0][2]);
        expect(decompress(url.split("#data=")[1])).toMatchObject({ templateMarkdown: "Work in progress" });
        expect(reloadMock).toHaveBeenCalledTimes(1);
      } finally {
        replaceState.mockRestore();
        useAppStore.setState({ templateMarkdown: previous });
        setLocation(originalLocation);
      }
    });
  });
});
