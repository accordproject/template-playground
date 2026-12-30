import { useRef } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { Button } from "antd";
import "@testing-library/jest-dom";
import AiAgentPanel from "../../../components/designV2/AiAgentPanel";
import { WelcomeView } from "../../../components/designV2/views";
import { AGENT_PROMPT, AI_AGENT_PANEL, URLS, WELCOME } from "../../../components/designV2/constants";
import useDesignV2Store from "../../../store/designV2Store";
import { STEP_ID } from "../../../types/designV2.types";

describe("AiAgentPanel", () => {
  const writeText = vi.fn<[string], Promise<void>>();
  const setWebMcp = (value: unknown) =>
    Object.defineProperty(document, "modelContext", { value, configurable: true });

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    setWebMcp({ registerTool: vi.fn() });
    useDesignV2Store.setState({ view: STEP_ID.text, aiAgentPanelOpen: true });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "modelContext");
    useDesignV2Store.setState({ view: "welcome", aiAgentPanelOpen: false, aiAgentPanelOpener: null });
  });

  it("is not shown when closed", () => {
    useDesignV2Store.setState({ aiAgentPanelOpen: false });
    render(<AiAgentPanel />);
    expect(screen.queryByRole("dialog", { name: AI_AGENT_PANEL.title })).not.toBeInTheDocument();
  });

  it("renders all four sections in order with CopyAgentPromptButton when WebMCP is available past welcome", () => {
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });
    const headings = within(dialog).getAllByRole("heading", { level: 5 }).map((h) => h.textContent);

    expect(headings).toEqual([
      AI_AGENT_PANEL.inThisTab.heading,
      AI_AGENT_PANEL.onYourComputer.heading,
      AI_AGENT_PANEL.skills.heading,
      AI_AGENT_PANEL.inProduction.heading,
    ]);
    expect(within(dialog).getByRole("button", { name: new RegExp(AGENT_PROMPT.label) })).toBeInTheDocument();
  });

  it("hides the entire 'In this tab' section when WebMCP is unavailable", () => {
    setWebMcp(undefined);
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });
    const headings = within(dialog).getAllByRole("heading", { level: 5 }).map((h) => h.textContent);

    expect(headings).toEqual([
      AI_AGENT_PANEL.onYourComputer.heading,
      AI_AGENT_PANEL.skills.heading,
      AI_AGENT_PANEL.inProduction.heading,
    ]);
    expect(within(dialog).queryByRole("button", { name: new RegExp(AGENT_PROMPT.label) })).not.toBeInTheDocument();
  });

  it("hides the entire 'In this tab' section on the welcome screen even with WebMCP", () => {
    useDesignV2Store.setState({ view: "welcome" });
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });

    expect(within(dialog).queryByRole("heading", { name: AI_AGENT_PANEL.inThisTab.heading })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: new RegExp(AGENT_PROMPT.label) })).not.toBeInTheDocument();
  });

  it("points to Deploy's editor card without duplicating it, and links to skills and APAP safely", () => {
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });

    expect(within(dialog).getByText(AI_AGENT_PANEL.onYourComputer.description)).toBeInTheDocument();
    expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();

    const skillsLink = within(dialog).getByRole("link", { name: AI_AGENT_PANEL.skills.linkLabel });
    expect(skillsLink).toHaveAttribute("href", URLS.skills);
    expect(skillsLink).toHaveAttribute("target", "_blank");
    expect(skillsLink).toHaveAttribute("rel", "noopener noreferrer");

    const apapLink = within(dialog).getByRole("link", { name: AI_AGENT_PANEL.inProduction.repoLinkLabel });
    expect(apapLink).toHaveAttribute("href", URLS.apap);
    expect(apapLink).toHaveAttribute("target", "_blank");
    expect(apapLink).toHaveAttribute("rel", "noopener noreferrer");

    const mcpLink = within(dialog).getByRole("link", { name: AI_AGENT_PANEL.inProduction.mcpDocsLinkLabel });
    expect(mcpLink).toHaveAttribute("href", URLS.apapMcp);
    expect(mcpLink).toHaveAttribute("target", "_blank");
    expect(mcpLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(within(dialog).queryByText(/llms\.txt/i)).not.toBeInTheDocument();
  });

  it("copies the skills install command and shows success", async () => {
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });

    expect(within(dialog).getByText(AI_AGENT_PANEL.skills.command)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: AI_AGENT_PANEL.skills.copyLabel }));

    expect(await screen.findByText(AI_AGENT_PANEL.skills.copied)).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(AI_AGENT_PANEL.skills.command);
  });

  it("reports an error when copying the skills command fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });

    fireEvent.click(within(dialog).getByRole("button", { name: AI_AGENT_PANEL.skills.copyLabel }));
    expect(await screen.findByText(AI_AGENT_PANEL.skills.copyFailed)).toBeInTheDocument();
  });

  it("reports an error when the clipboard API is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(<AiAgentPanel />);
    const dialog = screen.getByRole("dialog", { name: AI_AGENT_PANEL.title });

    fireEvent.click(within(dialog).getByRole("button", { name: AI_AGENT_PANEL.skills.copyLabel }));
    expect(await screen.findByText(AI_AGENT_PANEL.skills.copyFailed)).toBeInTheDocument();
  });

  it("closes when clicking the modal close button", () => {
    render(<AiAgentPanel />);
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(useDesignV2Store.getState().aiAgentPanelOpen).toBe(false);
  });

  it("returns focus to the Help button after closing when opened from Help", async () => {
    useDesignV2Store.setState({ aiAgentPanelOpen: true, aiAgentPanelOpener: "help" });
    const Wrapper = () => {
      const helpButtonRef = useRef<HTMLElement>(null);
      return (
        <>
          <Button ref={helpButtonRef}>Help</Button>
          <AiAgentPanel helpButtonRef={helpButtonRef} />
        </>
      );
    };

    render(<Wrapper />);
    fireEvent.click(screen.getByRole("button", { name: /close/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Help" })).toHaveFocus();
    });
    expect(useDesignV2Store.getState().aiAgentPanelOpener).toBeNull();
  });
});

describe("WelcomeView hero note AI links", () => {
  beforeEach(() => {
    useDesignV2Store.setState({ view: "welcome", aiAgentPanelOpen: false, aiAgentPanelOpener: null });
  });

  it("links to VS Code tutorial, Agent Skills, APAP, and opens the AI agent panel", async () => {
    const Wrapper = () => {
      const helpButtonRef = useRef<HTMLElement>(null);
      return (
        <>
          <Button ref={helpButtonRef}>Help</Button>
          <WelcomeView onStart={vi.fn()} />
          <AiAgentPanel helpButtonRef={helpButtonRef} />
        </>
      );
    };
    render(<Wrapper />);

    const vscodeLink = screen.getByRole("link", { name: WELCOME.ideNoteLink });
    expect(vscodeLink).toHaveAttribute("href", URLS.vscodeTutorial);
    expect(vscodeLink).toHaveAttribute("target", "_blank");
    expect(vscodeLink).toHaveAttribute("rel", "noopener noreferrer");

    const skillsLink = screen.getByRole("link", { name: WELCOME.ideNoteSkillsLink });
    expect(skillsLink).toHaveAttribute("href", URLS.skills);
    expect(skillsLink).toHaveAttribute("target", "_blank");
    expect(skillsLink).toHaveAttribute("rel", "noopener noreferrer");

    const apapLink = screen.getByRole("link", { name: WELCOME.ideNoteApapLink });
    expect(apapLink).toHaveAttribute("href", URLS.apap);
    expect(apapLink).toHaveAttribute("target", "_blank");
    expect(apapLink).toHaveAttribute("rel", "noopener noreferrer");

    const heroButton = screen.getByRole("button", { name: WELCOME.ideNoteAgentPanel });
    expect(screen.queryByRole("dialog", { name: AI_AGENT_PANEL.title })).not.toBeInTheDocument();
    fireEvent.click(heroButton);
    expect(useDesignV2Store.getState().aiAgentPanelOpen).toBe(true);
    expect(useDesignV2Store.getState().aiAgentPanelOpener).toBe("hero");
    expect(screen.getByRole("dialog", { name: AI_AGENT_PANEL.title })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    await waitFor(() => {
      expect(useDesignV2Store.getState().aiAgentPanelOpener).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Help" })).not.toHaveFocus();
  });
});
