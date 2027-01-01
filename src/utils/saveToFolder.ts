/**
 * Writing a template out as a folder, through the File System Access API,
 * so an editor that opens local folders (vscode.dev, VS Code) can open it.
 * Only Chromium browsers implement the API; callers check `canSaveToFolder()`.
 */
import type { TemplateFile } from "./templateArchive";

/** The slice of FileSystemDirectoryHandle this module uses (also what tests fake). */
export interface DirectoryHandle {
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{ createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }> }>;
}

type PickerWindow = Window & {
  showDirectoryPicker?: (options?: { id?: string; mode?: "read" | "readwrite" }) => Promise<DirectoryHandle>;
};

export const canSaveToFolder = (): boolean =>
  typeof window !== "undefined" && typeof (window as PickerWindow).showDirectoryPicker === "function";

/** Asks the user for a parent folder. Rejects with an AbortError when they cancel. */
export const pickFolder = (): Promise<DirectoryHandle> => {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) throw new Error("This browser cannot save folders.");
  return picker.call(window, { id: "accord-template", mode: "readwrite" });
};

/**
 * `name`, or `name-2`, `name-3`… — the first that does not exist in
 * `parent` yet. Each save gets a fresh folder, so a file dropped from the
 * template (say its logic) never lingers from an earlier save, and nothing
 * the user put in an existing folder is overwritten.
 */
const MAX_COPIES = 99;

// Web Locks are not available in every browser or test environment. Keep a
// per-tab queue as a fallback so concurrent exports still claim distinct names.
let fallbackFolderLock = Promise.resolve();

const withFallbackFolderLock = async <T>(callback: () => Promise<T>): Promise<T> => {
  const previous = fallbackFolderLock;
  let release!: () => void;
  fallbackFolderLock = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await callback();
  } finally {
    release();
  }
};

export const freshFolderName = async (parent: DirectoryHandle, name: string): Promise<string> => {
  const exists = async (candidate: string) => {
    try {
      await parent.getDirectoryHandle(candidate);
      return true;
    } catch (error) {
      // NotFoundError: free. TypeMismatchError: a file has that name, so it is taken.
      // Anything else (say NotAllowedError) is the real failure, so report it.
      if (error instanceof DOMException && error.name === "NotFoundError") return false;
      if (error instanceof DOMException && error.name === "TypeMismatchError") return true;
      throw error;
    }
  };
  if (!(await exists(name))) return name;
  for (let n = 2; n <= MAX_COPIES; n++) {
    const candidate = `${name}-${n}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error(`There are already ${MAX_COPIES} copies of “${name}” in that folder — pick another one.`);
};

/**
 * Chooses and creates the destination while holding an origin-wide lock.
 * Folder existence checks and creation are separate File System Access API
 * calls, so two tabs could otherwise both choose the same free name.
 */
const createFreshFolder = async (parent: DirectoryHandle, name: string): Promise<DirectoryHandle> => {
  const create = async () => parent.getDirectoryHandle(await freshFolderName(parent, name), { create: true });
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  return locks?.request
    ? locks.request("accord-template-folder-export", create)
    : withFallbackFolderLock(create);
};

/**
 * Writes a template's files (exportTemplateFiles: the cicero Template's
 * package.json, grammar, models, logic and samples) into a new folder under
 * `parent` (see freshFolderName), creating sub-folders as needed. Returns
 * the folder's name.
 */
export const writeTemplateFiles = async (
  files: readonly TemplateFile[],
  parent: DirectoryHandle,
  folderName: string,
): Promise<string> => {
  const root = await createFreshFolder(parent, folderName);
  for (const { path, contents } of files) {
    const parts = path.split("/").filter(Boolean);
    const fileName = parts.pop();
    if (!fileName || parts.includes("..")) continue;
    let dir = root;
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
    const file = await dir.getFileHandle(fileName, { create: true });
    const writable = await file.createWritable();
    await writable.write(contents);
    await writable.close();
  }
  return root.name;
};

/**
 * Builds terminal commands for opening a saved template folder from its parent directory.
 * Saved folder names come from `templateSlug` (`[a-z0-9-]`, plus optional `-N` suffix),
 * so they contain no spaces, quotes, or leading hyphens.
 */
export const buildSavedFolderCommands = (folderName: string) => ({
  vscode: `code ${folderName}`,
  powershell: {
    claude: `cd -LiteralPath ${folderName}; if ($?) { claude }`,
  },
  bashZsh: {
    claude: `cd ${folderName} && claude`,
  },
});
