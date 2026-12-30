import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { STEPS, FIRST_STEP, type DesignV2View } from "../types/designV2.types";

/** Entry point that opened the "Use with your AI agent" modal. */
export type AiAgentPanelOpener = "help" | "hero";

/** The two panes of the Data step's split screen. */
export type ModelDataPane = "model" | "data";
export type ModelDataPanes = Record<ModelDataPane, boolean>;

/** Last folder saved from Deploy's "Open in an editor" card. */
export interface SavedFolder {
  name: string;
  parent: string;
  revision: number;
}

/**
 * State for the design-v2 (step-based) layout.
 *
 * Kept separate from the main app store on purpose: v2 state stays
 * self-contained while sections are ported over, and the legacy store can be
 * retired without untangling it later.
 */
export interface DesignV2State {
  /** Current view: the welcome hero or one of the numbered steps. */
  view: DesignV2View;
  /** Whether the Text and Data steps show the rendered agreement (Preview) instead of their editors (Write). */
  previewOpen: boolean;
  /** Name of the template card picked on the Start step; null until the user picks one. */
  selectedTemplate: string | null;
  /** Which panes of the Data step are open; at least one always is. */
  modelDataPanes: ModelDataPanes;
  /** Whether the right-hand help rail is shown next to the editor steps. */
  helpRailOpen: boolean;
  /** Whether the "Use with your AI agent" panel modal is open. */
  aiAgentPanelOpen: boolean;
  /** Which entry point opened the modal, so closing restores focus to Help when needed. */
  aiAgentPanelOpener: AiAgentPanelOpener | null;
  /** Last folder saved from Deploy's "Open in an editor" card; cleared when the template changes or resets. */
  savedFolder: SavedFolder | null;

  setView: (view: DesignV2View) => void;
  /** Leave the welcome hero and open the first step. */
  start: () => void;
  goBack: () => void;
  goNext: () => void;
  setPreviewOpen: (open: boolean) => void;
  togglePreview: () => void;
  /** Pick a template card (or the blank template). */
  selectTemplate: (name: string | null) => void;
  /** Open or close one pane of the Data step. Closing the last open pane is ignored. */
  setPaneOpen: (pane: ModelDataPane, open: boolean) => void;
  setHelpRailOpen: (open: boolean) => void;
  setAiAgentPanelOpen: (open: boolean, opener?: AiAgentPanelOpener | null) => void;
  setSavedFolder: (folder: SavedFolder | null) => void;
  /**
   * Id of the run opened in the Simulate step (see LogicExecutionResult.id).
   * Null means "follow the latest run", which is what happens after every Send.
   */
  selectedRunId: string | null;
  /** Open one run in the Simulate step; pass null to follow the latest run again. */
  selectRun: (id: string | null) => void;
  /**
   * Back to a fresh flow: the welcome view, no template picked, editors
   * showing (not Preview), both Data panes open and the latest run followed.
   * The help rail is a layout preference, so it is left as the user set it.
   */
  resetFlow: () => void;
}

const stepIndexOf = (view: DesignV2View) => STEPS.findIndex((s) => s.id === view);

const INITIAL_FLOW = {
  view: "welcome",
  previewOpen: false,
  selectedTemplate: null,
  modelDataPanes: { model: true, data: true },
  aiAgentPanelOpen: false,
  aiAgentPanelOpener: null,
  selectedRunId: null,
  savedFolder: null,
} satisfies Partial<DesignV2State>;

const useDesignV2Store = create<DesignV2State>()(
  devtools(
    (set, get) => ({
      ...INITIAL_FLOW,
      helpRailOpen: true,

      setView: (view) => set({ view }, false, "designV2/setView"),
      start: () => set({ view: FIRST_STEP }, false, "designV2/start"),
      goBack: () => {
        const index = stepIndexOf(get().view);
        if (index > 0) set({ view: STEPS[index - 1].id }, false, "designV2/goBack");
      },
      goNext: () => {
        const index = stepIndexOf(get().view);
        if (index >= 0 && index < STEPS.length - 1) {
          set({ view: STEPS[index + 1].id }, false, "designV2/goNext");
        }
      },
      setPreviewOpen: (open) => set({ previewOpen: open }, false, "designV2/setPreviewOpen"),
      togglePreview: () =>
        set((state) => ({ previewOpen: !state.previewOpen }), false, "designV2/togglePreview"),
      selectTemplate: (name) =>
        set(
          (state) => (name === state.selectedTemplate ? state : { selectedTemplate: name, savedFolder: null }),
          false,
          "designV2/selectTemplate"
        ),
      setPaneOpen: (pane, open) =>
        set(
          (state) => {
            const panes = { ...state.modelDataPanes, [pane]: open };
            if (!panes.model && !panes.data) return state;
            return { modelDataPanes: panes };
          },
          false,
          "designV2/setPaneOpen"
        ),
      setHelpRailOpen: (open) => set({ helpRailOpen: open }, false, "designV2/setHelpRailOpen"),
      setAiAgentPanelOpen: (open, opener) =>
        set(
          (state) => ({
            aiAgentPanelOpen: open,
            aiAgentPanelOpener: opener !== undefined ? opener : state.aiAgentPanelOpener,
          }),
          false,
          "designV2/setAiAgentPanelOpen"
        ),
      setSavedFolder: (savedFolder) => set({ savedFolder }, false, "designV2/setSavedFolder"),
      selectRun: (id) => set({ selectedRunId: id }, false, "designV2/selectRun"),
      resetFlow: () =>
        set({ ...INITIAL_FLOW, modelDataPanes: { ...INITIAL_FLOW.modelDataPanes } }, false, "designV2/resetFlow"),
    }),
    { name: "DesignV2Store" }
  )
);

export default useDesignV2Store;
