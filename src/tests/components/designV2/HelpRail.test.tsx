import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom";
import HelpRail, { HelpRailReopen } from "../../../components/designV2/HelpRail";
import { HELP_RAIL } from "../../../components/designV2/constants";
import useDesignV2Store from "../../../store/designV2Store";
import { STEP_ID } from "../../../types/designV2.types";

type ActivationKey = "Enter" | " ";

const StepHelpRail = () => {
  const view = useDesignV2Store((state) => state.view);
  return (
    <div key={view}>
      <HelpRailReopen />
      <HelpRail />
    </div>
  );
};

const activateByKeyboard = (button: HTMLElement, key: ActivationKey): void => {
  // jsdom does not synthesize the native click from keyboard activation.
  fireEvent.keyDown(button, { key });
  if (key === "Enter") fireEvent.click(button);
  fireEvent.keyUp(button, { key });
  if (key === " ") fireEvent.click(button);
};

const renderHelpRail = () => (
  <>
    <button
      type="button"
      data-testid="step-navigation"
      onClick={() => {
        const currentView = useDesignV2Store.getState().view;
        const nextView = currentView === STEP_ID.text
          ? STEP_ID.modelData
          : currentView === STEP_ID.modelData
            ? STEP_ID.logic
            : STEP_ID.text;
        useDesignV2Store.getState().setView(nextView);
      }}
    >
      Step navigation
    </button>
    <StepHelpRail />
  </>
);

describe("HelpRail focus", () => {
  beforeEach(() => {
    useDesignV2Store.setState({ helpRailOpen: true, view: STEP_ID.text });
  });

  it.each(["Enter", " "] as const)("moves focus to ? Help when closed with %s", (key) => {
    render(renderHelpRail());
    const closeButton = screen.getByRole("button", { name: HELP_RAIL.close });
    closeButton.focus();

    expect(document.activeElement).toBe(closeButton);
    activateByKeyboard(closeButton, key);

    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: HELP_RAIL.reopen }));
  });

  it.each(["Enter", " "] as const)("moves focus to Close help when reopened with %s", (key) => {
    useDesignV2Store.setState({ helpRailOpen: false });
    render(renderHelpRail());
    const reopenButton = screen.getByRole("button", { name: HELP_RAIL.reopen });
    reopenButton.focus();

    expect(document.activeElement).toBe(reopenButton);
    activateByKeyboard(reopenButton, key);

    expect(screen.getByRole("complementary")).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: HELP_RAIL.close }));
  });

  it("does not focus Close help on initial open", () => {
    render(renderHelpRail());

    expect(screen.getByRole("button", { name: HELP_RAIL.close })).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it("does not focus ? Help on initial closed", () => {
    useDesignV2Store.setState({ helpRailOpen: false });
    render(renderHelpRail());

    expect(document.activeElement).toBe(document.body);
  });

  it("does not focus a later-mounted ? Help button after closing without it mounted", () => {
    const { rerender } = render(<HelpRail />);
    fireEvent.click(screen.getByRole("button", { name: HELP_RAIL.close }));

    rerender(<HelpRailReopen />);

    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: HELP_RAIL.reopen }));
  });

  it("does not focus a later-mounted Close help button after reopening without it mounted", () => {
    useDesignV2Store.setState({ helpRailOpen: false });
    const { rerender } = render(<HelpRailReopen />);
    fireEvent.click(screen.getByRole("button", { name: HELP_RAIL.reopen }));

    rerender(<HelpRail />);

    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: HELP_RAIL.close }));
  });

  it("does not steal focus when switching between Text, Data, and Logic", () => {
    render(renderHelpRail());
    const stepNavigation = screen.getByTestId("step-navigation");
    stepNavigation.focus();

    for (let step = 0; step < 3; step += 1) {
      fireEvent.click(stepNavigation);
      expect(document.activeElement).toBe(stepNavigation);
    }

    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: HELP_RAIL.close }));
  });
});
