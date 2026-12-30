import { describe, it, expect } from "vitest";
import { DEFAULT_LOGIC_BOILERPLATE, logicDefinesInit } from "../../editors/logicSource";

const logicWith = (member: string, before = "") => `${before}
class Logic extends TemplateLogic<any> {
  ${member}
  async trigger(data: any) { return { result: {} }; }
}
export default Logic;
`;

describe("logicDefinesInit", () => {
  it.each([
    ["the starter logic", DEFAULT_LOGIC_BOILERPLATE],
    ["an async method", logicWith("async init(data: any) { return { state: {} }; }")],
    ["a method with a space before its parameters", logicWith("init (data: any) { return { state: {} }; }")],
    ["a generic method", logicWith("async init<T>(data: T) { return { state: {} }; }")],
    ["an arrow function property", logicWith("init = async (data: any) => ({ state: {} });")],
  ])("finds init written as %s", async (_name, source) => {
    expect(await logicDefinesInit(source)).toBe(true);
  }, 30_000);

  it.each([
    ["empty logic", ""],
    ["no mention of init", logicWith("")],
    ["a line comment", logicWith("", "// This template is stateless, so no init() is needed.")],
    ["a commented-out method", logicWith("/* async init(data: any) { return { state: {} }; } */")],
    ["a string", logicWith("note = 'call init() first';")],
    ["a call to a helper", logicWith("", "const init = () => 1;\ninit();")],
  ])("does not count %s", async (_name, source) => {
    expect(await logicDefinesInit(source)).toBe(false);
  }, 30_000);
});
