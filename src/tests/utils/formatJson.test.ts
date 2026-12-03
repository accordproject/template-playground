import { describe, it, expect } from "vitest";
import { formatJson } from "../../utils/formatJson";

describe("formatJson", () => {
  it("preserves integers larger than Number.MAX_SAFE_INTEGER", () => {
    const input = '{"invoiceId":9007199254740993,"negative":-9007199254740993,"huge":123456789012345678901234567890}';
    expect(formatJson(input)).toBe(
      [
        "{",
        '  "invoiceId": 9007199254740993,',
        '  "negative": -9007199254740993,',
        '  "huge": 123456789012345678901234567890',
        "}",
      ].join("\n")
    );
  });

  it("matches JSON.stringify output for nested objects, arrays, and empty containers", () => {
    const sample = {
      $class: "org.acme.Contract",
      amount: 10.5,
      active: true,
      note: null,
      emptyObj: {},
      emptyArr: [],
      items: [1, { label: "a: b, c { [ ] }" }, false],
    };
    const compact = JSON.stringify(sample);
    expect(formatJson(compact)).toBe(JSON.stringify(sample, null, 2));
  });

  it("preserves escaped quotes and backslashes inside strings", () => {
    const input = '{"quote":"say \\"hello\\" \\\\ { [ ] } : , 9007199254740993"}';
    expect(formatJson(input)).toBe(
      '{\n  "quote": "say \\"hello\\" \\\\ { [ ] } : , 9007199254740993"\n}'
    );
  });

  it("collapses whitespace inside empty objects and arrays", () => {
    expect(formatJson('{ "a": {  \n  }, "b": [ \n ] }')).toBe(
      '{\n  "a": {},\n  "b": []\n}'
    );
  });

  it("throws on invalid JSON", () => {
    expect(() => formatJson('{"invoiceId": 9007199254740993,}')).toThrow(SyntaxError);
    expect(() => formatJson("{bad")).toThrow(SyntaxError);
    expect(() => formatJson("")).toThrow(SyntaxError);
  });
});
