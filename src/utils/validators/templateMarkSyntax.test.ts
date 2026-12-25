import { describe, it, expect } from "vitest";
import { assertTemplateSyntax, findMalformedTemplateSyntax } from "./templateMarkSyntax";
import { SAMPLES } from "../../samples";

/**
 * The four shapes a malformed variable takes in practice. Each one renders as
 * literal text today, so each one has to be reported.
 */
const MALFORMED = [
  ["a stray quote inside the braces", 'Signed by {{exampleField"}} today.'],
  ["a missing closing brace", "Signed by {{exampleField today."],
  ["a single opening brace", "Signed by {exampleField}} today."],
  ["an unterminated format quote", 'Signed by {{productName as "D MMMM}} today.'],
] as const;

const WELL_FORMED = [
  ["a plain variable", "Signed by {{exampleField}} today."],
  ["a formatted variable", 'Dated {{startDate as "D MMMM YYYY"}} here.'],
  ["a variable with spaces inside the braces", "Signed by {{ exampleField }} today."],
  ["several variables on one line", "{{productName}} costs {{price}} on {{startDate}}."],
  ["a variable followed by a full stop", "Signed by {{exampleField}}."],
  ["an if block with else", "{{#if flag}}yes{{else}}no{{/if}}"],
  ["a clause block with an attribute", '{{#clause party as "org.accordproject.party.Party"}}x{{/clause}}'],
  ["a formula", "Total: {{% 1 + 1 %}}"],
  ["this", "Agreement {{this}}"],
] as const;

describe("findMalformedTemplateSyntax", () => {
  it.each(MALFORMED)("reports %s", (_why, template) => {
    expect(findMalformedTemplateSyntax(template)).not.toBeNull();
  });

  it.each(WELL_FORMED)("accepts %s", (_what, template) => {
    expect(findMalformedTemplateSyntax(template)).toBeNull();
  });

  it("points at the offending token, not the start of the line", () => {
    const found = findMalformedTemplateSyntax('Signed by {{exampleField"}} today.');
    expect(found).toMatchObject({ line: 1, column: 11, endColumn: 13 });
  });

  it("reports the line the malformed variable is on", () => {
    const found = findMalformedTemplateSyntax("Line one\nLine two\nSigned by {{exampleField today.");
    expect(found).toMatchObject({ line: 3, column: 11 });
  });

  it("names the text it could not read", () => {
    const found = findMalformedTemplateSyntax('Signed by {{exampleField"}} today.');
    expect(found?.message).toBe(
      'Malformed variable: {{exampleField"}} today. (expected {{name}} or {{name as "format"}})',
    );
  });

  it("reports a standalone variable opener", () => {
    const found = findMalformedTemplateSyntax("Signed by {{");
    expect(found?.message).toBe(
      'Malformed variable: {{ (expected {{name}} or {{name as "format"}})',
    );
    expect(found).toMatchObject({ line: 1, column: 11, endColumn: 13 });
  });

  it("reports a closing brace pair with no opening", () => {
    const found = findMalformedTemplateSyntax("Signed by {exampleField}} today.");
    expect(found?.message).toBe("Malformed variable: }} closes a variable that was never opened");
    expect(found).toMatchObject({ column: 24, endColumn: 26 });
  });

  it("leaves a `{{` inside a fenced code block alone, as the parser does", () => {
    const template = ["Write it like this:", "", "```", 'Signed by {{exampleField"}}', "```", "", "Done."].join("\n");
    expect(findMalformedTemplateSyntax(template)).toBeNull();
  });

  it("leaves a `{{` inside an inline code span alone", () => {
    expect(findMalformedTemplateSyntax('Write `{{exampleField"}}` to break it.')).toBeNull();
  });

  it("still reports a malformed variable after a code block", () => {
    const template = ["```", "plain {", "```", "Signed by {{exampleField today."].join("\n");
    expect(findMalformedTemplateSyntax(template)).toMatchObject({ line: 4 });
  });

  it("leaves a `{{` inside an indented code block alone", () => {
    const template = ["Example:", "", '    Signed by {{exampleField"}} here.', ""].join("\n");
    expect(findMalformedTemplateSyntax(template)).toBeNull();
  });

  it("leaves a `{{` inside a tab-indented code block alone", () => {
    const template = ["Example:", "", '\tSigned by {{exampleField"}} here.'].join("\n");
    expect(findMalformedTemplateSyntax(template)).toBeNull();
  });

  it("leaves a `{{` inside a code block nested in a list item alone", () => {
    const template = ["- an item", "", '      {{exampleField"}}', ""].join("\n");
    expect(findMalformedTemplateSyntax(template)).toBeNull();
  });

  it("does not treat an indented line that continues a paragraph as code", () => {
    // markdown-it reads this line as part of the paragraph, so a malformed
    // variable on it is passed through as text and has to be reported.
    const template = ["Some text", '    Signed by {{exampleField"}} here.'].join("\n");
    expect(findMalformedTemplateSyntax(template)).toMatchObject({ line: 2, column: 15 });
  });

  it("still reports a malformed variable just after an indented code block", () => {
    const template = ["Example:", "", "    plain code", 'Signed by {{exampleField"}} here.'].join("\n");
    expect(findMalformedTemplateSyntax(template)).toMatchObject({ line: 4 });
  });

  it("leaves a `{{` inside an HTML comment alone", () => {
    expect(findMalformedTemplateSyntax("<!-- {{ -->\nSigned by {{productName}}.")).toBeNull();
  });

  it("leaves a `{{` inside a multi-line HTML comment alone", () => {
    const template = ["<!--", '  {{exampleField"}}', "-->", "Signed by {{productName}}."].join("\n");
    expect(findMalformedTemplateSyntax(template)).toBeNull();
  });

  it("leaves the rest of the template alone when a comment is never closed", () => {
    expect(findMalformedTemplateSyntax("Signed by {{productName}}.\n<!-- {{")).toBeNull();
  });

  it("still reports a malformed variable just after an HTML comment", () => {
    const template = ["<!-- {{ -->", 'Signed by {{productName"}}.'].join("\n");
    expect(findMalformedTemplateSyntax(template)).toMatchObject({ line: 2, column: 11 });
  });

  it("reports a one-character name, which this grammar does not treat as a variable", () => {
    expect(findMalformedTemplateSyntax("Signed by {{a}} today.")).not.toBeNull();
  });

  it("does not report a single brace used as prose", () => {
    expect(findMalformedTemplateSyntax("A set: {a, b, c}.")).toBeNull();
  });
});

describe("assertTemplateSyntax", () => {
  it.each(MALFORMED)("throws for %s", (_why, template) => {
    expect(() => assertTemplateSyntax(template)).toThrow(/^Malformed variable: /);
  });

  it.each(WELL_FORMED)("returns for %s", (_what, template) => {
    expect(() => assertTemplateSyntax(template)).not.toThrow();
  });

  it("throws the template parser's own exception, with the template file and position", () => {
    let thrown: unknown;
    try {
      assertTemplateSyntax('Signed by {{exampleField"}} today.');
    } catch (error: unknown) {
      thrown = error;
    }
    expect((thrown as Error).name).toBe("TemplateException");
    expect((thrown as Error).message).toBe(
      'Malformed variable: {{exampleField"}} today. (expected {{name}} or {{name as "format"}}) ' +
        "File text/grammar.tem.md line 1 column 11",
    );
    expect((thrown as { fileLocation: unknown }).fileLocation).toMatchObject({
      start: { line: 1, column: 11 },
      end: { line: 1, column: 13 },
    });
  });
});

/**
 * A false positive here would report a problem on a template that works, which
 * is worse than the silence this check removes. The bundled samples are the
 * templates the playground ships, so every one of them must pass.
 */
describe("bundled samples", () => {
  it.each(SAMPLES.map((sample) => [sample.NAME, sample.TEMPLATE]))(
    "%s has no malformed variables",
    (_name, template) => {
      expect(findMalformedTemplateSyntax(template)).toBeNull();
    },
  );
});
