/** The JSON inputs that init() and trigger() hand to the contract logic. */
export type ExecutionInput = "data" | "state" | "request";

type ParsedInputs = Partial<Record<ExecutionInput, object>>;

/**
 * Parses the inputs of a run before anything runs or is reset, in the order
 * data, state, request. Stops at the first one that isn't valid JSON and says
 * which it was; the inputs parsed before it are still returned.
 */
export function parseExecutionInputs(inputs: Partial<Record<ExecutionInput, string>>): {
  values: ParsedInputs;
  failed?: { input: ExecutionInput; error: unknown };
} {
  const values: ParsedInputs = {};
  for (const input of ["data", "state", "request"] as const) {
    const json = inputs[input];
    if (json === undefined) continue;
    try {
      values[input] = JSON.parse(json) as object;
    } catch (error) {
      return { values, failed: { input, error } };
    }
  }
  return { values };
}

/** Problem-panel message for template data that isn't valid JSON. */
export const invalidDataMessage = (error: unknown): string =>
  `Template data is not valid JSON: ${error instanceof Error ? error.message : String(error)}`;
