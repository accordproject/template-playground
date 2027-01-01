import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import Navbar from "../../components/Navbar";
import { MemoryRouter } from "react-router-dom";
import { StrictMode } from "react";
import { vi } from "vitest";

const renderNavbar = () => {
  render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>
  );
};

describe("Navbar", () => {
  it("removes resize listeners after a Strict Mode mount and unmount", () => {
    const addListener = vi.spyOn(window, "addEventListener");
    const removeListener = vi.spyOn(window, "removeEventListener");
    try {
      const { unmount } = render(
        <StrictMode>
          <MemoryRouter><Navbar /></MemoryRouter>
        </StrictMode>
      );
      unmount();

      const resizeListeners = addListener.mock.calls.filter(([event]) => event === "resize");
      expect(resizeListeners.length).toBeGreaterThan(0);
      for (const [, listener] of resizeListeners) {
        expect(removeListener).toHaveBeenCalledWith("resize", listener);
      }
    } finally {
      addListener.mockRestore();
      removeListener.mockRestore();
    }
  });

  it("renders logo and title on small screens", () => {
    renderNavbar();

    const logoImage = screen.getByRole("img", { name: /Template Playground/i });
    expect(logoImage).toBeInTheDocument();

    const title = screen.getByText(/Template Playground/i);
    expect(title).toBeInTheDocument();
  });

  it("renders Github link on all screens", () => {
    renderNavbar();

    const githubLink = screen.getByRole("link", { name: /Github/i });
    expect(githubLink).toBeInTheDocument();
  });

  it("shows hover effect on menu items", () => {
    renderNavbar();

    const homeMenuItem = screen
      .getByText(/Template Playground/i)
      .closest("div");

    expect(homeMenuItem).not.toHaveStyle({
      backgroundColor: "rgba(255, 255, 255, 0.1)",
    });
  });
});
