import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import UseShare from "../../components/UseShare";
import useAppStore from "../../store/store";

describe("UseShare", () => {
  const originalGenerateShareableLink =
    useAppStore.getState().generateShareableLink;
  const writeTextMock = vi.fn().mockResolvedValue(undefined);
  const generateShareableLinkMock = vi
    .fn()
    .mockReturnValue("https://example.com/?data=abc");

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    useAppStore.setState({
      generateShareableLink: generateShareableLinkMock,
      agreementHtml: "<p>Rendered agreement</p>",
      logicTs: "// old compiled logic",
      editorLogicTs: "// new uncompiled edit",
      error: undefined,
    });
  });

  afterEach(() => {
    useAppStore.setState({
      generateShareableLink: originalGenerateShareableLink,
      error: undefined,
    });
  });

  it("shares uncompiled editorLogicTs edits instead of stale compiled logicTs", async () => {
    render(<UseShare />);

    fireEvent.click(screen.getByRole("button", { name: /share/i }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "https://example.com/?data=abc"
      );
    });

    expect(generateShareableLinkMock).toHaveBeenCalledWith({
      agreementHtml: "<p>Rendered agreement</p>",
      logicTs: "// new uncompiled edit",
    });
  });

  it("omits stale agreementHtml and clears logicTs when editor is empty and template has an error", async () => {
    useAppStore.setState({
      editorLogicTs: "   ",
      error: "Syntax error in template",
    });

    render(<UseShare />);

    fireEvent.click(screen.getByRole("button", { name: /share/i }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "https://example.com/?data=abc"
      );
    });

    expect(generateShareableLinkMock).toHaveBeenCalledWith({
      agreementHtml: undefined,
      logicTs: "",
    });
  });
});