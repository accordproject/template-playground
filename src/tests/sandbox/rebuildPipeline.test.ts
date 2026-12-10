import { describe, it, expect } from "vitest";
import { generateCiceroMark, serializeRebuildError } from "../../sandbox/rebuildPipeline";
import * as helloworld from "../../samples/helloworld";

const FORMATTED_MODEL = `namespace hello@1.0.0

@template
concept Formatted {
    o String productName
    o DateTime startDate
}`;

const FORMATTED_DATA = {
  $class: "hello@1.0.0.Formatted",
  productName: "Beta",
  startDate: "2026-12-10T00:00:00Z",
};

/**
 * The four malformed variables the playground used to render as literal text.
 * Each one has to fail here, because that is the only place the app can tell
 * them apart from prose.
 */
const MALFORMED = [
  ["a stray quote inside the braces", 'Sold {{productName"}} to the buyer.'],
  ["a missing closing brace", "Sold {{productName to the buyer."],
  ["a single opening brace", "Sold {productName}} to the buyer."],
  ["an unterminated format quote", 'Sold on {{startDate as "D MMMM}} to the buyer.'],
] as const;

describe("generateCiceroMark", () => {
  it("renders a template to a CiceroMark document", async () => {
    const doc = (await generateCiceroMark(
      helloworld.TEMPLATE,
      helloworld.MODEL,
      JSON.stringify(helloworld.DATA),
    )) as { $class: string };
    expect(doc.$class).toContain("Document");
    const text = JSON.stringify(doc);
    const name = (helloworld.DATA as { name: string }).name;
    expect(text).toContain(name);
  }, 30_000);

  it("throws when the data does not match the model", async () => {
    await expect(
      generateCiceroMark(helloworld.TEMPLATE, helloworld.MODEL, JSON.stringify({ $class: "nope" })),
    ).rejects.toBeDefined();
  }, 30_000);

  it("renders a formatted variable", async () => {
    const doc = await generateCiceroMark(
      'Sold {{productName}} on {{startDate as "D MMMM YYYY"}}.',
      FORMATTED_MODEL,
      JSON.stringify(FORMATTED_DATA),
    );
    expect(JSON.stringify(doc)).toContain("10 December 2026");
  }, 30_000);

  it("still reports an unknown property, the way it always has", async () => {
    await expect(
      generateCiceroMark("Sold {{unknownField}}.", FORMATTED_MODEL, JSON.stringify(FORMATTED_DATA)),
    ).rejects.toThrow(/^Unknown property: unknownField File text\/grammar\.tem\.md line -1 column -1$/);
  }, 30_000);
});

describe("generateCiceroMark with a malformed variable", () => {
  it.each(MALFORMED)("throws for %s", async (_why, template) => {
    await expect(generateCiceroMark(template, FORMATTED_MODEL, JSON.stringify(FORMATTED_DATA))).rejects.toThrow(
      /^Malformed variable: /,
    );
  }, 30_000);

  it("reports it the way an unknown property is reported: same file, same position format", async () => {
    await expect(
      generateCiceroMark('Sold {{productName"}} to the buyer.', FORMATTED_MODEL, JSON.stringify(FORMATTED_DATA)),
    ).rejects.toThrow(
      /^Malformed variable: \{\{productName"\}\} to the buyer\. .* File text\/grammar\.tem\.md line 1 column 6$/,
    );
  }, 30_000);

  it("leaves a malformed variable inside an indented code block alone, as the parser does", async () => {
    const doc = await generateCiceroMark(
      'Example:\n\n    Signed by {{productName"}} here.\n',
      FORMATTED_MODEL,
      JSON.stringify(FORMATTED_DATA),
    );
    expect(JSON.stringify(doc)).toContain("productName");
  }, 30_000);

  it("leaves a malformed variable inside an HTML comment alone", async () => {
    const doc = await generateCiceroMark(
      "<!-- {{ -->\nSold {{productName}}.",
      FORMATTED_MODEL,
      JSON.stringify(FORMATTED_DATA),
    );
    expect(JSON.stringify(doc)).toContain("Beta");
  }, 30_000);

  it("still reports a malformed variable just outside an indented code block", async () => {
    await expect(
      generateCiceroMark(
        'Example:\n\n    plain code\nSigned by {{productName"}} here.',
        FORMATTED_MODEL,
        JSON.stringify(FORMATTED_DATA),
      ),
    ).rejects.toThrow(/^Malformed variable: /);
  }, 30_000);

  it("still reports a malformed variable just outside an HTML comment", async () => {
    await expect(
      generateCiceroMark("<!-- {{ -->\nSold {{productName\"}}.", FORMATTED_MODEL, JSON.stringify(FORMATTED_DATA)),
    ).rejects.toThrow(/^Malformed variable: /);
  }, 30_000);

  it("survives the hop out of the rendering sandbox as a message the store can show", async () => {
    let thrown: unknown;
    try {
      await generateCiceroMark('Sold {{productName"}} to the buyer.', FORMATTED_MODEL, JSON.stringify(FORMATTED_DATA));
    } catch (error: unknown) {
      thrown = error;
    }
    // The worker posts the serialized error to the page, where formatError
    // stringifies it: the message has to come through intact.
    const serialized = serializeRebuildError(thrown);
    expect(serialized).toContain("Malformed variable: {{productName\"}} to the buyer.");
    expect(serialized).toContain("File text/grammar.tem.md line 1 column 6");
  }, 30_000);
});

describe("serializeRebuildError", () => {
  it("keeps strings and stringifies Errors the way formatError does", () => {
    expect(serializeRebuildError("plain")).toBe("plain");
    expect(serializeRebuildError(new TypeError("boom"))).toBe("TypeError: boom");
  });

  it("recurses into arrays", () => {
    expect(serializeRebuildError(["a", new Error("b")])).toEqual(["a", "Error: b"]);
  });

  it("keeps the fields formatError reads from coded errors and drops the rest", () => {
    class EngineError extends Error {
      code = "E42";
      renderedMessage = "rendered";
      errors = [new Error("inner")];
      fileLocation = { start: () => 1 };
    }
    const serialized = serializeRebuildError(new EngineError("outer"));
    expect(serialized).toEqual({
      code: "E42",
      renderedMessage: "rendered",
      errors: ["Error: inner"],
      message: "outer",
    });
    expect(JSON.parse(JSON.stringify(serialized))).toEqual(serialized);
  });

  it("stringifies non-primitive fields so the result is cloneable", () => {
    const serialized = serializeRebuildError({ code: { nested: true }, renderedMessage: 12 });
    expect(serialized).toEqual({
      code: "[object Object]",
      renderedMessage: 12,
      errors: undefined,
      message: undefined,
    });
  });
});
