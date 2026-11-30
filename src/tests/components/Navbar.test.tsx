import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import Navbar from "../../components/Navbar";
import { MemoryRouter } from "react-router-dom";
import useAppStore from "../../store/store";

const renderNavbar = () => {
  render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>
  );
};

describe("Navbar", () => {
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

  it("themes Help dropdown in light mode", () => {
    useAppStore.setState({ backgroundColor: "#ffffff" });
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: /Help/i }));
    const lightMenu = screen.getByTestId("navbar-dropdown-menu");
    expect(getComputedStyle(lightMenu).backgroundColor).toBe("rgb(255, 255, 255)");
  });

  it("themes Help dropdown in dark mode", () => {
    useAppStore.setState({ backgroundColor: "#121212" });
    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: /Help/i }));
    const darkMenu = screen.getByTestId("navbar-dropdown-menu");
    expect(getComputedStyle(darkMenu).backgroundColor).toBe("rgb(31, 31, 31)");
  });
});
