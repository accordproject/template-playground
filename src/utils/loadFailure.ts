import { createContext, useCallback, useContext } from "react";
import { Modal, message } from "antd";
import { APP_OFFLINE, loadFailureKind, offerReloadAfterUpdate, type ConfirmApi, type LoadFailureKind } from "./appUpdate";

/**
 * Where the reload dialog is shown. LoadFailureProvider (in the design v2
 * layout) supplies a host that stays mounted while the user changes step, so
 * an export that fails after they have moved on still gets its dialog. Without
 * a provider, antd's static Modal is used.
 */
export const LoadFailureContext = createContext<ConfirmApi | null>(null);

/**
 * Returns a handler for errors from code loaded on first use. For a file a
 * deploy removed it offers "Reload and keep my work"; offline it says so (a
 * toast, unless `toast: false`). It returns which of the two it was, or null
 * for any other error, which the caller reports as before.
 */
export const useLoadFailure = () => {
  const host = useContext(LoadFailureContext);
  return useCallback(
    (error: unknown, { toast = true }: { toast?: boolean } = {}): LoadFailureKind | null => {
      const kind = loadFailureKind(error);
      if (kind === "updated" || kind === "reconnected") offerReloadAfterUpdate(host ?? Modal, kind);
      else if (kind === "offline" && toast) void message.error(APP_OFFLINE.toast);
      return kind;
    },
    [host]
  );
};
