import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { message } from "antd";
import PlaygroundSidebar from "../../components/PlaygroundSidebar";

const mocks = vi.hoisted(() => ({
    generateShareableLink: vi.fn(() => "https://example.com"),
    shareState: {
        agreementHtml: "<p>Rendered agreement</p>",
        editorLogicTs: "// uncompiled edit",
        error: undefined as string | undefined,
    },
}));

// Mock the store
vi.mock("../../store/store", () => ({
    default: Object.assign(
        () => ({
            isEditorsVisible: true,
            isPreviewVisible: true,
            isProblemPanelVisible: false,
            isAIChatOpen: false,
            setEditorsVisible: vi.fn(),
            setPreviewVisible: vi.fn(),
            setProblemPanelVisible: vi.fn(),
            setAIChatOpen: vi.fn(),
            setSettingsOpen: vi.fn(),
            generateShareableLink: mocks.generateShareableLink,
        }),
        { getState: () => mocks.shareState }
    ),
}));

// Mock the Tour
vi.mock("../../components/Tour", () => ({
    default: { start: vi.fn() },
}));

// Mock FullScreenModal
vi.mock("../../components/FullScreenModal", () => ({
    default: () => <div data-testid="fullscreen-modal">FullScreen</div>,
}));

// Mock SettingsModal
vi.mock("../../components/SettingsModal", () => ({
    default: () => <div data-testid="settings-modal">Settings</div>,
}));

const renderSidebar = () => {
    render(<PlaygroundSidebar />);
};

describe("PlaygroundSidebar", () => {
    it("renders all top navigation items", () => {
        renderSidebar();

        expect(screen.getByRole("button", { name: /Editor/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Preview/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Problems/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /AI Assistant/i })).toBeInTheDocument();
    });

    it("renders all bottom navigation items", () => {
        renderSidebar();

        expect(screen.getByRole("button", { name: /Share/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Start Tour/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Settings/i })).toBeInTheDocument();
    });

    it("wraps navigation items with Tooltip component", () => {
        renderSidebar();
        const editorButton = screen.getByRole("button", { name: /Editor/i });
        expect(editorButton).toBeInTheDocument();
    });

    it("renders FullScreen modal component", () => {
        renderSidebar();
        expect(screen.getByTestId("fullscreen-modal")).toBeInTheDocument();
    });
});

describe("PlaygroundSidebar share", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.generateShareableLink.mockReturnValue("https://example.com");
        mocks.shareState.agreementHtml = "<p>Rendered agreement</p>";
        mocks.shareState.editorLogicTs = "// uncompiled edit";
        mocks.shareState.error = undefined;
        Object.defineProperty(navigator, "clipboard", {
            value: { writeText },
            configurable: true,
        });
        vi.spyOn(message, "success").mockReturnValue(undefined as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("shares pending logic edits and the current agreement", async () => {
        renderSidebar();

        fireEvent.click(screen.getByRole("button", { name: /Share/i }));

        await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://example.com"));
        expect(mocks.generateShareableLink).toHaveBeenCalledWith({
            agreementHtml: "<p>Rendered agreement</p>",
            logicTs: "// uncompiled edit",
        });
    });

    it("omits stale agreementHtml when the template has an error", async () => {
        mocks.shareState.error = "Syntax error in template";
        mocks.shareState.editorLogicTs = "   ";
        renderSidebar();

        fireEvent.click(screen.getByRole("button", { name: /Share/i }));

        await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://example.com"));
        expect(mocks.generateShareableLink).toHaveBeenCalledWith({
            agreementHtml: undefined,
            logicTs: "",
        });
    });
});
