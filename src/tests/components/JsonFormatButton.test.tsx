import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import JsonFormatButton from "../../components/JsonFormatButton";

const hoisted = vi.hoisted(() => ({
  storeState: {
    textColor: "#ffffff",
  },
}));

vi.mock("../../store/store", () => ({
  default: vi.fn((selector: (state: typeof hoisted.storeState) => unknown) =>
    selector(hoisted.storeState)
  ),
}));

describe("JsonFormatButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.storeState.textColor = "#ffffff";
  });

  it("renders a theme-aware Ant Design text button with accessible label", () => {
    render(<JsonFormatButton onFormat={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Format JSON" });
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("title", "Format JSON");
    expect(button).toHaveClass("ant-btn-text");
    expect(button).not.toHaveClass("bg-white");
    expect(button).toHaveStyle({ color: "rgb(255, 255, 255)" });
  });

  it("calls onFormat when clicked", () => {
    const onFormat = vi.fn();
    render(<JsonFormatButton onFormat={onFormat} />);

    fireEvent.click(screen.getByRole("button", { name: "Format JSON" }));

    expect(onFormat).toHaveBeenCalledTimes(1);
  });

  it("does not call onFormat when disabled", () => {
    const onFormat = vi.fn();
    render(<JsonFormatButton onFormat={onFormat} disabled />);

    const button = screen.getByRole("button", { name: "Format JSON" });
    expect(button).toBeDisabled();
    fireEvent.click(button);

    expect(onFormat).not.toHaveBeenCalled();
  });
});
