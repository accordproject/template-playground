/**
 * Helpers that turn the app store's model.cto error into Monaco markers for
 * the Concerto editor. Kept free of React so they can be unit-tested.
 */
import type * as monaco from "monaco-editor";

/** Errors that belong to model.cto: CTO syntax, validation, or Ciceros's @template decorator. */
const MODEL_ERROR = /^c:|Invalid CTO model|@template decorator/i;

/** Whether the store's error is about model.cto rather than the data or the text. */
export const isConcertoError = (error: string | undefined): boolean =>
  Boolean(error && error.split("\n").some((line) => MODEL_ERROR.test(line)));

export interface ConcertoErrorLocation {
  line: number;
  column: number;
}

/**
 * Line and column of the first located error in a Concerto message.
 * Concerto writes them lowercase ("File UNKNOWN line 4 column 3"); older
 * messages capitalise them, so the match ignores case. Null when the message
 * has no location, or a line below 1 that Monaco would reject.
 */
export const concertoErrorLocation = (message: string | undefined): ConcertoErrorLocation | null => {
  if (!message) return null;
  const match = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message);
  if (!match) return null;
  const line = Number(match[1]);
  const column = Number(match[2]);
  if (!Number.isSafeInteger(line) || line < 1) return null;
  return { line, column: Number.isSafeInteger(column) && column > 0 ? column : 1 };
};

/** Markers that underline the error's position in the model editor. */
export const concertoMarkers = (
  message: string | undefined,
  severity: monaco.MarkerSeverity,
): monaco.editor.IMarkerData[] => {
  const location = concertoErrorLocation(message);
  if (!message || !location) return [];
  return [
    {
      severity,
      startLineNumber: location.line,
      startColumn: location.column,
      endLineNumber: location.line,
      endColumn: location.column + 1,
      message,
    },
  ];
};
