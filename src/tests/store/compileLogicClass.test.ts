import { afterEach, describe, expect, it, vi } from "vitest";
import useAppStore from "../../store/store";
import * as latePayment from "../../samples/latePaymentPenalty";

/*
 * Which class of logic.ts Simulate runs. No mocks: the logic is compiled by
 * the real template engine, and the result is evaluated as the sandbox does.
 */

// TypeScript loads on first use, which can take longer than the default 5 seconds.
vi.setConfig({ testTimeout: 20000 });

interface LogicInstance {
  init(data: object): Promise<{ state: object }>;
  trigger(data: object, request: object, state: object): Promise<{ result: { penalty: number } }>;
}

const initialState = useAppStore.getState();
const DEFAULT_EXPORT = "export default LatePaymentLogic;";

/** Compiles `logicTs` in the store and returns the penalty its trigger() charges. */
const runPenalty = async (logicTs: string): Promise<number> => {
  useAppStore.setState({
    templateMarkdown: latePayment.TEMPLATE,
    modelCto: latePayment.MODEL,
    logicTs,
  });
  await useAppStore.getState().compileLogic();
  const { compilationErrors, compiledLogicJs } = useAppStore.getState();
  expect(compilationErrors).toEqual([]);

  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the sandbox evaluates it the same way
  const LogicClass = new Function(compiledLogicJs!)() as new () => LogicInstance;
  const logic = new LogicClass();
  const { state } = await logic.init(latePayment.DATA);
  const { result } = await logic.trigger(latePayment.DATA, latePayment.REQUEST, state);
  return result.penalty;
};

/** The sample's logic with its `export default` line replaced. */
const withDefaultExport = (replacement: string): string => {
  expect(latePayment.LOGIC).toContain(DEFAULT_EXPORT);
  return latePayment.LOGIC.replace(DEFAULT_EXPORT, replacement);
};

const WAIVED_BODY = `{
  async trigger(data: any, request: any, state: any) {
    const out: any = await super.trigger(data, request, state);
    out.result.penalty = 0;
    return out;
  }
}`;

describe("compileLogic: the class Simulate runs", () => {
  afterEach(() => {
    useAppStore.setState(initialState, true);
  });

  it("charges a penalty with the unchanged sample", async () => {
    expect(await runPenalty(latePayment.LOGIC)).toBeGreaterThan(0);
  }, 60000);

  it("runs the default export when it is a subclass of another logic class", async () => {
    const logicTs = withDefaultExport(
      `class WaivedPenaltyLogic extends LatePaymentLogic ${WAIVED_BODY}\nexport default WaivedPenaltyLogic;`,
    );
    expect(await runPenalty(logicTs)).toBe(0);
  }, 60000);

  it("runs a default export that has no name", async () => {
    const logicTs = withDefaultExport(`export default class extends LatePaymentLogic ${WAIVED_BODY}`);
    expect(await runPenalty(logicTs)).toBe(0);
  }, 60000);

  it("ignores a class that is only mentioned in a comment", async () => {
    const logicTs = latePayment.LOGIC.replace(
      "class LatePaymentLogic extends",
      "// Replaces class FlatFeeLogic extends TemplateLogic, our first version.\nclass LatePaymentLogic extends",
    );
    expect(logicTs).toContain("FlatFeeLogic");
    expect(await runPenalty(logicTs)).toBeGreaterThan(0);
  }, 60000);

  it("still runs logic that has no default export", async () => {
    expect(await runPenalty(withDefaultExport(""))).toBeGreaterThan(0);
  }, 60000);
});
