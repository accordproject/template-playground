const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const extractFromParsed = (parsed: unknown): string | null => {
  if (!isRecord(parsed)) return null;

  // Handle Google / Anthropic / OpenAI error structure: {"error":{"message":"..."}} or {"error":"..."}
  if (isRecord(parsed.error)) {
    if (typeof parsed.error.message === "string" && parsed.error.message) {
      try {
        const inner: unknown = JSON.parse(parsed.error.message);
        if (
          isRecord(inner) &&
          isRecord(inner.error) &&
          typeof inner.error.message === "string" &&
          inner.error.message
        ) {
          return inner.error.message;
        }
      } catch {
        // Not nested JSON; return the string message below
      }
      return parsed.error.message;
    }
  } else if (typeof parsed.error === "string" && parsed.error) {
    return parsed.error;
  }

  // Handle Mistral error structure: {"detail":"..."}
  if (typeof parsed.detail === "string" && parsed.detail) {
    return parsed.detail;
  }

  // Handle direct error message
  if (typeof parsed.message === "string" && parsed.message) {
    return parsed.message;
  }

  return null;
};

// Helper function to extract meaningful error message from complex error objects
export const extractErrorMessage = (error: Error | unknown): string => {
  if (!error) return "An unknown error occurred";

  const errorMessage = error instanceof Error ? error.message : String(error);

  // Try to extract JSON from the message (might be prefixed with error type/code)
  const jsonMatch = errorMessage.match(/\{.*\}/s);
  if (jsonMatch) {
    try {
      const extracted = extractFromParsed(JSON.parse(jsonMatch[0]));
      if (extracted) return extracted;
    } catch {
      // JSON parsing failed, continue
    }
  }

  // Try to parse the entire message as JSON (for cleanly formatted JSON errors)
  try {
    const extracted = extractFromParsed(JSON.parse(errorMessage));
    if (extracted) return extracted;
  } catch {
    // Not JSON, return as is
  }

  return errorMessage;
};
