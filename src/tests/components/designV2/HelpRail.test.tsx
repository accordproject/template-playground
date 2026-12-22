import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import HelpRail, { HelpRailReopen } from "../../../components/designV2/HelpRail";
import { HELP_RAIL } from "../../../components/designV2/constants";
import useDesignV2Store from "../../../store/designV2Store";

describe("Help rail focus", () => {
  beforeEach(() => {
    useDesignV2Store.setState({ helpRailOpen: true });
  });

  it("does not move focus on initial render", () => {
    render(<><button>Other control</button><HelpRailReopen /><HelpRail /></>);
    expect(document.activeElement).toBe(document.body);
  });

  it("moves focus to the replacement controls when closing and reopening", () => {
    render(<><HelpRailReopen /><HelpRail /></>);
    const close = screen.getByRole("button", { name: HELP_RAIL.close });
    close.focus();
    fireEvent.click(close);
    const reopen = screen.getByRole("button", { name: HELP_RAIL.reopen });
    expect(reopen).toHaveFocus();
    fireEvent.click(reopen);
    expect(screen.getByRole("button", { name: HELP_RAIL.close })).toHaveFocus();
  });

  it("does not move focus when the layout preference changes externally", () => {
    const { rerender } = render(<><button>Other control</button><HelpRailReopen /><HelpRail /></>);
    const other = screen.getByRole("button", { name: "Other control" });
    other.focus();
    rerender(<><button>Other control</button><HelpRailReopen /><HelpRail /></>);
    expect(other).toHaveFocus();
  });
});
