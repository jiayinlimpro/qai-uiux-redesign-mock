/**
 * Cross-check fixes (2026-12-01): features that each worked alone but broke together. One test per bug found.
 */
import * as api from './api';
import { getDb, getWorld, mutate, mutateWorld, resetMockDb, setMockLatency } from './mock/store';

const QC = 'p-qcfixer';
const CONTACT = ['t-cnt-01', 't-cnt-02', 't-cnt-03', 't-cnt-04'];
const editTest = async (id: string, change: Record<string, unknown>) => api.saveTest({ ...(await api.getTest(id)), ...change });
const manual = () => api.startManualRun({ projectId: QC, testIds: CONTACT, environmentId: 'env-uat', testedOn: 'Chrome' });

beforeAll(() => {
  setMockLatency(0);
  api.setRunSpeedForTests(5);
});
beforeEach(() => resetMockDb());

describe('teammates’ runs (BR-SYNC-11, decision A)', () => {
  it('this computer never drives a teammate’s run, and its controls refuse it', async () => {
    const run = { ...structuredClone(getDb().runs.find((r) => r.projectId === QC && r.state === 'completed')!), id: 'run-teammate', number: 99, state: 'running' as const, pulledAt: new Date().toISOString(), progress: { done: 0, total: 4 }, testIds: CONTACT };
    mutate((db) => {
      db.runs.push(run);
    });
    const scripts = getDb().tests.map((t) => t.script.state).join();
    await api.getRun(run.id); // wakes the engine
    await new Promise((r) => setTimeout(r, 80));
    expect(getDb().results.filter((r) => r.runId === run.id)).toEqual([]);
    expect(getDb().runs.find((r) => r.id === run.id)!.state).toBe('running');
    expect(getDb().tests.map((t) => t.script.state).join()).toBe(scripts);
    await expect(api.stopRun(run.id)).rejects.toThrow(/teammate/);
    await expect(api.resumeRun(run.id)).rejects.toThrow(/teammate/);
  });

  it('an unfinished run stays off other desktops; it arrives once finished; it can’t be tested on there', async () => {
    const run = await manual();
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'passed', durationMs: 1 });
    await api.switchUser('u-ali');
    const before = (await api.getSyncStatus(QC, { refresh: true }))!.resultsToGet;
    expect(before).toBe(0);
    await api.syncProject(QC);
    expect(getDb().runs.some((r) => r.id === run.id)).toBe(false);
    await api.switchUser('u-sam');
    await api.finishManualRun(run.id);
    await api.switchUser('u-ali');
    await api.syncProject(QC);
    expect(getDb().runs.find((r) => r.id === run.id)).toMatchObject({ state: 'completed' });
    await expect(api.saveManualResult(run.id, 't-cnt-02', { status: 'passed', durationMs: 1 })).rejects.toThrow(/teammate/);
  });

  it('a manual run’s number counts only this person’s runs', async () => {
    const own = Math.max(...getDb().runs.filter((r) => r.projectId === QC && !r.pulledAt).map((r) => r.number));
    expect((await manual()).number).toBe(own + 1);
  });
});

describe('manual results saved again before Finish (D113, D101)', () => {
  it('the cloud copy follows the last save; a Known issue mark never sticks to a pass', async () => {
    await api.markKnownIssue(['t-cnt-01'], { ticketRef: 'BUG-1' });
    await api.syncProject(QC);
    const run = await manual();
    const first = await api.saveManualResult(run.id, 't-cnt-01', { status: 'failed', reason: 'product_bug', found: 'Broken', durationMs: 1 });
    expect(getWorld().cloud.results.find((r) => r.id === first.id)).toMatchObject({ status: 'failed' });
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'passed', durationMs: 1 });
    const inCloud = getWorld().cloud.results.filter((r) => r.id === first.id);
    expect(inCloud).toHaveLength(1);
    expect(inCloud[0]).toMatchObject({ status: 'passed' });
    expect(inCloud[0]!.knownIssue).toBeUndefined();
    await api.finishManualRun(run.id);
    await api.syncProject(QC);
    const here = getDb().results.find((r) => r.id === first.id)!;
    expect(here.status).toBe('passed');
    expect(here.knownIssue).toBeUndefined();
  });
});

describe('holding back (D114)', () => {
  it('a held script stays even when a test goes up', async () => {
    const t = getDb().tests.find((x) => x.projectId === QC && x.location === 'suites' && x.script.state !== 'recorded' && x.id !== 't-cnt-01')!;
    mutate((db) => {
      const x = db.tests.find((y) => y.id === t.id)!;
      x.script = { state: 'recorded', fromRunId: 'run-12' };
    });
    await editTest('t-cnt-01', { title: 'Sam edit' });
    const key = `script:${t.id}`;
    expect((await api.getSyncStatus(QC, { refresh: true }))!.items.some((i) => i.key === key && i.direction === 'send')).toBe(true);
    const scriptRevisions = () => getWorld().cloud.revisions.filter((r) => r.kind === 'script' && r.itemId === t.id).length;
    const before = scriptRevisions();
    const out = await api.syncProject(QC, { hold: [key] });
    expect(out.kept).toBe(1);
    expect(scriptRevisions()).toBe(before);
  });

  it('a suite removal stays while the tests that left it are held back, so the cloud never has tests in a deleted suite', async () => {
    const suite = getDb().suites.find((s) => s.projectId === QC)!;
    const tests = getDb().tests.filter((t) => t.suiteId === suite.id && t.location === 'suites');
    for (const t of tests) await editTest(t.id, { suiteId: null });
    await api.deleteSuite(suite.id);
    const review = await api.getSyncReview(QC);
    expect(review.items.find((i) => i.key === `suite:${suite.id}`)!.needs!.length).toBe(tests.length);
    const out = await api.syncProject(QC, { hold: tests.map((t) => `test:${t.id}`) });
    expect(out.sent.some((x) => x.itemId === suite.id)).toBe(false);
    expect(out.kept).toBe(tests.length + 1);
    await api.switchUser('u-ali');
    await api.syncProject(QC);
    expect((await api.getSyncStatus(QC, { refresh: true }))!.items.filter((i) => i.direction === 'send')).toEqual([]); // nothing Ali didn't make
  });
});

describe('a Tester on a conflict (D106)', () => {
  it('Keep mine is never available to a Tester, so a teammate’s edit can’t be overwritten', async () => {
    await api.switchUser('u-ali');
    await editTest('t-cnt-01', { title: 'Ali edit, made while still an Editor' });
    await api.switchUser('u-sam');
    await editTest('t-cnt-01', { title: 'Sam renamed' });
    await api.syncProject(QC);
    mutateWorld((w) => {
      w.cloud.projects.find((p) => p.id === 'cp-qcfixer')!.members.find((m) => m.userId === 'u-ali')!.role = 'tester';
    });
    await api.switchUser('u-ali');
    const c = (await api.getSyncStatus(QC, { refresh: true }))!.items.find((i) => i.key === 'test:t-cnt-01')!;
    expect(c).toMatchObject({ direction: 'conflict', blocked: true });
    await expect(api.syncProject(QC, { resolutions: { 'test:t-cnt-01': 'keep_mine' } })).rejects.toThrow();
    const head = getWorld().cloud.revisions.filter((x) => x.kind === 'test' && x.itemId === 't-cnt-01').sort((a, b) => b.number - a.number)[0]!;
    expect((head.content as { title: string }).title).toBe('Sam renamed');
  });
});
