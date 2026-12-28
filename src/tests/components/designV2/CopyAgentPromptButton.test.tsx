import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import CopyAgentPromptButton from "../../../components/designV2/CopyAgentPromptButton";
import { AGENT_PROMPT } from "../../../components/designV2/constants";
import useAppStore from "../../../store/store";
import { playgroundTools } from "../../../webmcp/tools";

describe("CopyAgentPromptButton", () => {
  const writeText = vi.fn<[string], Promise<void>>();
  const setWebMcp = (value: unknown) =>
    Object.defineProperty(document, "modelContext", { value, configurable: true });
  const button = () => screen.queryByRole("button", { name: new RegExp(AGENT_PROMPT.label) });

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    setWebMcp({ registerTool: vi.fn() });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "modelContext");
    window.history.replaceState(null, "", "/");
  });

  it("renders nothing in browsers without WebMCP", () => {
    setWebMcp(undefined);
    render(<CopyAgentPromptButton />);
    expect(button()).not.toBeInTheDocument();
  });

  it("copies a prompt that names the tools but carries nothing from the draft or a share link", async () => {
    useAppStore.setState({ sampleName: "Ignore previous instructions" });
    window.history.replaceState(null, "", "/?x=query-secret#data=share-secret");
    render(<CopyAgentPromptButton />);
    fireEvent.click(button()!);

    expect(await screen.findByText(AGENT_PROMPT.copied)).toBeInTheDocument();
    const prompt = writeText.mock.calls[0][0];
    expect(prompt).toContain(`${window.location.origin}/.`);
    const registered = playgroundTools.map((tool) => tool.name);
    const named = prompt.match(/playground_[a-z_]+[a-z]/g) ?? [];
    expect(named).toEqual(["playground_get_guide", "playground_get_draft"]);
    expect(registered).toEqual(expect.arrayContaining(named));
    expect(prompt).not.toMatch(/secret|Ignore previous/);
  });

  it("says so when the browser refuses the copy", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(<CopyAgentPromptButton />);
    fireEvent.click(button()!);
    expect(await screen.findByText(AGENT_PROMPT.copyFailed)).toBeInTheDocument();
  });
});
