import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import ThemeToggle from "../../components/ThemeToggle";
import useAppStore from "../../store/store";

const mockToggleDarkMode = vi.fn();

vi.mock("../../store/store", () => ({
  default: vi.fn(),
}));

describe("ThemeToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders unchecked in light mode", () => {
    vi.mocked(useAppStore).mockImplementation((selector) =>
      selector({
        backgroundColor: "#ffffff",
        toggleDarkMode: mockToggleDarkMode,
      } as never)
    );

    render(<ThemeToggle />);
    const toggle = screen.getByRole("switch", { name: /toggle theme/i });
    expect(toggle).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
  });

  it("renders checked in dark mode", () => {
    vi.mocked(useAppStore).mockImplementation((selector) =>
      selector({
        backgroundColor: "#121212",
        toggleDarkMode: mockToggleDarkMode,
      } as never)
    );

    render(<ThemeToggle />);
    const toggle = screen.getByRole("switch", { name: /toggle theme/i });
    expect(toggle).toBeChecked();
  });

  it("calls toggleDarkMode when clicked", () => {
    vi.mocked(useAppStore).mockImplementation((selector) =>
      selector({
        backgroundColor: "#ffffff",
        toggleDarkMode: mockToggleDarkMode,
      } as never)
    );

    render(<ThemeToggle />);
    const toggle = screen.getByRole("switch", { name: /toggle theme/i });
    fireEvent.click(toggle);
    expect(mockToggleDarkMode).toHaveBeenCalledTimes(1);
  });
});
