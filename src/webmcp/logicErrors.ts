import type useAppStore from "../store/store";

/*
 * The store keeps logic compiler diagnostics and Simulate run failures in
 * one list, compilationErrors, and marks run failures with this prefix.
 * Until the two are stored apart (#1200), they are told apart here.
 */
const RUN_ERROR_PREFIX = "Execution Error: ";

type StoredError = ReturnType<typeof useAppStore.getState>["compilationErrors"][number];

export interface LogicDiagnostic {
  message: string;
  line?: number;
  column?: number;
}

/** The compiler's diagnostics, without run failures. */
export const compileErrors = (errors: StoredError[]): LogicDiagnostic[] =>
  errors
    .filter(({ message }) => !message.startsWith(RUN_ERROR_PREFIX))
    .map(({ message, line, column }) => ({ message, line, column }));

/** Why the latest Simulate run failed, or null. */
export const runError = (errors: StoredError[]): string | null =>
  errors.find(({ message }) => message.startsWith(RUN_ERROR_PREFIX))?.message.slice(RUN_ERROR_PREFIX.length) ?? null;
