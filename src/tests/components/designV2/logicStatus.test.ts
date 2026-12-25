import { describe, expect, it } from "vitest";
import { logicStatus, type LogicStatus } from "../../../components/designV2/logicStatus";

const base = {
  editorLogicTs: "module.exports = class Greeting extends TemplateLogic {};",
  logicTs: "module.exports = class Greeting extends TemplateLogic {};",
  isCompiling: false,
  compilationErrors: [] as readonly unknown[],
  compiledLogicJs: null as string | null,
};

const state = (overrides: Partial<typeof base> = {}) => ({ ...base, ...overrides });
type LogicInput = Parameters<typeof logicStatus>[0];

describe("logicStatus", () => {
  const cases: Array<[string, LogicInput, LogicStatus]> = [
    [
      "is dirty when the editor differs, even if compiling, compiled, or failed",
      state({ editorLogicTs: `${base.logicTs}\n// edited`, isCompiling: true, compiledLogicJs: "compiled", compilationErrors: [{}] }),
      "dirty",
    ],
    [
      "is compiling when the editor matches the submitted source",
      state({ isCompiling: true, compiledLogicJs: "compiled", compilationErrors: [{}] }),
      "compiling",
    ],
    [
      "is compiled when compiled JS exists, even if errors came from running the logic",
      state({ compiledLogicJs: "compiled", compilationErrors: [{ message: "Execution Error: boom" }] }),
      "compiled",
    ],
    [
      "is failed when compilation reports an error",
      state({ compilationErrors: [{ message: "Type error" }] }),
      "failed",
    ],
    ["is notCompiled when the source has not been compiled", state(), "notCompiled"],
    [
      "is empty when both the editor and submitted source are empty",
      state({ editorLogicTs: "", logicTs: "" }),
      "empty",
    ],
  ];

  it.each(cases)("%s", (_description, input, expected) => {
    expect(logicStatus(input)).toBe(expected);
  });
});
