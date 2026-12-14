import { afterEach, describe, expect, it, vi } from "vitest";
import useAppStore from "../../store/store";
import * as counterLogic from "../../samples/counterLogic";

interface ExecutableLogic {
  trigger: (
    data: unknown,
    request: { increment?: number; amount?: number },
    state: unknown,
  ) => Promise<{ result: { newCount: number }; state: unknown; events: unknown[] }>;
}

const initialState = useAppStore.getState();
const modelA = counterLogic.MODEL;
const modelB = modelA.replace("o Integer increment", "o Integer amount");
const logicForModelA = `import type { ICounterRequest } from './generated/org.acme.counter@1.0.0';

class ModelBoundLogic extends TemplateLogic<any> {
  async trigger(data: any, request: ICounterRequest, state: any) {
    const newCount = request.increment ?? -999;
    return {
      result: {
        $class: 'org.acme.counter@1.0.0.CounterResponse',
        $timestamp: new Date().toISOString(),
        message: String(newCount),
        newCount,
      },
      state,
      events: [],
    };
  }
}`;
const logicForModelB = logicForModelA.replace(
  "request.increment ?? -999",
  "request.amount ?? -999",
);

describe("stale compiled logic", () => {
  afterEach(() => {
    useAppStore.setState(initialState, true);
    vi.restoreAllMocks();
  });

  it("blocks Model A logic for Model B, then executes after recompiling for Model B", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const executeCompiledLogic = vi.fn(
      async (code: string, method: string, args: unknown[]): Promise<unknown> => {
        if (method !== "trigger") throw new Error(`Unexpected method: ${method}`);
        // Match the worker's evaluation of the compiled JavaScript payload.
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        const LogicClass = (new Function(code) as () => new () => ExecutableLogic)();
        return new LogicClass().trigger(
          args[0],
          args[1] as { increment?: number; amount?: number },
          args[2],
        );
      },
    );

    useAppStore.setState({
      modelCto: modelA,
      templateMarkdown: counterLogic.TEMPLATE,
      logicTs: logicForModelA,
      editorLogicTs: logicForModelA,
      data: JSON.stringify(counterLogic.DATA),
      requestJson: JSON.stringify(counterLogic.REQUEST),
      executionState: "{}",
      isTemplateStateful: true,
      isContractInitialized: true,
      executionChain: [],
      selectedChainIndex: -1,
      executionHistory: [],
      executeInSandbox: executeCompiledLogic,
    });

    await useAppStore.getState().compileLogic();
    const compiledForModelA = useAppStore.getState().compiledLogicJs;
    expect(compiledForModelA).toBeTruthy();
    expect(useAppStore.getState().compiledModelCto).toBe(modelA);

    useAppStore.setState({
      requestJson: JSON.stringify({
        $class: "org.acme.counter@1.0.0.CounterRequest",
        amount: 7,
      }),
    });
    const modelUpdate = useAppStore.getState().setModelCto(modelB);

    expect(useAppStore.getState().compiledLogicJs).toBe(compiledForModelA);
    expect(useAppStore.getState().compiledModelCto).toBe(modelA);
    expect(useAppStore.getState().modelCto).toBe(modelB);

    await useAppStore.getState().triggerContract();
    expect(executeCompiledLogic).not.toHaveBeenCalled();
    expect(useAppStore.getState().compilationErrors[0].message).toContain(
      "Compiled logic is out of date with the current Concerto model",
    );

    await useAppStore.getState().initContract();
    expect(executeCompiledLogic).not.toHaveBeenCalled();

    await useAppStore.getState().setLogicTs(logicForModelB);
    await expect(modelUpdate).resolves.toBeUndefined();
    const compiledForModelB = useAppStore.getState().compiledLogicJs;
    expect(compiledForModelB).toBeTruthy();
    expect(compiledForModelB).not.toBe(compiledForModelA);
    expect(useAppStore.getState().compiledModelCto).toBe(modelB);

    await useAppStore.getState().triggerContract();

    expect(executeCompiledLogic).toHaveBeenCalledWith(
      compiledForModelB,
      "trigger",
      expect.any(Array),
    );
    expect(useAppStore.getState().executionResponse).toContain('"newCount": 7');
  }, 120_000);
});
