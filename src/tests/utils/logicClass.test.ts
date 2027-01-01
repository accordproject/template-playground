import { describe, expect, it, vi } from "vitest";
import { findLogicClass } from "../../utils/logicClass";

// TypeScript loads on first use, which can take longer than the default 5 seconds.
vi.setConfig({ testTimeout: 20000 });

const BASE = "class TemplateLogic {}\n";
const FIRST = "class First extends TemplateLogic {}\n";

describe("findLogicClass", () => {
  it.each([
    ["export default Foo;", `${FIRST}class Second extends First {}\nexport default Second;`, "Second"],
    ["export default class Foo {}", `${FIRST}export default class Second extends First {}`, "Second"],
    ["export { Foo as default };", `${FIRST}class Second extends First {}\nexport { Second as default };`, "Second"],
    ["a default export above the other classes", `export default class Main extends TemplateLogic {}\n${FIRST}`, "Main"],
  ])("picks %s and leaves the code as it is", async (_form, source, name) => {
    const code = BASE + source;
    expect(await findLogicClass(code)).toEqual({ code, name });
  });

  it.each([
    ["an unnamed class", "export default class extends First { run() { return 'default'; } }"],
    ["an unnamed class with a comment", "export default /* waived */ class extends First { run() { return 'default'; } }"],
    ["an expression", "const wrap = (c) => c;\nexport default wrap(class extends First { run() { return 'default'; } });"],
  ])("names a default export that is %s", async (_form, source) => {
    // A following line that starts with a bracket must not join the class.
    const found = await findLogicClass(`${BASE}${FIRST}${source}\n[1].forEach(() => {});`);
    expect(found).not.toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the sandbox evaluates logic the same way
    const LogicClass = new Function(`${found!.code}\nreturn ${found!.name};`)() as new () => { run(): string };
    expect(new LogicClass().run()).toBe("default");
  });

  it("falls back to the first class that extends TemplateLogic", async () => {
    const code = `${BASE}class Helper {}\n${FIRST}export class Second extends TemplateLogic {}`;
    expect(await findLogicClass(code)).toEqual({ code, name: "First" });
  });

  it("ignores classes in comments and strings", async () => {
    const code = [
      "// class Old extends TemplateLogic {}",
      "/* export default class Older extends TemplateLogic {} */",
      "const note = `\nexport default class Fake extends TemplateLogic {}\n`;",
      "class Real extends TemplateLogic {}",
    ].join("\n");
    expect((await findLogicClass(code))?.name).toBe("Real");
  });

  it.each([["empty code", ""], ["no logic class", "class Helper {}"]])("returns null for %s", async (_case, code) => {
    expect(await findLogicClass(code)).toBeNull();
  });
});
