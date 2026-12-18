import { describe, expect, it } from "vitest";
import { Parser } from "@accordproject/concerto-cto";
import { formatConcertoModel } from "../../utils/formatConcertoModel";
import { SAMPLES } from "../../samples";

const unformattedCto = `namespace org.example
asset Sample identified by sampleId {o String sampleId o String name optional}`;

const sameModel = (a: string, b: string) =>
  expect(Parser.parse(b, undefined, { skipLocationNodes: true })).toEqual(Parser.parse(a, undefined, { skipLocationNodes: true }));

const commentsIn = (cto: string) => cto.match(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g) ?? [];

const commentedCto = `/* Licensed under the Apache License, Version 2.0 */
namespace org.example@1.0.0 // the namespace

// Money comes from the shared models.
import org.accordproject.money@0.3.0.MonetaryAmount from https://models.accordproject.org/money@0.3.0.cto

/**
 * Who is billed.
 */
@template
concept Party {
     // The legal name, as in the contract.
  o String name     // never empty
  o MonetaryAmount   credit optional
  // Add new fields above this line.
} // end of Party

enum Unit { o KG // kilograms
  o LB }

// End of the model.
`;

describe("formatConcertoModel", () => {
  it("formats valid CTO while preserving model semantics", () => {
    const formatted = formatConcertoModel(unformattedCto);

    const inputAst = Parser.parse(unformattedCto, undefined, { skipLocationNodes: true });
    const outputAst = Parser.parse(formatted, undefined, { skipLocationNodes: true });

    expect(outputAst).toEqual(inputAst);
  });

  it("is stable when formatting already formatted CTO", () => {
    const once = formatConcertoModel(unformattedCto);
    const twice = formatConcertoModel(once);

    expect(twice).toBe(once);
  });

  it("throws for invalid CTO", () => {
    expect(() => formatConcertoModel("namespace org.example asset")).toThrow();
  });

  it("keeps every comment, next to the part of the model it belongs to", () => {
    const formatted = formatConcertoModel(commentedCto);

    expect(formatted).toContain("/* Licensed under the Apache License, Version 2.0 */\nnamespace org.example@1.0.0 // the namespace\n");
    expect(formatted).toContain("// Money comes from the shared models.\nimport org.accordproject.money@0.3.0.MonetaryAmount from https://models.accordproject.org/money@0.3.0.cto\n");
    expect(formatted).toContain("/**\n * Who is billed.\n */\n@template\nconcept Party {\n");
    expect(formatted).toContain("  // The legal name, as in the contract.\n  o String name // never empty\n  o MonetaryAmount credit optional\n");
    expect(formatted).toContain("}\n\n// End of the model.");
    expect(formatted).toContain("  // Add new fields above this line.\n} // end of Party\n");
    expect(formatted).toContain("  o KG // kilograms\n  o LB\n");
    expect(formatted.trimEnd().endsWith("// End of the model.")).toBe(true);
    expect(commentsIn(formatted)).toEqual(commentsIn(commentedCto).map((c) => c.trimEnd()));
  });

  it("keeps an empty line above a comment that starts a group", () => {
    const cto = `namespace org.example@1.0.0

concept Licence {
  /* licensee */
  o String licenseeName

  /* licensor */
  o String licensorName
}`;

    expect(formatConcertoModel(cto)).toBe(cto);
  });

  it("keeps a comment between a decorator and its concept outside the concept", () => {
    const formatted = formatConcertoModel(`namespace org.example@1.0.0
@template
// The fields the template text uses.
concept Agreement {
  o String party
}`);

    expect(formatted).toContain("// The fields the template text uses.\n@template\nconcept Agreement {\n  o String party\n}");
  });

  it("changes nothing but layout when the model has comments", () => {
    const formatted = formatConcertoModel(commentedCto);

    sameModel(commentedCto, formatted);
    expect(formatConcertoModel(formatted)).toBe(formatted);
  });

  it("does not mistake URLs, strings or regular expressions for comments", () => {
    const cto = `namespace org.example@1.0.0
import org.accordproject.time@0.3.0.Duration from https://models.accordproject.org/time@0.3.0.cto
concept Link {
  o String url default="https://example.com/a//b" // the address
  o String code regex=/^a\\/\\/b\\/*[/]$/
}`;
    const formatted = formatConcertoModel(cto);

    sameModel(cto, formatted);
    expect(commentsIn(formatted.replace(/"[^"]*"|https:\/\/\S+|regex=\/.*\/$/gm, ""))).toEqual(["// the address"]);
    expect(formatted).toContain('o String url default="https://example.com/a//b" // the address\n');
  });

  it.each(SAMPLES.map((s) => [s.NAME, s.MODEL] as const))("keeps the comments of the %s sample", (_name, model) => {
    const formatted = formatConcertoModel(model);

    sameModel(model, formatted);
    expect(commentsIn(formatted)).toEqual(commentsIn(model).map((c) => c.trimEnd()));
    expect(formatConcertoModel(formatted)).toBe(formatted);
  });
});
