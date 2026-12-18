import { describe, it, expect } from 'vitest';
import useAppStore from '../../store/store';
import { SAMPLES } from '../../samples';
import * as counterLogic from '../../samples/counterLogic';
import { describeLogicModel, scaffoldFromModel } from '../../editors/logicSource';
import { TemplateArchiveProcessor } from '@accordproject/template-engine';
import { templateFromContent } from '../../utils/templateArchive';

type LogicInstance = {
  init?: (data: unknown) => Promise<{ state?: unknown } | undefined>;
  trigger: (data: unknown, request: unknown, state: unknown) => Promise<{ result?: { $class?: string } }>;
};

/*
 * Compiles logic with the real template engine, as the browser does, and
 * returns the store state afterwards.
 */
async function compile(model: string, template: string, logic: string) {
  useAppStore.setState({ modelCto: model, templateMarkdown: template, logicTs: logic });
  await useAppStore.getState().compileLogic();
  return useAppStore.getState();
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// Evaluates the compiled code the same way the sandbox worker does.
const loadLogicClass = (code: string) =>
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  (new Function(code) as () => new () => LogicInstance)();

describe('samples with logic', () => {
  const logicSamples = SAMPLES.filter((s) => s.LOGIC);

  it('includes every sample that has logic', () => {
    expect(logicSamples.length).toBeGreaterThanOrEqual(6);
  });

  for (const sample of logicSamples) {
    it(`${sample.NAME} compiles and runs init and trigger`, async () => {
      const state = await compile(sample.MODEL, sample.TEMPLATE, sample.LOGIC!);
      expect(state.compilationErrors).toEqual([]);
      expect(state.compiledLogicJs).toBeTruthy();

      const LogicClass = loadLogicClass(state.compiledLogicJs!);
      const logic = new LogicClass();
      const data = clone(sample.DATA);

      const initResponse = typeof logic.init === 'function' ? await logic.init(data) : undefined;
      const request = clone(sample.REQUEST ?? {});
      const response = await logic.trigger(data, request, initResponse?.state);
      expect(response.result?.$class).toBeTruthy();
    }, 60000);
  }
});

describe('samples with logic in the template engine', () => {
  /*
   * A sample is a starting point for a template that is exported and run
   * elsewhere, so it must also pass the engine's own checks: its State,
   * Request and Response types must extend the runtime types, and what
   * init() and trigger() return must match the model.
   */
  for (const sample of SAMPLES.filter((s) => s.LOGIC)) {
    it(`${sample.NAME} runs init and trigger in the engine`, async () => {
      const template = await templateFromContent({
        templateMarkdown: sample.TEMPLATE,
        modelCto: sample.MODEL,
        logicTs: sample.LOGIC!,
      });
      const engine = new TemplateArchiveProcessor(template);
      const data = clone(sample.DATA);
      // Logic without an init() is stateless; the engine release in use needs #215 to init it.
      const initResponse = /\binit\s*\(/.test(sample.LOGIC!) ? await engine.init(data) : undefined;
      const response = await engine.trigger(data, clone(sample.REQUEST ?? {}), initResponse?.state);
      expect((response.result as { $class?: string } | undefined)?.$class).toBeTruthy();
    }, 60000);
  }
});

describe('the Logic step skeleton', () => {
  /*
   * A template without logic opens the Logic step on a skeleton built from
   * its model. It must compile as written, against every sample model, and
   * its init and trigger must run.
   */
  for (const sample of SAMPLES) {
    it(`compiles and runs for ${sample.NAME}`, async () => {
      const skeleton = scaffoldFromModel(describeLogicModel(sample.MODEL));
      const state = await compile(sample.MODEL, sample.TEMPLATE, skeleton);
      expect(state.compilationErrors).toEqual([]);
      expect(state.compiledLogicJs).toBeTruthy();

      const logic = new (loadLogicClass(state.compiledLogicJs!))();
      const data = clone(sample.DATA);
      const initResponse = await logic.init!(data);
      expect((initResponse?.state as { $class?: string } | undefined)?.$class).toBeTruthy();
      const response = await logic.trigger(data, clone(sample.REQUEST ?? {}), initResponse?.state);
      expect(response.result?.$class).toBeTruthy();
    }, 60000);
  }

  it('compiles and runs for a model with required DateTime fields on State and Response', async () => {
    const model = `namespace org.example.datetime@1.0.0

import org.accordproject.runtime@0.2.0.{Request,Response,State} from https://models.accordproject.org/accordproject/runtime@0.2.0.cto

@template
concept DateAgreement {
  o String party
}

transaction DateRequest extends Request {
  o DateTime requestedAt
}

transaction DateResponse extends Response {
  o DateTime respondedAt
}

asset DateState extends State {
  o DateTime initializedAt
}
`;
    const template = `Party: {{party}}`;
    const skeleton = scaffoldFromModel(describeLogicModel(model));
    const state = await compile(model, template, skeleton);
    expect(state.compilationErrors).toEqual([]);
    expect(state.compiledLogicJs).toBeTruthy();

    const logic = new (loadLogicClass(state.compiledLogicJs!))();
    const data = { $class: 'org.example.datetime@1.0.0.DateAgreement', party: 'Alice' };
    const initResponse = await logic.init!(data);
    const initState = initResponse?.state as { initializedAt?: unknown } | undefined;
    expect(typeof initState?.initializedAt).toBe('string');

    const response = await logic.trigger(
      data,
      { $class: 'org.example.datetime@1.0.0.DateRequest', requestedAt: new Date().toISOString() },
      initResponse?.state,
    );
    const result = response.result as { respondedAt?: unknown } | undefined;
    expect(typeof result?.respondedAt).toBe('string');
  }, 60000);
});

describe('compileLogic output', () => {
  it('strips the export marker TypeScript emits for type-only imports', async () => {
    const logic = `import type { ICounterRequest } from './generated/org.acme.counter@1.0.0';

class Logic extends TemplateLogic<any> {
  async trigger(data: any, request: ICounterRequest) {
    return {
      result: {
        $class: 'org.acme.counter@1.0.0.CounterResponse',
        $timestamp: new Date().toISOString(),
        message: 'ok',
        newCount: request.increment,
      },
      events: [],
    };
  }
}`;
    const state = await compile(counterLogic.MODEL, counterLogic.TEMPLATE, logic);
    expect(state.compilationErrors).toEqual([]);
    expect(state.compiledLogicJs).not.toMatch(/^export/m);
    expect(() => loadLogicClass(state.compiledLogicJs!)).not.toThrow();
  }, 60000);
});
