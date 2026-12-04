import { describe, it, expect, beforeEach } from 'vitest';
import useAppStore from '../../store/store';

const MODEL_CTO = `namespace org.acme.offset@1.0.0

@template
concept OffsetContract {
  o String party
}`;

const TEMPLATE_MARKDOWN = 'Agreement for {{party}}.';

const VALID_LINE_1 = 'const validLine1: number = 1;';
const VALID_LINE_5 = '    const validLine5: number = 0;';
const VALID_LINE_12 = "    const validLine12: string = 'ok';";

const ERROR_LINE_1 = "const line1Error: number = 'not a number';";
const ERROR_LINE_5 = "    const line5Error: number = 'not a number';";
const ERROR_LINE_12 = '    const line12Error: boolean = 123;';

function buildLogicSource({
  line1 = VALID_LINE_1,
  line5 = VALID_LINE_5,
  line12 = VALID_LINE_12,
}: {
  line1?: string;
  line5?: string;
  line12?: string;
} = {}): string {
  return [
    line1, // Line 1
    '', // Line 2
    'class OffsetFixtureLogic extends TemplateLogic<any> {', // Line 3
    '  async init(_data: any) {', // Line 4
    line5, // Line 5
    '    return {', // Line 6
    "      state: { $class: 'org.accordproject.runtime@0.2.0.State', $identifier: 'offset-state' },", // Line 7
    '      events: [],', // Line 8
    '    };', // Line 9
    '  }', // Line 10
    '  async trigger(_data: any, _request: any, state: any) {', // Line 11
    line12, // Line 12
    '    return {', // Line 13
    "      result: { $class: 'org.accordproject.runtime@0.2.0.Response', $timestamp: '2026-01-01T00:00:00.000Z' },", // Line 14
    '      state,', // Line 15
    '      events: [],', // Line 16
    '    };', // Line 17
    '  }', // Line 18
    '}', // Line 19
    '', // Line 20
    'export default OffsetFixtureLogic;', // Line 21
  ].join('\n');
}

describe('useAppStore - compileLogic real engine line offset integration', () => {
  beforeEach(() => {
    useAppStore.setState({
      modelCto: MODEL_CTO,
      templateMarkdown: TEMPLATE_MARKDOWN,
      logicTs: buildLogicSource(),
      templateObject: null,
      compiledLogicJs: null,
      compiledModelCto: null,
      compilationErrors: [],
      isCompiling: false,
      isProblemPanelVisible: false,
    });
  });

  it('maps a real compilation error on line 1 to 1-based line 1', async () => {
    useAppStore.setState({ logicTs: buildLogicSource({ line1: ERROR_LINE_1 }) });

    await useAppStore.getState().compileLogic();

    const { compilationErrors, compiledLogicJs, isCompiling, isProblemPanelVisible } =
      useAppStore.getState();
    expect(isCompiling).toBe(false);
    expect(isProblemPanelVisible).toBe(true);
    expect(compiledLogicJs).toBeNull();
    expect(compilationErrors).toHaveLength(1);
    expect(compilationErrors[0]).toMatchObject({
      line: 1,
      column: 7,
      length: 10,
    });
    expect(compilationErrors[0].message).toBeTruthy();
  }, 60000);

  it('maps a real compilation error on line 5 to 1-based line 5', async () => {
    useAppStore.setState({ logicTs: buildLogicSource({ line5: ERROR_LINE_5 }) });

    await useAppStore.getState().compileLogic();

    const { compilationErrors, compiledLogicJs, isCompiling, isProblemPanelVisible } =
      useAppStore.getState();
    expect(isCompiling).toBe(false);
    expect(isProblemPanelVisible).toBe(true);
    expect(compiledLogicJs).toBeNull();
    expect(compilationErrors).toHaveLength(1);
    expect(compilationErrors[0]).toMatchObject({
      line: 5,
      column: 11,
      length: 10,
    });
    expect(compilationErrors[0].message).toBeTruthy();
  }, 60000);

  it('maps errors across lines 1, 5, and 12 with 1-based coordinates', async () => {
    useAppStore.setState({
      logicTs: buildLogicSource({
        line1: ERROR_LINE_1,
        line5: ERROR_LINE_5,
        line12: ERROR_LINE_12,
      }),
    });

    await useAppStore.getState().compileLogic();

    const { compilationErrors, compiledLogicJs, isCompiling, isProblemPanelVisible } =
      useAppStore.getState();
    expect(isCompiling).toBe(false);
    expect(isProblemPanelVisible).toBe(true);
    expect(compiledLogicJs).toBeNull();
    expect(compilationErrors).toHaveLength(3);
    expect(compilationErrors.map((err) => err.line)).toEqual([1, 5, 12]);
    expect(compilationErrors[0]).toMatchObject({
      line: 1,
      column: 7,
      length: 10,
    });
    expect(compilationErrors[1]).toMatchObject({
      line: 5,
      column: 11,
      length: 10,
    });
    expect(compilationErrors[2]).toMatchObject({
      line: 12,
      column: 11,
      length: 11,
    });
    for (const err of compilationErrors) {
      expect(err.message).toBeTruthy();
    }
  }, 60000);
});
