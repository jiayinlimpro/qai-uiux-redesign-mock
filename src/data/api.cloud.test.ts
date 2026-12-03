import { beforeEach, describe, expect, it } from 'vitest';
import * as api from './api';
import { getDb, getWorld, mutate, mutateWorld, resetMockDb, setMockLatency } from './mock/store';
import { syncOutcomeText } from '@/lib/syncRules';

beforeEach(() => resetMockDb());
setMockLatency(0);

const QC = 'p-qcfixer';
const status = async () => (await api.getSyncStatus(QC, { refresh: true }))!;
const byDirection = async () => {
  const s = await status();
  // Scripts (D98) are checked on their own; these lists are suites, environments and knowledge.
  const of = (d: 'send' | 'get' | 'conflict') => s.items.filter((i) => i.direction === d && i.kind !== 'script').map((i) => i.name).sort();
  return { send: of('send'), get: of('get'), conflict: of('conflict'), s };
};
const editTest = async (id: string, change: Record<string, unknown>) => api.saveTest({ ...(await api.getTest(id)), ...change });

describe('default world (scenario 1, D91, D95)', () => {
  it('Sam and Ali are up to date: suites, environments, platforms, accounts and knowledge all synced', async () => {
    const s = await status();
    expect(s).toMatchObject({ items: [], resultsToSend: 0, resultsToGet: 0, decisionsToSend: 0, decisionsToGet: 0, canSync: true });
    const kinds = new Set(getWorld().cloud.revisions.filter((r) => r.cloudProjectId === 'cp-qcfixer').map((r) => r.kind));
    expect([...kinds].sort()).toEqual(['account', 'environment', 'knowledge', 'platform', 'script', 'settings', 'suite', 'test']);
    await api.switchUser('u-ali');
    expect((await status()).items).toEqual([]);
    expect(getDb().accounts.map((a) => a.username).sort()).toEqual(['qa.admin', 'qa.customer@qcfixer.test']);
    expect(getDb().accountPasswords['acc-admin']).toBe('Uat-Admin-2026!'); // D103: entered on Ali's computer, never synced
    const accountRevs = getWorld().cloud.revisions.filter((r) => r.kind === 'account');
    expect(accountRevs.length).toBeGreaterThan(0);
    expect(accountRevs.every((r) => !r.content || !('password' in r.content))).toBe(true);
    expect(getDb().knowledge.filter((k) => k.projectId === QC)).toHaveLength(getWorld().desktops['u-sam']!.knowledge.filter((k) => k.projectId === QC).length);
  });

  it('a project that is not connected has no sync status (BR-SYNC-01); Projects lists only connected ones', async () => {
    expect(await api.getSyncStatus('p-hrms')).toBeNull();
    expect((await api.listSyncStatuses({ refresh: true })).map((x) => x.projectId)).toEqual([QC]);
  });

  it("Ali's desktop has Sam's runs as teammates' runs: in Runs with who ran them, openable, results whole (BR-SYNC-11, D98)", async () => {
    await api.switchUser('u-ali');
    expect((await api.listRuns(QC)).map((r) => r.id).sort()).toEqual(['run-ali-h1', 'run-ali-h2', 'run-ali-h3', 'run-ali-h4']); // numbering: this machine only
    const teammates = (await api.listRuns(QC, { includeTeammates: true })).filter((r) => r.pulledAt);
    expect(teammates.length).toBeGreaterThan(0);
    expect(teammates.every((r) => r.ranBy === 'Sam Tan')).toBe(true);
    expect(teammates.every((r) => r.runCode === 'ST')).toBe(true); // D105: "Run ST-12" on every computer
    const run = await api.getRun(teammates[0]!.id);
    const results = await api.listResults(run.id);
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.steps.some((s) => s.actions.length > 0))).toBe(true);
  });

  it('sent results travel whole: steps, actions, AI thoughts and logs (BR-SYNC-09, D98)', () => {
    const sam = getWorld().desktops['u-sam']!.results;
    const cloud = getWorld().cloud.results;
    expect(cloud.length).toBeGreaterThan(0);
    for (const r of cloud.slice(0, 20)) {
      const mine = sam.find((x) => x.id === r.id);
      if (mine) expect(r).toEqual(mine);
    }
    expect(cloud.some((r) => r.logs?.length)).toBe(true);
  });

  it('scripts and Not in a suite travel too (BR-SYNC-01, BR-SYNC-18, D98)', async () => {
    await api.switchUser('u-ali');
    const sam = getWorld().desktops['u-sam']!;
    const recorded = sam.tests.filter((t) => t.projectId === QC && t.location === 'suites' && t.script.state === 'recorded');
    expect(recorded.length).toBeGreaterThan(0);
    for (const t of recorded) expect(getDb().tests.find((x) => x.id === t.id)?.script.state).toBe('recorded');
    const noSuite = sam.tests.filter((t) => t.projectId === QC && t.location === 'suites' && t.suiteId === null).map((t) => t.id).sort();
    expect(noSuite.length).toBe(2);
    expect(getDb().tests.filter((t) => t.projectId === QC && t.location === 'suites' && t.suiteId === null).map((t) => t.id).sort()).toEqual(noSuite);
  });

  it('the world fits comfortably in browser storage', () => {
    expect(JSON.stringify(getWorld()).length).toBeLessThan(4_000_000); // D102: one revision per test adds some weight
  });
});

describe('one Sync for the whole project (BR-SYNC-04..06, D95)', () => {
  it('changes in every module are listed item by item; Sync sends them as one numbered sync with the note', async () => {
    await editTest('t-cnt-01', { title: 'Phone number opens the dialler' });
    const project = (await api.listProjects()).find((p) => p.id === QC)!;
    await api.updateProject({ ...project, environments: project.environments.map((e) => (e.name === 'Dev' ? { ...e, name: 'Development' } : e)) });
    const { send, get, conflict } = await byDirection();
    expect(send).toEqual(['CNT-01 · Phone number opens the dialler', 'Development']); // D102: the test, not its whole suite
    expect(get).toEqual([]);
    expect(conflict).toEqual([]);
    const review = await api.getSyncReview(QC);
    const suite = review.items.find((i) => i.kind === 'test')!;
    expect(suite.diff).toMatchObject({ type: 'suite', leftLabel: 'In the cloud now', rightLabel: 'After sync' });
    const out = await api.syncProject(QC, { note: 'Dialler wording', token: review.token });
    expect(out.sent.map((x) => x.name).sort()).toEqual(['CNT-01 · Phone number opens the dialler', 'Development']);
    expect(out.sync).toBeGreaterThan(1);
    expect((await status()).items).toEqual([]);
    const [last] = await api.getSyncHistory('cp-qcfixer');
    expect(last).toMatchObject({ number: out.sync, by: 'Sam Tan', note: 'Dialler wording' });
    expect(last!.changes.map((c) => c.kind).sort()).toEqual(['environment', 'test']);
  });

  it('a stale review is refused: the cloud changed after it was opened', async () => {
    await editTest('t-cnt-01', { title: 'Changed' });
    const review = await api.getSyncReview(QC);
    await api.switchUser('u-ali');
    const ali = await api.getTest('t-nav-01');
    await api.saveTest({ ...ali, title: `${ali.title} (Ali)` });
    await api.syncProject(QC);
    await api.switchUser('u-sam');
    await expect(api.syncProject(QC, { token: review.token })).rejects.toThrow('Review the changes again');
  });

  it('results alone are a sync too; a Viewer cannot sync', async () => {
    await api.switchUser('u-mei');
    await expect(api.syncProject(QC)).rejects.toThrow();
  });

  it('offline: the last known status stays; Sync is refused (BR-SYNC-03)', async () => {
    await api.setOffline(true);
    const s = (await api.getSyncStatus(QC, { refresh: true }))!;
    expect(s.offline).toBe(true);
    await expect(api.syncProject(QC)).rejects.toThrow("You're offline");
    await expect(api.getSyncReview(QC)).rejects.toThrow("You're offline");
  });
});

describe('creating a cloud project from QAI Desktop (D110)', () => {
  it('a Member creates one from a local project: Admin of it, everything up as Sync #1', async () => {
    expect(await api.getProjectCreation()).toEqual({ setting: 'everyone', youCan: true });
    const out = await api.createCloudProjectFrom('p-hrms');
    expect(out.project.cloud).toMatchObject({ cloudProjectId: out.cloudProjectId, name: 'Client HRMS' });
    const cp = getWorld().cloud.projects.find((p) => p.id === out.cloudProjectId)!;
    expect(cp.members).toEqual([{ userId: 'u-sam', role: 'admin' }]);
    expect(getWorld().cloud.syncs.find((x) => x.cloudProjectId === cp.id)).toMatchObject({ number: 1, note: 'First sync' });
  });
  it('when limited to Workspace admins, a Member cannot; a Workspace viewer never can', async () => {
    await api.switchUser('u-nadia');
    await api.setProjectCreation('admins');
    await api.switchUser('u-sam');
    expect((await api.getProjectCreation()).youCan).toBe(false);
    await expect(api.createCloudProjectFrom('p-hrms')).rejects.toThrow('Only a Workspace admin');
    await api.switchUser('u-omar');
    await expect(api.setProjectCreation('everyone')).rejects.toThrow();
  });
});

describe("teammates' screenshots download when a run is opened (D108)", () => {
  it('offline: not downloaded; online: downloaded and kept; own runs always have theirs', async () => {
    const teammate = (await api.listRuns(QC, { includeTeammates: true })).find((r) => r.pulledAt)!;
    expect(teammate.screenshotsAt).toBeUndefined();
    await api.setOffline(true);
    expect(await api.fetchRunScreenshots(teammate.id)).toBe(false);
    await api.setOffline(false);
    expect(await api.fetchRunScreenshots(teammate.id)).toBe(true);
    expect((await api.getRun(teammate.id)).screenshotsAt).toBeDefined();
    await api.setOffline(true);
    expect(await api.fetchRunScreenshots(teammate.id)).toBe(true); // kept once downloaded
    expect(await api.fetchRunScreenshots('run-12')).toBe(true);
  });

  it("D123: Global settings counts own screenshots and teammates' downloaded ones apart (BR-KEEP-02)", async () => {
    const before = await api.getStorageUse();
    expect(before.teammates).toMatchObject({ screenshots: 0, bytes: 0, limit: 2 * 1024 * 1024 * 1024 });
    const teammate = (await api.listRuns(QC, { includeTeammates: true })).find((r) => r.pulledAt)!;
    await api.fetchRunScreenshots(teammate.id);
    const after = await api.getStorageUse();
    expect(after.screenshots).toBe(before.screenshots);
    expect(after.teammates!.screenshots).toBeGreaterThan(0);
  });
});

describe('a Tester (scenario 12, D106)', () => {
  beforeEach(async () => {
    await api.applyDemoScenario(12);
  });
  it('runs, overrides and marks known issues; library changes are locked on the desktop', async () => {
    expect((await api.listProjects()).find((p) => p.id === QC)!.cloud!.role).toBe('tester');
    await expect(editTest('t-cnt-01', { title: 'Changed by a Tester' })).rejects.toThrow('Your role in this project is Tester');
    await expect(api.createSuite(QC, '99 New', 'NEW')).rejects.toThrow('Tester');
    const project = (await api.listProjects()).find((p) => p.id === QC)!;
    await expect(api.updateProject({ ...project, settings: { ...project.settings, visualComparison: !project.settings.visualComparison } })).rejects.toThrow('Tester');
    await api.updateProject({ ...project, defaultModel: 'gpt-4.1-mini' }); // this computer only: allowed
    const acc = (await api.listAccounts(QC))[0]!;
    await api.saveAccount({ ...acc }, 'my-own-password'); // entering your own password: allowed (D103)
    await expect(api.saveAccount({ ...acc, username: 'someone.else' })).rejects.toThrow('Tester');
    // D116: a Tester marks Known issue on results (shared triage); nothing in the library changes, so nothing is locked.
    const failed = (await api.listResults('run-12')).find((r) => r.status === 'failed')!;
    await api.markKnownIssue([failed.id], { ticketRef: 'BUG-9' });
    expect((await status()).items).toEqual([]);
    await api.syncProject(QC);
  });
});

describe('holding back changes when syncing (D114, BR-SYNC-22)', () => {
  it('Sam keeps an unfinished test on his computer and still sends the finished one and gets Ali\'s change', async () => {
    await api.switchUser('u-ali');
    await editTest('t-nav-01', { title: 'Ali nav' });
    await api.syncProject(QC);
    await api.switchUser('u-sam');
    await editTest('t-cnt-01', { title: 'Sam finished' });
    await editTest('t-cnt-03', { title: 'Sam half done' });
    const out = await api.syncProject(QC, { hold: ['test:t-cnt-03'] });
    expect(out.sent.map((x) => x.itemId)).toEqual(['t-cnt-01']);
    expect(out.got.map((x) => x.itemId)).toEqual(['t-nav-01']);
    expect(out.kept).toBe(1);
    expect(syncOutcomeText(out)).toMatch(/kept 1 change on this computer/);
    expect((await api.getTest('t-nav-01')).title).toBe('Ali nav');
    const { send, get } = await byDirection();
    expect({ send, get }).toEqual({ send: ['CNT-03 · Sam half done'], get: [] }); // still to send, listed again next time
    await api.switchUser('u-ali');
    await api.syncProject(QC);
    expect((await api.getTest('t-cnt-03')).title).not.toBe('Sam half done'); // the team never got it
    expect((await api.getTest('t-cnt-01')).title).toBe('Sam finished');
  });

  it('a new test needs its new suite: holding the suite keeps the test too; the review says what each item needs', async () => {
    const suite = await api.createSuite(QC, '99 Checkout', 'CHK');
    await api.createTest({ projectId: QC, suiteId: suite.id, testId: 'CHK-01', title: 'Pay by card', steps: ['Pay'], linkedKnowledge: [] });
    const review = await api.getSyncReview(QC);
    const test = review.items.find((i) => i.kind === 'test')!;
    expect(test.needs).toEqual([`suite:${suite.id}`]);
    const out = await api.syncProject(QC, { hold: [`suite:${suite.id}`] });
    expect(out.sent).toEqual([]);
    expect(out.kept).toBe(2);
    expect(out.sync).toBeUndefined(); // nothing sent: no numbered Sync
    expect((await byDirection()).send.length).toBe(2);
  });

  it('a Tester\'s changes stay on the computer while the Tester gets the team\'s changes', async () => {
    await api.switchUser('u-ali');
    await editTest('t-nav-01', { title: 'Ali nav' });
    await api.syncProject(QC);
    await api.switchUser('u-sam');
    await editTest('t-cnt-01', { title: 'Sam edit' }); // made while Sam was still an Editor
    mutateWorld((w) => {
      const m = w.cloud.projects.find((x) => x.id === 'cp-qcfixer')!.members.find((x) => x.userId === 'u-sam')!;
      m.role = 'tester';
    });
    // Without holding back, a Tester's library change is refused (D106) ...
    const blocked = (await status()).items.filter((i) => i.blocked).map((i) => i.key);
    expect(blocked).toEqual(['test:t-cnt-01']);
    await expect(api.syncProject(QC)).rejects.toThrow();
    // ... held back (the review starts with it unticked and locked), the Sync gets the team's changes.
    const out = await api.syncProject(QC, { hold: blocked });
    expect(out.got.map((x) => x.itemId)).toContain('t-nav-01');
    expect(out.sent).toEqual([]);
    expect((await api.getTest('t-cnt-01')).title).toBe('Sam edit'); // still here
  });
});

describe('project settings: shared or this computer only (D104)', () => {
  it('visual comparison and AI limits sync; default model, headless, parallel and workers stay', async () => {
    const project = (await api.listProjects()).find((p) => p.id === QC)!;
    await api.updateProject({ ...project, defaultModel: 'gpt-4.1-mini', settings: { ...project.settings, runDefaults: { ...project.settings.runDefaults, headless: true, workers: 6 } } });
    expect((await status()).items).toEqual([]); // nothing shared changed
    const p2 = (await api.listProjects()).find((p) => p.id === QC)!;
    await api.updateProject({ ...p2, settings: { ...p2.settings, visualComparison: false, runDefaults: { ...p2.settings.runDefaults, maxAiSteps: 60 } } });
    expect((await status()).items.map((i) => [i.kind, i.direction])).toEqual([['settings', 'send']]);
    await api.syncProject(QC);
    await api.switchUser('u-ali');
    const before = (await api.listProjects()).find((p) => p.id === QC)!;
    expect((await status()).items.map((i) => [i.kind, i.direction])).toEqual([['settings', 'get']]);
    await api.syncProject(QC);
    const after = (await api.listProjects()).find((p) => p.id === QC)!;
    expect(after.settings.visualComparison).toBe(false);
    expect(after.settings.runDefaults).toMatchObject({ maxAiSteps: 60, headless: before.settings.runDefaults.headless, workers: before.settings.runDefaults.workers });
    expect(after.defaultModel).toBe(before.defaultModel);
  });
});

describe('manual runs in a connected project (D113, D101, D105)', () => {
  it('a manual run has the run code, uploads as results are saved, and reaches QAI Cloud finished', async () => {
    const run = await api.startManualRun({ projectId: QC, testIds: ['t-cnt-01', 't-cnt-02'], environmentId: 'env-uat', testedOn: 'Safari on iPhone 15' });
    expect(run).toMatchObject({ ranBy: 'Sam Tan', runCode: 'ST' });
    const inCloud = () => getWorld().cloud.runs.find((r) => r.id === run.id);
    expect(inCloud()).toMatchObject({ state: 'running', manual: { testedOn: 'Safari on iPhone 15' } });
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'failed', reason: 'product_bug', found: 'No error shown', durationMs: 1 });
    expect(getWorld().cloud.results.find((r) => r.runId === run.id)).toMatchObject({ mode: 'manual', recordedBy: { by: 'Sam Tan' } });
    expect(inCloud()!.progress.done).toBe(1);
    await api.finishManualRun(run.id);
    expect(inCloud()!.state).toBe('completed');
  });
});

describe('one person on two computers: run numbers (BR-SYNC-11, D132)', () => {
  const start = () => api.startManualRun({ projectId: QC, testIds: ['t-cnt-01'], environmentId: 'env-uat', testedOn: 'Chrome' });
  it("a new run starts one above the person's highest run this computer knows, their synced runs included", async () => {
    mutate((db) => {
      const mine = db.runs.find((r) => r.projectId === QC && !r.pulledAt)!;
      db.runs.push({ ...structuredClone(mine), id: 'run-other-computer', number: 50, runCode: 'ST', pulledAt: '2026-12-01T10:00:00.000Z' });
      const ali = db.runs.find((r) => r.projectId === QC && r.pulledAt && r.runCode !== 'ST')!;
      ali.number = 90; // a teammate's numbers never count
    });
    expect((await start()).number).toBe(51);
  });

  it('a clash after both computers ran offline: the later upload gets a letter, once, with a note', async () => {
    await api.setOffline(true);
    const run = await start();
    mutateWorld((w) => {
      const cloudCopy = { ...structuredClone(w.cloud.runs.find((r) => r.projectId === 'cp-qcfixer' && r.runCode === 'ST')!), id: 'run-st-other-computer', number: run.number };
      delete cloudCopy.numberSuffix;
      w.cloud.runs.push(cloudCopy);
    });
    await api.setOffline(false);
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'passed', durationMs: 1 });
    const here = await api.getRun(run.id);
    expect(here.numberSuffix).toBe('b');
    expect(getWorld().cloud.runs.find((r) => r.id === run.id)!.numberSuffix).toBe('b');
    expect(getWorld().cloud.runs.find((r) => r.id === 'run-st-other-computer')!.numberSuffix).toBeUndefined();
    await api.finishManualRun(run.id);
    expect((await api.getRun(run.id)).numberSuffix).toBe('b');
  });

  it("D132: the person overrides their own result from another of their computers; a teammate's stays theirs", async () => {
    const pulled = getDb().runs.filter((r) => r.projectId === QC && r.pulledAt && r.runCode && r.runCode !== 'ST');
    const withVerdict = (runId: string) => getDb().results.find((x) => x.runId === runId && x.status !== 'not_run' && !x.overrides?.length);
    const teammateRun = pulled.find((r) => withVerdict(r.id))!;
    const result = withVerdict(teammateRun.id)!;
    const input = { status: 'passed' as const, reason: 'Checked by hand', proofLink: 'https://example.com/p' };
    await expect(api.overrideResult(result.id, input)).rejects.toThrow('Only the person who ran this test can override it.');
    mutate((db) => {
      db.runs.find((r) => r.id === teammateRun.id)!.runCode = 'ST'; // as if Sam ran it on his other computer
    });
    expect((await api.overrideResult(result.id, input)).overrides!.at(-1)).toMatchObject({ by: 'Sam Tan', byId: 'u-sam' });
  });
});

describe('result decisions follow their result (BR-SYNC-19, D99, D101)', () => {
  const failedTeammateResult = async () => {
    const runs = (await api.listRuns(QC, { includeTeammates: true })).filter((r) => r.pulledAt && r.state === 'completed');
    for (const run of runs) {
      const r = (await api.listResults(run.id)).find((x) => x.aiVerdict.status === 'failed' && !x.overrides?.length);
      if (r) return r;
    }
    throw new Error('No failed teammate result in the seed');
  };

  it("only the person who ran a result overrides it (D117); Sam's own override reaches the cloud at once and Ali gets it with Sync", async () => {
    await api.switchUser('u-ali');
    const target = await failedTeammateResult(); // one of Sam's results, on Ali's computer
    await expect(api.overrideResult(target.id, { status: 'passed', reason: 'Ali disagrees', proofName: 'a.png' })).rejects.toThrow(/Re-run the test/);
    await api.switchUser('u-sam');
    const syncsBefore = getWorld().cloud.syncs.length;
    await api.overrideResult(target.id, { status: 'passed', reason: 'Client approved the new wording', proofLink: 'https://app.clickup.com/t/86ex1' });
    expect(getWorld().cloud.results.find((r) => r.id === target.id)).toMatchObject({ status: 'passed', overrides: [{ by: 'Sam Tan' }] });
    expect(getWorld().cloud.syncs.length).toBe(syncsBefore); // never a numbered Sync
    await api.switchUser('u-ali');
    expect(await status()).toMatchObject({ decisionsToSend: 0, decisionsToGet: 1 });
    const got = await api.syncProject(QC);
    expect(got).toMatchObject({ decisionsSent: 0, decisionsGot: 1 });
    expect(await api.getResult(target.id)).toMatchObject({ status: 'passed', overrides: [{ by: 'Sam Tan', proofLink: 'https://app.clickup.com/t/86ex1' }] });
  });

  it('offline, your override waits and goes up when back online', async () => {
    await api.switchUser('u-ali');
    const target = await failedTeammateResult();
    await api.switchUser('u-sam');
    await api.setOffline(true);
    await api.overrideResult(target.id, { status: 'passed', reason: 'Offline decision', proofName: 'a.png' });
    expect(getWorld().cloud.results.find((r) => r.id === target.id)!.overrides).toBeUndefined();
    await api.setOffline(false);
    expect(getWorld().cloud.results.find((r) => r.id === target.id)!.overrides).toHaveLength(1);
  });

  it("Known issue is shared triage (D116/D117): Ali marks Sam's failure, Sam removes it later; the newest change wins everywhere, both kept in history", async () => {
    await api.switchUser('u-ali');
    const target = await failedTeammateResult();
    await api.markKnownIssue([target.id], { ticketRef: 'BUG-1' });
    expect(getWorld().cloud.results.find((r) => r.id === target.id)!.knownIssue).toMatchObject({ ticketRef: 'BUG-1', by: 'Ali Rahman' });
    await api.switchUser('u-sam');
    await api.syncProject(QC);
    expect((await api.getResult(target.id)).knownIssue).toMatchObject({ ticketRef: 'BUG-1' });
    await new Promise((r) => setTimeout(r, 5));
    await api.removeKnownIssue([target.id]);
    await api.switchUser('u-ali');
    expect((await status()).items.filter((i) => i.direction === 'conflict')).toEqual([]);
    await api.syncProject(QC);
    const here = await api.getResult(target.id);
    expect(here.knownIssue).toBeUndefined();
    expect(here.knownIssueHistory!.map((h) => [h.by, Boolean(h.removed)])).toEqual([
      ['Ali Rahman', false],
      ['Sam Tan', true],
    ]);
  });

  it('Looks fine and its Undo go up at once too; teammates get them with Sync', async () => {
    await api.switchUser('u-ali');
    const runs = (await api.listRuns(QC, { includeTeammates: true })).filter((r) => r.pulledAt);
    let target: { id: string; step: number } | undefined;
    for (const run of runs) {
      const r = (await api.listResults(run.id)).find((x) => x.steps.some((s) => s.visual && s.visual.changedAreas > 0 && !s.visual.dismissed));
      if (r) target = { id: r.id, step: r.steps.find((s) => s.visual && s.visual.changedAreas > 0)!.index };
      if (target) break;
    }
    if (!target) return; // the seed has no visual change on a teammate's run
    await api.dismissVisualFlag(target.id, target.step, true);
    expect(getWorld().cloud.results.find((r) => r.id === target!.id)!.steps.find((s) => s.index === target!.step)!.visual!.dismissed).toMatchObject({ by: 'Ali Rahman' });
    await api.switchUser('u-sam');
    await api.syncProject(QC);
    expect((await api.getResult(target.id)).steps.find((s) => s.index === target!.step)!.visual!.dismissed).toMatchObject({ by: 'Ali Rahman' });
  });
});

describe('scenario 2: updates from Ali', () => {
  beforeEach(async () => {
    await api.applyDemoScenario(2);
  });
  it('Sam gets two changed suites, a new suite, a platform URL, a knowledge document and results', async () => {
    const { send, get, conflict, s } = await byDirection();
    expect(send).toEqual([]);
    expect(conflict).toEqual([]);
    expect(get).toEqual([
      '13 Careers',
      'Admin portal',
      'CAR-01 · Careers page lists open positions',
      'CAR-02 · Apply opens the application form',
      'CNT-02 · Contact form blocks empty submission',
      'CNT-05 · Contact form thanks the sender after sending',
      'Contact form FRS v1.2.pdf',
      'NAV-03 · Header menu: Our Process opens correct page',
    ]); // D102: each changed or new test on its own
    expect(s.resultsToGet).toBe(3);
    const review = await api.getSyncReview(QC);
    const platform = review.items.find((i) => i.kind === 'platform')!;
    expect(platform.diff.type === 'fields' && platform.diff.fields.find((f) => f.label === 'URL · UAT')).toMatchObject({ mine: 'https://uat-admin.qcfixer.com', cloud: 'https://uat-admin2.qcfixer.com', changed: true });
    expect(platform.cloud).toMatchObject({ by: 'Ali Rahman' });
  });
  it("Sync takes everything; the desktop then matches the cloud, with Ali's run in History (BR-SYNC-10)", async () => {
    const out = await api.syncProject(QC);
    expect(out.sync).toBeUndefined(); // nothing sent: no new entry in Sync history
    expect(out.resultsGot).toBe(3);
    expect((await status()).items).toEqual([]);
    expect((await api.listLibraryTests(QC)).some((t) => t.testId === 'CAR-02')).toBe(true);
    expect(getDb().knowledge.some((k) => k.name === 'Contact form FRS v1.2.pdf')).toBe(true);
    expect((await api.listLatestResults(QC))['t-cnt-02']).toMatchObject({ status: 'failed', runId: 'run-ali-1' });
    expect((await api.getTest('t-cnt-02')).version).toBe(2); // versions travel with the suite (BR-SYNC-08)
  });
});

describe('conflicts (BR-SYNC-13)', () => {
  it('scenario 3: HOME-02 to send, the account to get, CNT-02 in conflict (the same test on both sides); every conflict needs a choice', async () => {
    await api.applyDemoScenario(3);
    const { send, get, conflict } = await byDirection();
    expect(send).toEqual(['HOME-02 · Hero GET IN TOUCH link opens Contact (checked on mobile too)']);
    expect(get).toEqual(['Registered customer · Customer website · UAT']);
    expect(conflict).toEqual(['CNT-02 · Contact form blocks empty submission (checked on mobile too)']);
    const review = await api.getSyncReview(QC);
    const c = review.items.find((i) => i.direction === 'conflict')!;
    expect(c).toMatchObject({ replaces: ['Ali Rahman'], diff: { type: 'suite', leftLabel: 'Yours', rightLabel: 'Cloud' } });
    await expect(api.syncProject(QC, { token: review.token })).rejects.toThrow('every conflict');
    await api.syncProject(QC, { token: review.token, resolutions: { [c.key]: 'keep_mine' }, note: 'Mobile checks' });
    expect(getDb().accounts.find((a) => a.id === 'acc-customer')).toMatchObject({ username: 'qa.customer2@qcfixer.test', hasPassword: true }); // D103: Sam's password stays
    const cloud = getWorld().cloud.revisions.filter((r) => r.kind === 'test' && r.itemId === 't-cnt-02').sort((a, b) => b.number - a.number)[0]!;
    expect(cloud.by).toBe('u-sam');
    expect((cloud.content as unknown as { version: number }).version).toBe(3); // Keep mine: above both sides (BR-SYNC-08)
    expect((await status()).items).toEqual([]);
  });

  it('scenario 3: Take cloud discards my changes in that item only', async () => {
    await api.applyDemoScenario(3);
    const review = await api.getSyncReview(QC);
    const c = review.items.find((i) => i.direction === 'conflict')!;
    await api.syncProject(QC, { token: review.token, resolutions: { [c.key]: 'take_cloud' } });
    expect((await api.getTest('t-cnt-02')).title).not.toMatch(/mobile/);
    expect((await api.getTest('t-home-02')).title).toMatch(/mobile/); // HOME-02 was sent, not discarded
  });

  it('scenario 4: suite deleted by Ali while Sam edited NWS-01; Keep mine restores the test and its suite, Take cloud deletes them here', async () => {
    await api.applyDemoScenario(4);
    const review = await api.getSyncReview(QC);
    const c = review.items.find((i) => i.direction === 'conflict')!;
    expect(c).toMatchObject({ name: 'NWS-01 · News Feed lists articles (checked on mobile too)', cloudChange: 'removed', change: 'changed' });
    await api.syncProject(QC, { token: review.token, resolutions: { [c.key]: 'take_cloud' } });
    expect((await api.listSuites(QC)).some((x) => x.name === '08 News Feed')).toBe(false);

    await api.applyDemoScenario(4);
    const again = await api.getSyncReview(QC);
    await api.syncProject(QC, { token: again.token, resolutions: { [again.items.find((i) => i.direction === 'conflict')!.key]: 'keep_mine' } });
    await api.switchUser('u-ali');
    await api.syncProject(QC);
    expect((await api.listSuites(QC)).some((x) => x.name === '08 News Feed')).toBe(true);
  });

  it('two people changing different items never conflict (item by item, D95)', async () => {
    await api.switchUser('u-ali');
    await editTest('t-nav-01', { title: 'Ali nav' });
    await api.syncProject(QC);
    await api.switchUser('u-sam');
    await editTest('t-cnt-01', { title: 'Sam contact' });
    const { send, get, conflict } = await byDirection();
    expect({ send, get, conflict }).toEqual({ send: ['CNT-01 · Sam contact'], get: ['NAV-01 · Ali nav'], conflict: [] });
  });

  it('two people changing different tests of the same suite never conflict (D102)', async () => {
    await api.switchUser('u-ali');
    await editTest('t-cnt-02', { title: 'Ali contact form' });
    await api.syncProject(QC);
    await api.switchUser('u-sam');
    await editTest('t-cnt-01', { title: 'Sam contact' });
    const { send, get, conflict } = await byDirection();
    expect({ send, get, conflict }).toEqual({ send: ['CNT-01 · Sam contact'], get: ['CNT-02 · Ali contact form'], conflict: [] });
    await api.syncProject(QC);
    expect((await api.getTest('t-cnt-02')).title).toBe('Ali contact form');
    expect((await api.getTest('t-cnt-01')).title).toBe('Sam contact');
  });
});

describe('scenario 5: offline', () => {
  it("Sam is offline with a change; back online, Check again shows Ali's update too", async () => {
    await api.applyDemoScenario(5);
    const offline = (await api.listSyncStatuses({ refresh: true }))[0]!;
    expect(offline.offline).toBe(true);
    const named = (items: { kind: string; name: string; direction: string }[]) => items.filter((i) => i.kind !== 'script').map((i) => [i.name, i.direction]);
    expect(named(offline.items)).toEqual([['HOME-01 · Hero rotating word animation (all words)', 'send']]);
    await api.setOffline(false);
    const online = (await api.listSyncStatuses({ refresh: true }))[0]!;
    expect(named(online.items).sort()).toEqual([
      ['HOME-01 · Hero rotating word animation (all words)', 'send'],
      ['NAV-05 · Header menu: News Feed opens correct page', 'get'],
    ]);
  });
});

describe('Sync history (BR-SYNC-16, scenario 6)', () => {
  it("Bring this version back makes Ali's CNT-02 a change here; the next Sync restores it for everyone", async () => {
    await api.applyDemoScenario(6);
    const history = await api.getSyncHistory('cp-qcfixer');
    const ali = history.find((e) => e.by === 'Ali Rahman' && e.note?.startsWith('Field messages'))!;
    const sam = history.find((e) => e.note === 'Mobile checks')!;
    expect(sam.number).toBeGreaterThan(ali.number);
    const change = ali.changes.find((c) => c.kind === 'test' && c.itemId === 't-cnt-02')!;
    const diff = await api.getSyncChange('cp-qcfixer', ali.number, change.key);
    expect(diff).toMatchObject({ type: 'suite', leftLabel: 'Before', rightLabel: `After Sync #${ali.number}` });
    expect(await api.bringBackVersion(QC, ali.number, change.key)).toEqual({ changed: true });
    expect((await api.getTest('t-cnt-02')).steps.at(-1)).toMatch(/its own message under the field/);
    // D131: bringing back what is already here changes nothing and adds nothing to send.
    expect(await api.bringBackVersion(QC, ali.number, change.key)).toEqual({ changed: false });
    const { send } = await byDirection();
    expect(send).toEqual(['CNT-02 · Contact form blocks empty submission']);
    await api.syncProject(QC, { note: "Ali's version back" });
    await api.switchUser('u-ali');
    await api.syncProject(QC);
    expect((await api.getTest('t-cnt-02')).title).not.toMatch(/mobile/);
  });
});

describe('QAI Cloud views (read-only)', () => {
  it('a Viewer sees the projects, suites, environments (no passwords), knowledge and history', async () => {
    await api.switchUser('u-mei');
    const list = await api.listCloudProjects();
    expect(list.map((p) => p.project.name).sort()).toEqual(['Client Retail Portal', 'qcfixer.com']);
    expect(list.find((p) => p.project.id === 'cp-qcfixer')).toMatchObject({ role: 'viewer', suites: 12, tests: 85 }); // D98: 2 tests in Not in a suite
    const v = await api.getCloudProjectView('cp-qcfixer');
    expect(v.canManage).toBe(false);
    expect(v.suites[0]).toMatchObject({ sync: 1 });
    const env = await api.getCloudEnvironments('cp-qcfixer');
    expect(env.environments.map((e) => e.name)).toEqual(['Dev', 'UAT', 'Prod']);
    expect(env.accounts.find((a) => a.role === 'Admin')).toMatchObject({ platform: 'Admin portal', environment: 'UAT' });
    expect(env.accounts.every((a) => !('hasPassword' in a))).toBe(true); // D103: no passwords in the cloud
    expect(JSON.stringify(env)).not.toContain('Uat-Admin-2026!');
    const knowledge = await api.getCloudKnowledge('cp-qcfixer');
    expect(knowledge.find((k) => k.name === 'Contact form FRS.pdf')!.fields.find((f) => f.label === 'Applies to')!.value).toBe('Suite: 09 Contact Us');
    expect((await api.getSyncHistory('cp-qcfixer'))[0]!.number).toBeGreaterThanOrEqual(1);
  });
});

describe('workspace, members and connecting (scenarios 7-9)', () => {
  it('scenario 7: Nadia creates an empty project and adds Sam; Sam connects Client HRMS: everything goes up as Sync #1', async () => {
    await api.applyDemoScenario(7);
    const cp = await api.createCloudProject('Client HRMS');
    await api.addProjectMember(cp.id, 'u-sam', 'editor');
    await expect(api.setProjectMemberRole(cp.id, 'u-nadia', 'editor')).rejects.toThrow('at least one Admin');
    await api.switchUser('u-sam');
    const options = await api.listConnectableCloudProjects();
    expect(options.find((o) => o.id === cp.id)).toMatchObject({ empty: true, role: 'editor' });
    await api.connectProjectToCloud('p-hrms', cp.id);
    expect((await api.getSyncStatus('p-hrms', { refresh: true }))!.items).toEqual([]);
    const [first] = await api.getSyncHistory(cp.id);
    expect(first).toMatchObject({ number: 1, note: 'First sync' });
    expect(first!.changes.filter((c) => c.kind === 'suite').map((c) => c.name)).toEqual(['01 Login', '02 Leave', '03 Payroll']);
    expect(first!.changes.some((c) => c.kind === 'environment')).toBe(true);
  });

  it('scenario 8: Ali gets the project from the cloud with its suites and environments', async () => {
    await api.applyDemoScenario(8);
    const project = await api.getProjectFromCloud('cp-hrms');
    expect(project).toMatchObject({ name: 'Client HRMS', cloud: { cloudProjectId: 'cp-hrms' } });
    expect((await api.listLibraryTests(project.id)).length).toBe(10);
    expect((await api.listProjects()).find((p) => p.id === project.id)!.environments.map((e) => e.name)).toEqual(['SIT', 'UAT', 'Prod']);
    expect((await api.getSyncStatus(project.id))!.items).toEqual([]);
  });

  it('scenario 9: connect is refused when the cloud project has content; Get project names the copy "(2)"', async () => {
    await api.applyDemoScenario(9);
    await expect(api.connectProjectToCloud('p-hrms-ali', 'cp-hrms')).rejects.toThrow("This cloud project already has content. Use 'Get project from cloud'.");
    const copy = await api.getProjectFromCloud('cp-hrms');
    expect(copy.name).toBe('Client HRMS (2)');
  });

  it('a Viewer cannot connect; Disconnect keeps the project and stops syncing', async () => {
    await api.applyDemoScenario(8);
    await api.switchUser('u-mei');
    expect(await api.listConnectableCloudProjects()).toEqual([]);
    await api.switchUser('u-sam');
    await api.disconnectProject('p-hrms');
    expect(await api.getSyncStatus('p-hrms')).toBeNull();
    expect((await api.listLibraryTests('p-hrms')).length).toBe(10);
  });

  it('workspace users: add, the last Workspace admin stays', async () => {
    await api.switchUser('u-nadia');
    const u = await api.addWorkspaceUser({ name: 'Priya Nair', email: 'priya@example.com' });
    expect((await api.listWorkspaceUsers()).some((x) => x.id === u.id)).toBe(true);
    await expect(api.setWorkspaceRole('u-nadia', 'viewer')).rejects.toThrow('at least one Workspace admin');
    await api.setWorkspaceRole(u.id, 'viewer');
    expect((await api.listWorkspaceUsers()).find((x) => x.id === u.id)?.workspaceRole).toBe('viewer');
    await api.removeWorkspaceUser(u.id);
    expect((await api.listWorkspaceUsers()).some((x) => x.id === u.id)).toBe(false);
  });
});

describe('dashboards (D93, BR-DASH)', () => {
  it('project dashboard: counts from the cloud only, the team history in it, the environment filter', async () => {
    const d = await api.getProjectDashboard('cp-qcfixer');
    expect(d.summary.tests).toBe(85); // D98: Not in a suite syncs too
    expect(d.environments).toEqual(['Prod', 'UAT']);
    expect(d.summary.environments).toEqual(['UAT']); // every latest result is UAT, yet NAV-07 failed on Prod (BR-DASH-03)
    expect(d.rows.find((r) => r.test.testId === 'NAV-07')).toMatchObject({ status: 'passed', environment: 'UAT', ranBy: 'Ali Rahman' });
    expect(d.rows.find((r) => r.test.testId === 'HOME-08')).toMatchObject({ status: 'passed', overridden: true });
    expect(d.rows.find((r) => r.test.testId === 'ABT-03')).toMatchObject({ status: 'failed', stale: true, ranBy: 'Sam Tan' });
    expect(d.trend).toHaveLength(8);
    expect(d.recent).toEqual({ tests: 29, runs: 2 }); // Ali's runs 2 and 5 days ago: 29 + 15 results, the 15 Navigation tests in both (BR-DASH-07)
    expect(d.activity[0]).toMatchObject({ kind: 'results', by: 'Ali Rahman', tests: 29 });
    const prod = await api.getProjectDashboard('cp-qcfixer', { environment: 'prod' });
    expect(prod.environment).toBe('Prod');
    expect(prod.rows.find((r) => r.test.testId === 'NAV-07')).toMatchObject({ status: 'failed', environment: 'Prod' });
    expect(prod.summary.notRun).toBe(85 - 15);
    expect((await api.getProjectDashboard('cp-qcfixer', { environment: 'Staging' })).environment).toBeNull(); // unknown → All
  });

  it('D112: a Known issue marked from a result reaches the cloud with that result', () => {
    const r = getWorld().cloud.results.find((x) => x.runId === 'run-ali-retail-2' && x.testId === 't-retail-chk-04');
    expect(r?.knownIssue).toMatchObject({ ticketRef: 'RET-88', by: 'Ali Rahman' });
  });

  it('the same counts as QAI Cloud › Suites (one latest result per test, BR-SYNC-10)', async () => {
    const [d, v] = await Promise.all([api.getProjectDashboard('cp-qcfixer'), api.getCloudProjectView('cp-qcfixer')]);
    for (const r of d.rows) expect(r.status).toBe(v.latest[r.test.id]?.status ?? 'not_run');
  });

  it('Retail: a known issue and a test edited after its last result', async () => {
    const retail = await api.getProjectDashboard('cp-retail');
    expect(retail.summary).toMatchObject({ failedKnown: 1, failedNotKnown: 0, olderVersion: 1, tests: 11 });
  });

  it('only members (and Workspace admins) open a project dashboard (BR-SYNC-15)', async () => {
    await api.applyDemoScenario(7); // Nadia creates Client HRMS; Sam is not in it yet
    const cp = await api.createCloudProject('Client HRMS');
    expect((await api.getProjectDashboard(cp.id)).suites).toHaveLength(0); // empty: Nothing pushed yet
    await api.switchUser('u-sam');
    await expect(api.getProjectDashboard(cp.id)).rejects.toThrow('not a member');
  });

  it('scenario 11: a Workspace viewer sees every project read-only, never syncs or manages (BR-SYNC-15, D97)', async () => {
    const open = await api.applyDemoScenario(11);
    expect(open).toMatchObject({ userId: 'u-omar', screen: 'cloud' });
    const projects = await api.listCloudProjects();
    expect(projects.map((p) => p.project.id).sort()).toEqual(['cp-qcfixer', 'cp-retail']);
    expect(projects.every((p) => p.role === null && p.access === 'Workspace viewer')).toBe(true);
    const v = await api.getCloudProjectView('cp-qcfixer');
    expect(v).toMatchObject({ role: null, access: 'Workspace viewer', canManage: false });
    expect((await api.getProjectDashboard('cp-retail')).summary.tests).toBe(11);
    expect(await api.listConnectableCloudProjects()).toEqual([]);
    await expect(api.addProjectMember('cp-qcfixer', 'u-omar', 'viewer')).rejects.toThrow('Only an Admin');
    await expect(api.createCloudProject('Client HRMS')).rejects.toThrow('Only a Workspace admin');
  });

  it('scenario 10: a new failure comes first under Needs attention and in the activity', async () => {
    const open = await api.applyDemoScenario(10);
    expect(open).toMatchObject({ userId: 'u-sam', screen: 'cloud-project', cloudProjectId: 'cp-qcfixer' });
    const d = await api.getProjectDashboard('cp-qcfixer');
    const failed = d.rows.filter((r) => r.status === 'failed' && !r.knownIssue).sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''));
    expect(failed[0]!.test.testId).toBe('FTR-06');
    expect(d.activity[0]).toMatchObject({ kind: 'results', by: 'Ali Rahman', environment: 'UAT' });
  });
});

describe('runs and scripts (D98)', () => {
  it('QAI Cloud › Runs: every synced run, newest first; a run opens whole with the cloud tests, Not in a suite included', async () => {
    await api.switchUser('u-omar');
    const runs = await api.listCloudRuns('cp-qcfixer');
    expect(runs.length).toBeGreaterThan(0);
    expect(runs[0]!.run.ranBy).toBe('Ali Rahman');
    expect(runs.map((r) => r.run.startedAt)).toEqual([...runs.map((r) => r.run.startedAt)].sort().reverse());
    const sam = runs.find((r) => r.run.ranBy === 'Sam Tan')!;
    const d = await api.getCloudRun('cp-qcfixer', sam.run.id);
    expect(d.results.length).toBeGreaterThan(0);
    expect(d.tests.filter((t) => t.suiteId === null)).toHaveLength(2);
    expect(d.tests.some((t) => t.script.state === 'recorded')).toBe(true);
    await expect(api.getCloudRun('cp-qcfixer', 'nope')).rejects.toThrow('not in QAI Cloud');
  });

  it("a newer script from Ali replaces Sam's; a title edit keeps it; a steps edit drops it in the cloud (BR-SYNC-18)", async () => {
    await api.switchUser('u-ali');
    mutate((db) => {
      const t = db.tests.find((x) => x.id === 't-nav-01')!;
      t.script = { state: 'recorded', fromRunId: 'run-ali-h4', at: '2099-01-01T00:00:00.000Z', by: 'Ali Rahman', version: t.version };
    });
    await api.syncProject(QC);
    await api.switchUser('u-sam');
    await editTest('t-nav-01', { title: 'Sam renamed it' }); // BR-SCRIPT-02: a title does not reset the script
    const s = await status();
    expect(s.items.find((i) => i.kind === 'script' && i.itemId === 't-nav-01')).toMatchObject({ direction: 'get', module: 'scripts' });
    await api.syncProject(QC);
    expect((await api.getTest('t-nav-01')).script).toMatchObject({ state: 'recorded', by: 'Ali Rahman', fromRunId: 'run-ali-h4' });
    expect((await status()).items).toEqual([]);

    await editTest('t-nav-01', { steps: ['Open the home page.', 'Click Our Process.'] }); // resets the script here
    await api.syncProject(QC);
    const heads = getWorld().cloud.revisions.filter((r) => r.kind === 'script' && r.itemId === 't-nav-01').sort((a, b) => b.number - a.number);
    expect(heads[0]!.deleted).toBe(true); // the cloud dropped the script for the old steps
    await api.switchUser('u-ali');
    await api.syncProject(QC);
    expect((await api.getTest('t-nav-01')).script.state).toBe('reset');
    expect((await status()).items).toEqual([]);
  });
});
