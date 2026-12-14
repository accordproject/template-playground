import type { ModalFuncProps } from "antd";
import useAppStore, { type ChainStep, type LogicExecutionResult } from "../store/store";

/*
 * Each deploy uploads the new build's content-hashed files and removes the
 * previous build's. A page opened before the deploy keeps running the old
 * build, so the first time it lazily imports a module (the PDF or .cta
 * export, a Learn page, an AI provider) that file is gone and the import
 * fails, every time. Reloading picks up the new build, but the editors'
 * contents are not persisted, so a plain reload would lose them; these
 * helpers reload into a share link of the work instead.
 *
 * The browser words an import that fails offline the same way, so that case
 * is told apart with navigator.onLine: there is nothing new to load, and a
 * reload would only reach the browser's offline page. Chromium remembers the
 * failed import for the life of the page, though, so trying again once back
 * online fails the same way and needs the reload after all; the dialog then
 * says so rather than blaming a deploy.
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
  reason: "the playground has been updated since this page was opened. Reload to carry on.",
} as const;

export const APP_OFFLINE = {
  title: "You're offline",
  content:
    "Part of the playground could not load without a connection. Reconnect, then reload: your template, model, data and logic come with you.",
  toast: "You're offline, so this could not load. Reconnect, then try again.",
  reason: "you're offline. Reconnect, then try again.",
} as const;

export const APP_RECONNECTED = {
  title: "You're back online",
  content:
    "Part of the playground could not load while you were offline, and it needs a reload to load now. Reload to carry on: your template, model, data and logic come with you.",
} as const;

/** Set when code failed to load offline; the next reload dialog explains that instead of a deploy. */
let failedWhileOffline = false;

/** Whether an error is a lazily imported module that could not be loaded. */
export const isChunkLoadError = (error: unknown): boolean => {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const lower = text.toLowerCase();
  return CHUNK_LOAD_ERRORS.some((wording) => lower.includes(wording));
};

export type LoadFailureKind = "updated" | "offline";

/**
 * Why code could not load: "offline" when the browser has no connection,
 * "updated" when a deploy removed the file, or null for any other error.
 */
export const loadFailureKind = (error: unknown): LoadFailureKind | null => {
  if (!isChunkLoadError(error)) return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    failedWhileOffline = true;
    return "offline";
  }
  return "updated";
};

/**
 * What a share link does not carry: the Simulate run, that is the contract
 * state (its chain persists in localStorage, which loading a link clears),
 * the runs listed in Simulate and the request as typed. Kept in
 * sessionStorage, so only this tab gets it back, and only when it reloads
 * into the very link it was saved with.
 */
const KEPT_RUN_KEY = "playgroundRunKeptOverReload";

interface KeptRun {
  link: string;
  requestJson: string;
  chain: ChainStep[];
  selectedChainIndex: number;
  history: LogicExecutionResult[];
}

/**
 * Reloads into a share link of the current sources, with the logic as edited
 * (the Deploy step's Share link carries the same). The playground loads a
 * `#data=` link on start, so the work survives the reload. If the link cannot
 * be made it reloads anyway: the page cannot recover without the new build.
 */
export const reloadKeepingWork = (): void => {
  try {
    const { generateShareableLink, editorLogicTs, requestJson, executionChain, selectedChainIndex, executionHistory } =
      useAppStore.getState();
    const url = generateShareableLink({ logicTs: editorLogicTs });
    window.history.replaceState(window.history.state, "", url);
    try {
      const kept: KeptRun = {
        link: url.split("#data=")[1] ?? "",
        requestJson,
        chain: executionChain,
        selectedChainIndex,
        history: executionHistory,
      };
      sessionStorage.setItem(KEPT_RUN_KEY, JSON.stringify(kept));
    } catch (error) {
      // Storage full or blocked: the sources still come back through the link.
      console.error("Could not keep the Simulate run before reloading:", error);
    }
  } catch (error) {
    console.error("Could not keep the work in the URL before reloading:", error);
  }
  window.location.reload();
};

/**
 * Called once a link has loaded on start. If this tab saved a Simulate run
 * for that same link before reloading, puts it back. The saved copy is
 * dropped either way, so it is used at most once.
 */
export const restoreRunKeptOverReload = (link: string): void => {
  let kept: KeptRun | null = null;
  try {
    const saved = sessionStorage.getItem(KEPT_RUN_KEY);
    sessionStorage.removeItem(KEPT_RUN_KEY);
    kept = saved ? (JSON.parse(saved) as KeptRun) : null;
  } catch {
    return; // blocked storage or a malformed copy: nothing to restore
  }
  if (!kept || kept.link !== link) return;
  const { setRequestJson, restoreExecutionChain } = useAppStore.getState();
  if (typeof kept.requestJson === "string") setRequestJson(kept.requestJson);
  if (Array.isArray(kept.chain)) restoreExecutionChain(kept.chain, kept.selectedChainIndex);
  if (Array.isArray(kept.history)) useAppStore.setState({ executionHistory: kept.history });
};

/** The part of Modal.useModal's API (or the static Modal) the dialog needs. */
export type ConfirmApi = { confirm: (config: ModalFuncProps) => unknown };

/** Offers the reload in a dialog. */
export const offerReloadAfterUpdate = (modal: ConfirmApi): void => {
  const notice = failedWhileOffline ? APP_RECONNECTED : APP_UPDATED;
  failedWhileOffline = false;
  void modal.confirm({
    title: notice.title,
    content: notice.content,
    okText: APP_UPDATED.reload,
    cancelText: APP_UPDATED.later,
    onOk: reloadKeepingWork,
  });
};
