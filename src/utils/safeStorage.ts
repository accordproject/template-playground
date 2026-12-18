/**
 * Web Storage access that never throws.
 *
 * Browsers throw `SecurityError` when cookies or site data are blocked, and
 * the store reads storage while its module is evaluated — before React mounts
 * the ErrorBoundary. Treating an unavailable store as "nothing stored" lets
 * the app start with its defaults instead of rendering a blank page.
 */

/** Reads a stored string, returning `null` when storage is unavailable or empty. */
export const readStoredValue = (key: string): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Stores a string; a failure only loses persistence, not the current session. */
export const writeStoredValue = (key: string, value: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked or full: the value still applies for this visit.
  }
};
