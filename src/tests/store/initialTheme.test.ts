import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import useAppStore, { getInitialTheme } from "../../store/store";

const LIGHT_THEME = { backgroundColor: "#ffffff", textColor: "#121212" };
const DARK_THEME = { backgroundColor: "#121212", textColor: "#ffffff" };

describe("getInitialTheme", () => {
  const originalMatchMedia = window.matchMedia;

  const mockSystemColorScheme = (prefersDark: boolean) => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: query === "(prefers-color-scheme: dark)" && prefersDark,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(() => false),
      }),
    });
  };

  beforeEach(() => {
    localStorage.clear();
    mockSystemColorScheme(false);
    useAppStore.setState(LIGHT_THEME);
  });

  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: originalMatchMedia,
    });
  });

  it("uses the system dark preference when no theme is saved", () => {
    mockSystemColorScheme(true);

    expect(getInitialTheme()).toEqual(DARK_THEME);
  });

  it("uses the light theme when no theme is saved and the system prefers light", () => {
    mockSystemColorScheme(false);

    expect(getInitialTheme()).toEqual(LIGHT_THEME);
  });

  it("uses a saved light preference even when the system prefers dark", () => {
    localStorage.setItem("theme", "light");
    mockSystemColorScheme(true);

    expect(getInitialTheme()).toEqual(LIGHT_THEME);
  });

  it("uses a saved dark preference even when the system prefers light", () => {
    localStorage.setItem("theme", "dark");
    mockSystemColorScheme(false);

    expect(getInitialTheme()).toEqual(DARK_THEME);
  });

  it("saves the user choice when toggleDarkMode is called", () => {
    useAppStore.getState().toggleDarkMode();

    expect(localStorage.getItem("theme")).toBe("dark");
    expect(getInitialTheme()).toEqual(DARK_THEME);

    useAppStore.getState().toggleDarkMode();

    expect(localStorage.getItem("theme")).toBe("light");
    expect(getInitialTheme()).toEqual(LIGHT_THEME);
  });
});
