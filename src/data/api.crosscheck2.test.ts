/**
 * Second cross-check (D130): rules the code had drifted from.
 */
import * as api from './api';
import { changeEffect } from '@/lib/suiteRules';
import { resetMockDb, setMockLatency } from './mock/store';

beforeAll(() => setMockLatency(0));
beforeEach(() => resetMockDb());

describe('screens/07: Known issue leaves out deleted tests', () => {
  it("a deleted test's failed result is not marked", async () => {
    const failed = (await api.listResults('run-12')).find((r) => r.status === 'failed')!;
    await api.deleteTests([failed.testId]);
    const [after] = await api.markKnownIssue([failed.id], { ticketRef: 'BUG-1' });
    expect(after).toBeUndefined();
    expect((await api.listResults('run-12')).find((r) => r.id === failed.id)?.knownIssue).toBeUndefined();
  });
});

describe('BR-PROVIDER-03 (D120): Reset settings leaves projects with no default model', () => {
  it('the first provider added after a reset sets it', async () => {
    await api.resetSettings();
    expect((await api.listProjects()).every((p) => p.defaultModel === '')).toBe(true);
    await api.saveProvider({ kind: 'anthropic', label: 'Anthropic', defaultModel: 'claude-sonnet-5-5' }, { apiKey: 'k' });
    expect((await api.listProjects()).every((p) => p.defaultModel === 'claude-sonnet-5-5')).toBe(true);
  });
});

describe('BR-VERSION-01 (D130): a note on row 1 is a change', () => {
  it('makes a new version without resetting the script', async () => {
    const tests = await api.listLibraryTests('p-qcfixer');
    const before = await api.getTest(tests.find((t) => t.testData && t.testData.rows.length > 0)!.id);
    const after = structuredClone(before);
    after.testData!.rows.find((r) => r.index === 1)!.note = 'Uses the shortest valid name';
    expect(changeEffect(before, after)).toMatchObject({ bumpVersion: true, resetScript: false });
  });
});
