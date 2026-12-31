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

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const UNIT_MS = { seconds: 1000, minutes: 60 * 1000, hours: HOUR_MS };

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

  // Sends one request on a new contract, made the given time after payment was due.
  const trigger = async (
    penaltyDuration: Duration,
    termination: Duration,
    delayMs: number,
    fractionalPart = latePayment.DATA.fractionalPart,
  ) => {
    const data = {
      ...latePayment.DATA,
      fractionalPart,
      penaltyDuration: { ...latePayment.DATA.penaltyDuration, ...penaltyDuration },
      termination: { ...latePayment.DATA.termination, ...termination },
    };
    const due = Date.parse(latePayment.REQUEST.agreedPayment);
    const request = {
      ...latePayment.REQUEST,
      $timestamp: new Date(due + delayMs).toISOString(),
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
        daysLate * DAY_MS,
      );
      expect(result.penalty).toBeCloseTo(penalty);
      expect(result.sellerMayTerminate).toBe(terminate);
    },
  );

  // Clause 1: any fractional part of a {{fractionalPart}} counts as a full one.
  it.each([
    { fractionalPart: 'hours', hoursLate: 1, penalty: 0, terminate: false },
    { fractionalPart: 'hours', hoursLate: 1.5, penalty: 105, terminate: true },
    { fractionalPart: 'hours', hoursLate: 2.5, penalty: 105, terminate: true },
    { fractionalPart: 'days', hoursLate: 1, penalty: 550, terminate: true },
  ])(
    '2 hour periods, terminate after 1 hour, $hoursLate hours late, counted in $fractionalPart',
    async ({ fractionalPart, hoursLate, penalty, terminate }) => {
      const result = await trigger(
        { amount: 2, unit: 'hours' },
        { amount: 1, unit: 'hours' },
        hoursLate * HOUR_MS,
        fractionalPart,
      );
      expect(result.penalty).toBeCloseTo(penalty);
      expect(result.sellerMayTerminate).toBe(terminate);
    },
  );

  // A whole number of hours, minutes or seconds is not a whole number of days, so
  // dividing days by days can land just above or below the whole number.
  it.each([
    { unit: 'hours', every: 1, late: 5, penalty: 525 },
    { unit: 'hours', every: 7, late: 35, penalty: 525 },
    { unit: 'minutes', every: 9, late: 27, penalty: 315 },
    { unit: 'seconds', every: 13, late: 39, penalty: 315 },
  ] as const)(
    '$late $unit late is exact for periods of $every and a threshold of $late',
    async ({ unit, every, late, penalty }) => {
      const result = await trigger({ amount: every, unit }, { amount: late, unit }, late * UNIT_MS[unit], unit);
      expect(result.penalty).toBeCloseTo(penalty);
      expect(result.sellerMayTerminate).toBe(false);
    },
  );

  it.each([
    { penaltyUnit: 'months', fractionalPart: 'days', unknown: 'months' },
    { penaltyUnit: 'days', fractionalPart: 'day', unknown: 'day' },
  ])('rejects the unknown unit $unknown', async ({ penaltyUnit, fractionalPart, unknown }) => {
    await expect(
      trigger({ amount: 1, unit: penaltyUnit }, { amount: 15, unit: 'days' }, DAY_MS, fractionalPart),
    ).rejects.toThrow(`Unsupported duration unit: ${unknown}`);
  });
});
