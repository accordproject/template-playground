/**
 * Which pane the app store's single `error` string belongs to.
 * Display-only: the message itself comes from the store's validators and the
 * Accord template engine, this just decides where to show it. CTO syntax
 * errors ("Invalid CTO model", legacy "c:" prefix) and the engine's
 * "@template decorator" errors are model problems; everything else (invalid
 * JSON, an instance that does not match the model) is a data problem.
 */
export const errorPane = (error: string | undefined): "model" | "data" | "text" | null => {
  if (!error) return null;
  const lines = error.split("\n");
  if (lines.some((l) => /^c:|Invalid CTO model|@template decorator/i.test(l))) return "model";
  if (lines.some((l) => /text\/grammar\.tem\.md|grammar\.tem\.md/i.test(l))) return "text";
  return "data";
};

/**
 * Whether the store's `error` stops the contract from running: init() and
 * trigger() need a valid model and data, but not a valid text.
 */
export const blocksExecution = (error: string | undefined): boolean => {
  const pane = errorPane(error);
  return pane === "model" || pane === "data";
};
