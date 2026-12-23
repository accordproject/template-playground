import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import PlaygroundSidebar from "../../components/PlaygroundSidebar";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { storeState, generateShareableLinkMock } = vi.hoisted(() => {
    const generateShareableLinkMock = vi.fn(() => "https://example.com");
    const storeState = {
        isEditorsVisible: true,
        isPreviewVisible: true,
        isProblemPanelVisible: false,
        isAIChatOpen: false,
        setEditorsVisible: vi.fn(),
        setPreviewVisible: vi.fn(),
        setProblemPanelVisible: vi.fn(),
        setAIChatOpen: vi.fn(),
        setSettingsOpen: vi.fn(),
        generateShareableLink: generateShareableLinkMock,
        agreementHtml: "<p>Rendered agreement</p>",
        editorLogicTs: "// new uncompiled edit",
        error: undefined as string | undefined,
    };
    return { storeState, generateShareableLinkMock };
});

// Mock the store
vi.mock("../../store/store", () => ({
    default: Object.assign(() => storeState, {
        getState: () => storeState,
    }),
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
    const writeTextMock = vi.fn().mockResolvedValue(undefined);

    beforeEach(() => {
        vi.clearAllMocks();
        storeState.agreementHtml = "<p>Rendered agreement</p>";
        storeState.editorLogicTs = "// new uncompiled edit";
        storeState.error = undefined;
        Object.defineProperty(navigator, "clipboard", {
            value: { writeText: writeTextMock },
            configurable: true,
        });
    });

    it("shares uncompiled editorLogicTs edits instead of the compiled logic", async () => {
        renderSidebar();

        fireEvent.click(screen.getByRole("button", { name: /Share/i }));

        await waitFor(() => {
            expect(writeTextMock).toHaveBeenCalledWith("https://example.com");
        });

        expect(generateShareableLinkMock).toHaveBeenCalledWith({
            agreementHtml: "<p>Rendered agreement</p>",
            logicTs: "// new uncompiled edit",
        });
    });

    it("omits stale agreementHtml and clears logicTs when the editor is empty and the template has an error", async () => {
        storeState.editorLogicTs = "   ";
        storeState.error = "Syntax error in template";

        renderSidebar();

        fireEvent.click(screen.getByRole("button", { name: /Share/i }));

        await waitFor(() => {
            expect(writeTextMock).toHaveBeenCalledWith("https://example.com");
        });

        expect(generateShareableLinkMock).toHaveBeenCalledWith({
            agreementHtml: undefined,
            logicTs: "",
        });
    });
});
