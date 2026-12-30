import { describe, it, expect, beforeAll } from 'vitest';
import useAppStore from '../../store/store';
import * as latePayment from '../../samples/latePaymentPenalty';

type Duration = { amount: number; unit: string };
type LogicInstance = {
  init: (data: unknown) => Promise<{ state: unknown }>;
  trigger: (
    data: unknown,
    request: unknown,
    state: unknown,
  ) => Promise<{ result: { penalty: number; sellerMayTerminate: boolean } }>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Late Payment Penalty sample logic', () => {
  let logic: LogicInstance;

  // Compiles the sample with the real template engine, as the browser does.
  beforeAll(async () => {
    useAppStore.setState({
      modelCto: latePayment.MODEL,
      templateMarkdown: latePayment.TEMPLATE,
      logicTs: latePayment.LOGIC,
    });
    await useAppStore.getState().compileLogic();
    const { compiledLogicJs, compilationErrors } = useAppStore.getState();
    expect(compilationErrors).toEqual([]);

    // Evaluates the compiled code the same way the sandbox worker does.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const LogicClass = (new Function(compiledLogicJs!) as () => new () => LogicInstance)();
    logic = new LogicClass();
  }, 60000);

  // Sends one request on a new contract, made the given number of days after payment was due.
  const trigger = async (penaltyDuration: Duration, termination: Duration, daysLate: number) => {
    const data = {
      ...latePayment.DATA,
      penaltyDuration: { ...latePayment.DATA.penaltyDuration, ...penaltyDuration },
      termination: { ...latePayment.DATA.termination, ...termination },
    };
    const due = Date.parse(latePayment.REQUEST.agreedPayment);
    const request = {
      ...latePayment.REQUEST,
      $timestamp: new Date(due + daysLate * DAY_MS).toISOString(),
    };
    const { state } = await logic.init(data);
    const { result } = await logic.trigger(data, request, state);
    return result;
  };

  // The invoice is 1000, each full penalty period costs 10.5% of it and the cap is 55%.
  it.each([
    { every: [2, 'days'], after: [15, 'days'], daysLate: 4, penalty: 210, terminate: false },
    { every: [2, 'days'], after: [15, 'days'], daysLate: 16, penalty: 550, terminate: true },
    { every: [2, 'weeks'], after: [15, 'days'], daysLate: 4, penalty: 0, terminate: false },
    { every: [2, 'weeks'], after: [15, 'weeks'], daysLate: 16, penalty: 105, terminate: false },
    { every: [48, 'hours'], after: [15, 'days'], daysLate: 4, penalty: 210, terminate: false },
    { every: [2880, 'minutes'], after: [15, 'days'], daysLate: 4, penalty: 210, terminate: false },
    { every: [172800, 'seconds'], after: [15, 'days'], daysLate: 4, penalty: 210, terminate: false },
    { every: [2, 'days'], after: [15, 'weeks'], daysLate: 105, penalty: 550, terminate: false },
    { every: [2, 'days'], after: [15, 'weeks'], daysLate: 106, penalty: 550, terminate: true },
  ] as const)(
    'every $every, terminate after $after, $daysLate days late',
    async ({ every, after, daysLate, penalty, terminate }) => {
      const result = await trigger(
        { amount: every[0], unit: every[1] },
        { amount: after[0], unit: after[1] },
        daysLate,
      );
      expect(result.penalty).toBeCloseTo(penalty);
      expect(result.sellerMayTerminate).toBe(terminate);
    },
  );

  it('rejects a duration unit it cannot convert', async () => {
    await expect(
      trigger({ amount: 1, unit: 'months' }, { amount: 15, unit: 'days' }, 4),
    ).rejects.toThrow('Unsupported duration unit: months');
  });
});
