import type { ModalFuncProps } from "antd";
import useAppStore from "../store/store";

/*
 * Each deploy uploads the new build's content-hashed files and removes the
 * previous build's. A page opened before the deploy keeps running the old
 * build, so the first time it lazily imports a module (the PDF or .cta
 * export, a Learn page, an AI provider) that file is gone and the import
 * fails, every time. Reloading picks up the new build, but the editors'
 * contents are not persisted, so a plain reload would lose them; these
 * helpers reload into a share link of the work instead.
 */

/** How browsers word a dynamic import whose file could not be fetched. */
const CHUNK_LOAD_ERRORS = [
  "failed to fetch dynamically imported module", // Chromium
  "error loading dynamically imported module", // Firefox
  "importing a module script failed", // Safari
  "unable to preload css", // Vite's preload helper
];

export const APP_UPDATED = {
  title: "The playground has been updated",
  content:
    "A newer version was published after this page was opened, so part of it can no longer load. Reload to carry on: your template, model, data and logic come with you.",
  reload: "Reload and keep my work",
  later: "Not now",
} as const;

/** Whether an error is a lazily imported module that could not be loaded. */
export const isChunkLoadError = (error: unknown): boolean => {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const lower = text.toLowerCase();
  return CHUNK_LOAD_ERRORS.some((wording) => lower.includes(wording));
};

/**
 * Reloads into a share link of the current sources, with the logic as edited
 * (the Deploy step's Share link carries the same). The playground loads a
 * `#data=` link on start, so the work survives the reload. If the link cannot
 * be made it reloads anyway: the page cannot recover without the new build.
 */
export const reloadKeepingWork = (): void => {
  try {
    const { generateShareableLink, editorLogicTs } = useAppStore.getState();
    window.history.replaceState(window.history.state, "", generateShareableLink({ logicTs: editorLogicTs }));
  } catch (error) {
    console.error("Could not keep the work in the URL before reloading:", error);
  }
  window.location.reload();
};

/**
 * Offers the reload in a dialog. Takes the `modal` from Modal.useModal, so the
 * dialog follows the theme of the component that shows it.
 */
export const offerReloadAfterUpdate = (modal: { confirm: (config: ModalFuncProps) => unknown }): void => {
  void modal.confirm({
    title: APP_UPDATED.title,
    content: APP_UPDATED.content,
    okText: APP_UPDATED.reload,
    cancelText: APP_UPDATED.later,
    onOk: reloadKeepingWork,
  });
};
