/**
 * Safely reads a key from `window.localStorage`.
 * Accessing `window.localStorage` itself can throw `SecurityError` in
 * restricted contexts, and `localStorage` may be `undefined` in non-browser
 * test environments.
 */
export const safeGetStorageItem = (key: string): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

/**
 * Safely writes a key to `window.localStorage`, ignoring access or quota errors.
 */
export const safeSetStorageItem = (key: string, value: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(key, value);
  } catch {
    // Ignore storage access or quota errors
  }
};

/**
 * Safely removes a key from `window.localStorage`, ignoring access errors.
 */
export const safeRemoveStorageItem = (key: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
};

