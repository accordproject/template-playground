import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LearnContent from "../../components/Content";
import fetchContent from "../../utils/fetchContent";

vi.mock("../../utils/fetchContent", () => ({
  default: vi.fn(),
}));

vi.mock("../../store/store", () => ({
  default: (selector: (state: { backgroundColor: string }) => unknown) =>
    selector({ backgroundColor: "#ffffff" }),
}));

const fetchContentMock = vi.mocked(fetchContent);

const renderLearnContent = (file = "module1.md") =>
  render(
    <MemoryRouter initialEntries={["/learn/module1"]}>
      <Routes>
        <Route path="/" element={<div>Playground Home</div>} />
        <Route path="/learn/module1" element={<LearnContent file={file} />} />
      </Routes>
    </MemoryRouter>
  );

describe("LearnContent error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders an accessible error state with Retry and Exit learning actions when loading fails", async () => {
    fetchContentMock.mockRejectedValueOnce(new Error("Network error"));

    renderLearnContent();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to load lesson");
    expect(alert).toHaveTextContent("Failed to load content");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exit learning" })).toBeInTheDocument();
  });

  it("re-fetches and displays lesson content when Retry is clicked", async () => {
    fetchContentMock
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce("# Module 1\n\nWelcome to module 1.");

    renderLearnContent();

    const retryButton = await screen.findByRole("button", { name: "Retry" });
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(fetchContentMock).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole("heading", { name: "Module 1" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("navigates back to the playground when Exit learning is clicked from the error state", async () => {
    fetchContentMock.mockRejectedValueOnce(new Error("Offline"));

    renderLearnContent();

    const exitButton = await screen.findByRole("button", { name: "Exit learning" });
    fireEvent.click(exitButton);

    expect(await screen.findByText("Playground Home")).toBeInTheDocument();
  });
});
