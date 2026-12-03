import { describe, expect, it } from "vitest";
import { formatJson } from "../../utils/formatJson";

describe("formatJson", () => {
  it("preserves integers above Number.MAX_SAFE_INTEGER verbatim", () => {
    const input = '{"invoiceId":9007199254740993,"negativeId":-9007199254740993}';
    expect(formatJson(input)).toBe(
      '{\n  "invoiceId": 9007199254740993,\n  "negativeId": -9007199254740993\n}'
    );
  });

  it("matches JSON.stringify(obj, null, 2) for nested structures, empty containers, and escaped strings", () => {
    const input = '{"emptyObj":{},"emptyArr":[],"nested":{"text":"a: [1, 2], {x} \\"q\\"","items":[true,false,null,10.5]}}';
    expect(formatJson(input)).toBe(JSON.stringify(JSON.parse(input), null, 2));
  });

  it("preserves exponent and decimal number literals", () => {
    const input = '{"exp":1e25,"decimal":10.50}';
    expect(formatJson(input)).toBe('{\n  "exp": 1e25,\n  "decimal": 10.50\n}');
  });

  it("throws on invalid JSON", () => {
    expect(() => formatJson('{"invoiceId": }')).toThrow();
    expect(() => formatJson("   ")).toThrow();
  });
});
