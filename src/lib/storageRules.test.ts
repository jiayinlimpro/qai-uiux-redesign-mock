import { describe, expect, it } from 'vitest';
import { runsToEvict, screenshotIdsOf } from './storageRules';

describe('BR-KEEP-01 screenshotIdsOf', () => {
  it('counts each screenshot once, every browser included', () => {
    const r = { steps: [{ screenshotId: 'a' }, { screenshotId: 'b' }, {}], perBrowser: [{ steps: [{ screenshotId: 'a' }, { screenshotId: 'c' }] }, {}] };
    expect(screenshotIdsOf([r] as never).size).toBe(3);
  });
});

describe('BR-KEEP-02 runsToEvict', () => {
  const e = [
    { runId: 'a', openedAt: '2026-11-01', bytes: 6 },
    { runId: 'b', openedAt: '2026-11-03', bytes: 6 },
    { runId: 'c', openedAt: '2026-11-02', bytes: 6 },
  ];
  it('removes the runs opened longest ago until under the limit', () => {
    expect(runsToEvict(e, 20)).toEqual([]);
    expect(runsToEvict(e, 12)).toEqual(['a']);
    expect(runsToEvict(e, 6)).toEqual(['a', 'c']);
  });
  it('never removes the run being opened', () => expect(runsToEvict(e, 6, 'a')).toEqual(['c', 'b']));
});
