import { describe, expect, it } from "vitest";
import { concertoErrorLocation, concertoMarkers, isConcertoError } from "../../editors/concertoMarkers";

const SEVERITY = 8 as Parameters<typeof concertoMarkers>[1];

describe("isConcertoError", () => {
  it("matches errors from the CTO validator", () => {
    expect(isConcertoError('Error: Invalid CTO model: Expected "}" but "n" found. File UNKNOWN line 4 column 3')).toBe(true);
  });

  it("matches legacy c: errors and @template decorator errors", () => {
    expect(isConcertoError("c: model.cto line 3 column 1")).toBe(true);
    expect(isConcertoError("Error: The @template decorator is missing")).toBe(true);
  });

  it("does not match data or text errors", () => {
    expect(isConcertoError("Error: Invalid JSON data: Unexpected token } in JSON at position 4")).toBe(false);
    expect(isConcertoError("Error: text/grammar.tem.md line 2 column 1")).toBe(false);
    expect(isConcertoError(undefined)).toBe(false);
  });
});

describe("concertoErrorLocation", () => {
  it("reads the lowercase line and column Concerto writes", () => {
    expect(concertoErrorLocation('Expected "}" but "n" found. File UNKNOWN line 4 column 3')).toEqual({ line: 4, column: 3 });
  });

  it("reads older messages with capitalised Line and Column", () => {
    expect(concertoErrorLocation("Invalid CTO model: Line 10 Column 2")).toEqual({ line: 10, column: 2 });
  });

  it("returns null when the message has no location", () => {
    expect(concertoErrorLocation("Invalid CTO model: something is wrong")).toBeNull();
    expect(concertoErrorLocation(undefined)).toBeNull();
  });

  it("rejects a line below 1 and falls back to column 1", () => {
    expect(concertoErrorLocation("line 0 column 4")).toBeNull();
    expect(concertoErrorLocation("line 3 column 0")).toEqual({ line: 3, column: 1 });
  });
});

describe("concertoMarkers", () => {
  it("underlines the error column on its line", () => {
    expect(concertoMarkers("File UNKNOWN line 4 column 3", SEVERITY)).toEqual([
      {
        severity: SEVERITY,
        startLineNumber: 4,
        startColumn: 3,
        endLineNumber: 4,
        endColumn: 4,
        message: "File UNKNOWN line 4 column 3",
      },
    ]);
  });

  it("returns no markers when the error has no location", () => {
    expect(concertoMarkers("Invalid CTO model: something is wrong", SEVERITY)).toEqual([]);
    expect(concertoMarkers(undefined, SEVERITY)).toEqual([]);
  });
});
