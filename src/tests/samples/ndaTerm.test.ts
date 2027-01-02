/**
 * The term the NDA sample calculates: calendar months from the effective date,
 * with the same result whatever time zone the logic runs in.
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';
import useAppStore from '../../store/store';
import * as nda from '../../samples/nda';

// Vitest runs test files in worker threads, where changing TZ has no effect,
// so the compiled logic runs in a child process started in the wanted zone.
const RUNNER = `
let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', async () => {
  const { js, runs } = JSON.parse(input);
  const logic = new (new Function(js)())();
  const results = [];
  for (const { data, request } of runs) {
    const { state } = await logic.init(data);
    const { result } = await logic.trigger(data, request, state);
    results.push({ expiresAt: state.expiresAt, covered: result.covered, message: result.message });
  }
  process.stdout.write(JSON.stringify(results));
});
`;

type ChildProcess = typeof import('node:child_process');

let execFileSync: ChildProcess['execFileSync'];
let compiledJs: string;

function run(zone: string, terms: { effectiveDate: string; months: number; disclosedAt: string }[]) {
  const runs = terms.map(({ effectiveDate, months, disclosedAt }) => ({
    data: { ...nda.DATA, effectiveDate, durationInMonths: months },
    request: { ...nda.REQUEST, disclosedAt },
  }));
  const output = execFileSync(process.execPath, ['-e', RUNNER], {
    input: JSON.stringify({ js: compiledJs, runs }),
    env: { ...process.env, TZ: zone },
    encoding: 'utf8',
  });
  return JSON.parse(output) as { expiresAt: string; covered: boolean; message: string }[];
}

beforeAll(async () => {
  // The Vite polyfill plugin stubs out Node built-ins, so ask for the real module
  ({ execFileSync } = await vi.importActual<ChildProcess>('node:child_process'));

  useAppStore.setState({ modelCto: nda.MODEL, templateMarkdown: nda.TEMPLATE, logicTs: nda.LOGIC });
  await useAppStore.getState().compileLogic();
  expect(useAppStore.getState().compilationErrors).toEqual([]);
  compiledJs = useAppStore.getState().compiledLogicJs!;
}, 60000);

describe.each(['UTC', 'America/New_York', 'Asia/Kolkata'])('NDA term in %s', (zone) => {
  it.each([
    ['2025-02-01T00:00:00Z', 24, '2027-02-01'],
    ['2025-02-01T00:00:00Z', 1, '2025-03-01'],
    // The target month is shorter than the effective day: the term ends on its last day
    ['2025-01-31T00:00:00Z', 1, '2025-02-28'],
    ['2025-03-31T00:00:00Z', 1, '2025-04-30'],
    ['2025-12-31T00:00:00Z', 2, '2026-02-28'],
    ['2024-01-31T00:00:00Z', 1, '2024-02-29'],
    ['2024-02-29T00:00:00Z', 12, '2025-02-28'],
  ])('from %s for %i months ends on %s', (effectiveDate, months, expected) => {
    const [result] = run(zone, [{ effectiveDate, months, disclosedAt: effectiveDate }]);
    expect(result.expiresAt).toBe(`${expected}T00:00:00.000Z`);
  });

  it('covers a disclosure up to the end of the term and not after it', () => {
    const term = { effectiveDate: '2025-02-01T00:00:00Z', months: 1 };
    const [atEnd, after] = run(zone, [
      { ...term, disclosedAt: '2025-03-01T00:00:00Z' },
      { ...term, disclosedAt: '2025-03-02T00:00:00Z' },
    ]);

    expect(atEnd.covered).toBe(true);
    expect(atEnd.message).toContain('covered until 01 March 2025');
    expect(after.covered).toBe(false);
    expect(after.message).toContain('expired on 01 March 2025');
  });
});
