import { describe, expect, it } from 'vitest';
import type { AccountContent, SuiteContent, SyncItem, SyncedTest, TestCase } from '@/data/types';
import {
  changeOf,
  checkedText,
  clashSuffix,
  contentChanges,
  hasContentChanges,
  itemDiff,
  itemName,
  itemsText,
  keepMineVersion,
  latestResultsByStart,
  projectSyncText,
  ranByLabel,
  ranByOptions,
  resultForCloud,
  reviewToken,
  nextRunNumber,
  renamedRunNote,
  runName,
  cloudRunState,
  heldWithDependents,
  isOwnRun,
  projectSyncCounts,
  releaseWithNeeds,
  sendNeeds,
  runCodeFor,
  runShortName,
  scriptBasis,
  scriptDirection,
  sameContent,
  sameTest,
  suiteDiff,
  syncDirection,
  syncOutcomeText,
  toScriptContent,
  toSuiteContent,
  type NameContext,
} from './syncRules';

const test = (id: string, testId: string, over: Partial<TestCase> = {}): TestCase => ({
  id,
  projectId: 'p',
  suiteId: 's1',
  location: 'suites',
  testId,
  title: `Title ${testId}`,
  steps: ['Open the page.'],
  linkedKnowledge: [],
  version: 1,
  source: 'written',
  isNew: false,
  script: { state: 'recorded' },
  visual: { excluded: false, ignoreAreas: [] },
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...over,
});
const content = (...tests: TestCase[]): SuiteContent => toSuiteContent({ name: '09 Contact Us', idPrefix: 'CNT' }, tests);
const ctx: NameContext = {
  environment: (id) => ({ 'env-uat': 'UAT', 'env-prod': 'Prod' })[id],
  platform: (id) => ({ 'pl-admin': 'Admin portal' })[id],
  suite: (id) => ({ s1: '09 Contact Us' })[id],
  test: () => undefined,
  knowledge: (id) => ({ k1: 'FRS.pdf' })[id],
};
const item = (direction: SyncItem['direction'], kind: SyncItem['kind'] = 'suite'): SyncItem => ({
  key: `${kind}:x-${direction}`,
  kind,
  module: kind === 'suite' ? 'suites' : kind === 'knowledge' ? 'knowledge' : 'environments',
  itemId: `x-${direction}`,
  name: 'x',
  direction,
  change: 'changed',
});

describe('what travels (BR-SYNC-01)', () => {
  it('local-only fields stay home; linked knowledge travels by id (knowledge syncs too, D95)', () => {
    const c = content(test('t2', 'CNT-02', { linkedKnowledge: ['k2', 'k1'], isNew: true }), test('t1', 'CNT-01'));
    expect(c.tests.map((t) => t.id)).toEqual(['t1', 't2']);
    const t2 = c.tests[1]! as SyncedTest & Record<string, unknown>;
    expect(t2.linkedKnowledge).toEqual(['k1', 'k2']);
    expect(t2.script).toBeUndefined();
    expect(t2.isNew).toBeUndefined();
    expect(t2.projectId).toBeUndefined();
  });
  it('updatedAt alone is not a change', () => {
    const [a] = content(test('t1', 'CNT-01')).tests;
    expect(sameTest(a!, { ...a!, updatedAt: 'later' })).toBe(true);
    expect(sameTest(a!, { ...a!, title: 'Other' })).toBe(false);
    // D102: a test travels on its own; updatedAt alone is not a change.
    const t1 = { ...content(test('t1', 'CNT-01')).tests[0]!, suiteId: 's1' };
    expect(sameContent('test', t1, { ...t1, updatedAt: 'later' })).toBe(true);
    expect(sameContent('test', t1, { ...t1, suiteId: 's2' })).toBe(false); // moving it is a change
  });
});

describe('what changed (BR-SYNC-02)', () => {
  const base = content(test('t1', 'CNT-01'), test('t2', 'CNT-02'), test('t3', 'CNT-03'));
  it('added, changed and removed by display ID', () => {
    const now = content(test('t1', 'CNT-01', { title: 'New' }), test('t3', 'CNT-03'), test('t4', 'CNT-04'));
    expect(contentChanges(base, now)).toEqual({ added: ['CNT-04'], changed: ['CNT-01'], removed: ['CNT-02'], renamed: false });
    expect(hasContentChanges(base, now)).toBe(true);
  });
  it('an item new, removed or changed; the same content is no change', () => {
    const env = { name: 'UAT', order: 1 };
    expect(changeOf('environment', undefined, env)).toBe('added');
    expect(changeOf('environment', env, undefined)).toBe('removed');
    expect(changeOf('environment', env, { ...env, name: 'SIT' })).toBe('changed');
    expect(changeOf('environment', env, { order: 1, name: 'UAT' })).toBeUndefined();
    expect(changeOf('suite', base, { ...base, name: '09 Contact' })).toBe('changed');
  });
});

describe('which way an item goes (BR-SYNC-02, D95)', () => {
  it('changed here and in the cloud → conflict, unless both hold the same now; here only → send; cloud only → get', () => {
    expect(syncDirection({ changedHere: true, cloudMovedOn: true, sameAsCloud: false })).toBe('conflict');
    expect(syncDirection({ changedHere: true, cloudMovedOn: true, sameAsCloud: true })).toBeNull();
    expect(syncDirection({ changedHere: true, cloudMovedOn: false, sameAsCloud: false })).toBe('send');
    expect(syncDirection({ changedHere: false, cloudMovedOn: true, sameAsCloud: false })).toBe('get');
    expect(syncDirection({ changedHere: false, cloudMovedOn: false, sameAsCloud: true })).toBeNull();
  });
  it('a review token changes when anything to sync changes (BR-SYNC-06)', () => {
    const a = { items: [item('send'), item('get')], resultsToSend: 1, resultsToGet: 0 };
    expect(reviewToken(a)).toBe(reviewToken({ ...a, items: [...a.items].reverse() }));
    expect(reviewToken(a)).not.toBe(reviewToken({ ...a, resultsToGet: 2 }));
    expect(reviewToken(a)).not.toBe(reviewToken({ ...a, items: [item('send'), { ...item('get'), cloud: { by: 'Ali', at: 'x', sync: 4 } }] }));
  });
});

describe('items read as names and fields (D95)', () => {
  const account: AccountContent = { role: 'Admin', platformId: 'pl-admin', environmentId: 'env-uat', username: 'qa.admin' };
  it('names an account by role, platform and environment', () => {
    expect(itemName('account', account, ctx)).toBe('Admin · Admin portal · UAT');
    expect(itemName('environment', { name: 'UAT', order: 0 }, ctx)).toBe('UAT');
  });
  it('an account travels without a password (D103)', () => {
    const d = itemDiff('account', account, { ...account, username: 'qa.admin2' }, ctx);
    expect(d.map((f) => f.label)).toEqual(['Role', 'Platform', 'Environment', 'Username']);
    expect(d.find((f) => f.label === 'Username')!.changed).toBe(true);
  });
  it('a platform shows a URL per environment; a knowledge item its type and scope', () => {
    const d = itemDiff('platform', { name: 'Admin portal', urls: { 'env-uat': 'https://a' }, order: 0 }, { name: 'Admin portal', urls: { 'env-uat': 'https://b' }, order: 0 }, ctx);
    expect(d.find((f) => f.label === 'URL · UAT')).toMatchObject({ mine: 'https://a', cloud: 'https://b', changed: true });
    const k = itemDiff('knowledge', undefined, { kind: 'document', docType: 'frs', name: 'FRS.pdf', scope: { kind: 'suite', suiteId: 's1' }, uploadedAt: '2026-11-01T00:00:00.000Z' }, ctx);
    expect(k.find((f) => f.label === 'Applies to')!.cloud).toBe('Suite: 09 Contact Us');
    expect(k.every((f) => !f.changed)).toBe(true); // added: one side only
  });
});

describe('texts (D95)', () => {
  it('what a set of items touches', () => {
    expect(itemsText([{ kind: 'suite' }, { kind: 'suite' }, { kind: 'account' }, { kind: 'platform' }, { kind: 'knowledge' }])).toBe('2 suites, Environments, 1 knowledge item');
  });
  it('the Projects line: results count once each way', () => {
    expect(projectSyncText({ items: [], resultsToSend: 0, resultsToGet: 0 })).toBe('Up to date');
    expect(projectSyncText({ items: [item('send'), item('get'), item('conflict')], resultsToSend: 5, resultsToGet: 0 })).toBe('2 to send · 1 to get · 1 conflict');
  });
  it('the toast after Sync', () => {
    expect(syncOutcomeText({ sent: [{ kind: 'suite' }], got: [{ kind: 'environment' }], resultsSent: 5, resultsGot: 12, sync: 7 })).toBe('Synced (Sync #7): sent 1 suite and 5 results; got Environments and 12 results.');
    expect(syncOutcomeText({ sent: [], got: [], resultsSent: 0, resultsGot: 0 })).toBe('Already up to date.');
  });
  it('the checked line', () => {
    const now = new Date('2026-11-26T12:00:00');
    expect(checkedText(new Date('2026-11-26T10:42:00').toISOString(), false, now)).toBe('Checked 10:42');
    expect(checkedText(new Date('2026-11-26T10:42:00').toISOString(), true, now)).toBe('Offline · last checked 10:42');
  });
});

describe('results and runs (BR-SYNC-08…11)', () => {
  it('a sent result travels whole: logs, usage, actions and AI thoughts (D98)', () => {
    const r = resultForCloud({
      id: 'r',
      runId: 'run',
      testId: 't',
      testVersion: 1,
      mode: 'ai',
      testSnapshot: { testId: 'CNT-01', title: 'x' },
      status: 'passed',
      aiVerdict: { status: 'passed', confidence: 'high' },
      perBrowser: [{ browser: 'chrome', status: 'passed', steps: [{ index: 1, text: 'a', status: 'passed', durationMs: 1, actions: [{ text: 'Click', raw: 'click' }], aiThought: 'long' }] }],
      steps: [{ index: 1, text: 'a', status: 'passed', durationMs: 1, screenshotId: 's', actions: [{ text: 'Click', raw: 'click' }], aiThought: 'long', aiReasoning: 'short' }],
      cost: 0.1,
      durationMs: 1,
      flags: {},
      logs: [{ at: 'x', level: 'info', text: 'y' }],
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    expect(r.logs).toEqual([{ at: 'x', level: 'info', text: 'y' }]);
    expect(r.usage).toEqual({ inputTokens: 1, outputTokens: 1 });
    expect(r.steps[0]).toMatchObject({ actions: [{ text: 'Click', raw: 'click' }], aiThought: 'long', aiReasoning: 'short' });
    expect(r.perBrowser[0]!.steps![0]!.aiThought).toBe('long');
  });
  it("this machine's runs keep their number; a teammate's is named by date, time and person", () => {
    expect(runName({ number: 12, startedAt: '2026-11-03T08:30:00.000Z' })).toBe('Run #12');
    expect(runName({ number: 1, startedAt: new Date(2026, 10, 26, 14, 32).toISOString(), ranBy: 'Ali Rahman', pulledAt: 'x' })).toBe('26 Nov 2026, 14:32 · Ali Rahman');
    // D105: a run code gives one name on every computer.
    expect(runName({ number: 12, startedAt: 'x', runCode: 'ST' })).toBe('Run ST-12');
    expect(runName({ number: 3, startedAt: 'x', runCode: 'AR', ranBy: 'Ali Rahman', pulledAt: 'x' })).toBe('Run AR-3');
    expect(runShortName({ number: 3, startedAt: 'x', runCode: 'AR', pulledAt: 'x' })).toBe('AR-3');
    expect(runShortName({ number: 12, startedAt: 'x' })).toBe('#12');
  });
  it("D132: numbers count from the person's highest known run; a clash gets the next free letter", () => {
    const runs = [{ number: 4 }, { number: 9, runCode: 'ST', pulledAt: 'x' }, { number: 30, runCode: 'AR', pulledAt: 'x' }];
    expect(nextRunNumber(runs, 'ST')).toBe(10);
    expect(nextRunNumber(runs)).toBe(5); // not connected: this computer's runs only
    expect(nextRunNumber([], 'ST')).toBe(1);
    expect(clashSuffix([])).toBeUndefined();
    expect(clashSuffix(['b'])).toBeUndefined(); // the plain name is free
    expect(clashSuffix([undefined])).toBe('b');
    expect(clashSuffix([undefined, 'b', 'd'])).toBe('c');
    expect(clashSuffix([undefined, ...'bcdefghijklmnopqrstuvwxyz'])).toBe('aa');
    expect(runName({ number: 12, startedAt: 'x', runCode: 'ST', numberSuffix: 'b' })).toBe('Run ST-12b');
    expect(runShortName({ number: 12, startedAt: 'x', runCode: 'ST', numberSuffix: 'b' })).toBe('ST-12b');
    // BR-SYNC-19: the person, not the computer, owns a run.
    expect(isOwnRun({}, 'ST')).toBe(true);
    expect(isOwnRun({ pulledAt: 'x', runCode: 'ST' }, 'ST')).toBe(true);
    expect(isOwnRun({ pulledAt: 'x', runCode: 'AR' }, 'ST')).toBe(false);
    expect(isOwnRun({ pulledAt: 'x' }, undefined)).toBe(false);
    expect(renamedRunNote({ runCode: 'ST', number: 12 })).toBe('Renamed from ST-12 when it uploaded: ST-12 was already used by your run on another computer.');
  });
  it('QAI Cloud shows a run in progress, and one that stopped reporting as interrupted (D101)', () => {
    const now = Date.parse('2026-11-30T10:00:00Z');
    const p = { done: 34, total: 83 };
    expect(cloudRunState({ state: 'completed', progress: p }, now)).toBeNull();
    expect(cloudRunState({ state: 'running', progress: p, lastSeenAt: '2026-11-30T09:59:30Z' }, now)).toEqual({ text: 'Running 34/83', tone: 'running' });
    expect(cloudRunState({ state: 'paused', progress: p, lastSeenAt: '2026-11-30T09:59:30Z' }, now)).toEqual({ text: 'Paused at 34/83', tone: 'paused' });
    expect(cloudRunState({ state: 'running', progress: p, lastSeenAt: '2026-11-30T09:50:00Z' }, now)!.text).toMatch(/^Interrupted · last seen /);
    expect(cloudRunState({ state: 'interrupted', progress: p }, now)).toEqual({ text: 'Interrupted at 34/83', tone: 'interrupted' });
    // D113: a manual run is In progress until finished, even hours after its last report.
    expect(cloudRunState({ state: 'running', progress: p, lastSeenAt: '2026-11-30T06:00:00Z', manual: { testedOn: 'Chrome' } }, now)).toEqual({ text: 'In progress 34/83', tone: 'running' });
  });
  it('a new person gets their initials as run code, numbered when taken (D105)', () => {
    expect(runCodeFor('Sam Tan', [])).toBe('ST');
    expect(runCodeFor('Siti Tahir', ['ST'])).toBe('ST2');
    expect(runCodeFor('Siti Tahir', ['ST', 'st2'])).toBe('ST3');
    expect(runCodeFor('Madonna', [])).toBe('MA');
  });
  it('latest result = newest run start, whatever the run numbers say (BR-SYNC-10)', () => {
    const r = (id: string, runId: string) => ({ id, runId, testId: 't' });
    const latest = latestResultsByStart([r('mine', 'run-12'), r('ali', 'run-ali-1')], new Map([['run-12', '2026-11-03T08:00:00Z'], ['run-ali-1', '2026-11-26T09:00:00Z']]));
    expect(latest['t']?.id).toBe('ali');
  });
  it('Keep mine gives the next version above both sides (BR-SYNC-08)', () => {
    expect(keepMineVersion(6, 6)).toBe(7);
    expect(keepMineVersion(5, 7)).toBe(8);
    expect(keepMineVersion(3, undefined)).toBe(3);
  });
});

describe('whole-suite comparison (BR-SYNC-13)', () => {
  it('rows by test ID: same, changed (fields flagged), only mine, only cloud; linked knowledge by name', () => {
    const mine = content(test('t1', 'CNT-01'), test('t2', 'CNT-02', { title: 'Mine' }), test('t3', 'CNT-03'));
    const cloud = { ...content(test('t1', 'CNT-01', { linkedKnowledge: ['k1'] }), test('t2', 'CNT-02', { title: 'Theirs', version: 2 }), test('t4', 'CNT-04')), name: '09 Contact' };
    const d = suiteDiff(mine, cloud, ctx.knowledge);
    expect(d.rows.map((r) => [r.testId, r.state])).toEqual([
      ['CNT-01', 'changed'],
      ['CNT-02', 'changed'],
      ['CNT-03', 'only_mine'],
      ['CNT-04', 'only_cloud'],
    ]);
    expect(d.rows[0]!.fields.find((f) => f.label === 'Linked knowledge')).toMatchObject({ mine: '', cloud: 'FRS.pdf', changed: true });
    expect(d.rows[1]!.fields.filter((f) => f.changed).map((f) => f.label)).toEqual(['Title', 'Version']);
    expect(d.suite.find((f) => f.label === 'Suite name')).toMatchObject({ mine: '09 Contact Us', cloud: '09 Contact', changed: true });
  });
});

describe('scripts travel (BR-SYNC-18, D98)', () => {
  const recorded = (over: Partial<TestCase> = {}) => test('t-cnt-01', 'CNT-01', { script: { state: 'recorded', fromRunId: 'run-9', version: 2, at: '2026-11-20T10:00:00.000Z', by: 'Sam Tan' }, ...over });
  it('a recorded script travels with its basis; none, reset or failed by AI do not', () => {
    expect(toScriptContent(recorded())).toMatchObject({ testId: 't-cnt-01', version: 2, at: '2026-11-20T10:00:00.000Z', by: 'Sam Tan', fromRunId: 'run-9', basis: scriptBasis(recorded()) });
    for (const state of ['none', 'reset', 'failed_ai'] as const) expect(toScriptContent(recorded({ script: { state } }))).toBeUndefined();
  });
  it('the basis follows BR-SCRIPT-02: steps change it, a title does not', () => {
    expect(scriptBasis(recorded({ title: 'Other title' }))).toBe(scriptBasis(recorded()));
    expect(scriptBasis(recorded({ steps: ['Something else'] }))).not.toBe(scriptBasis(recorded()));
    expect(scriptBasis(recorded({ expectedResult: 'Other' }))).not.toBe(scriptBasis(recorded()));
  });
  it('an older script without a recorded time stays stable when the test is edited', () => {
    const old = recorded({ script: { state: 'recorded' } });
    const edited: TestCase = { ...old, title: 'Edited', version: 5, updatedAt: '2026-12-01T00:00:00.000Z' };
    expect(toScriptContent(edited)).toEqual(toScriptContent(old));
  });
  it('never a conflict: newest recording wins; only the cloud has one → get; only here → send', () => {
    const here = toScriptContent(recorded())!;
    expect(scriptDirection(here, { removed: false, recordedAt: '2026-11-21T00:00:00.000Z' })).toBe('get');
    expect(scriptDirection(here, { removed: false, recordedAt: '2026-11-19T00:00:00.000Z' })).toBe('send');
    expect(scriptDirection(undefined, { removed: false, recordedAt: '2026-11-19T00:00:00.000Z' })).toBe('get');
    expect(scriptDirection(here, { removed: true })).toBe('send');
  });
  it('scripts count as one on the Projects line, like results', () => {
    const item = (kind: SyncItem['kind'], direction: SyncItem['direction']) => ({ kind, direction }) as SyncItem;
    expect(projectSyncText({ items: [item('script', 'get'), item('script', 'get'), item('suite', 'get')], resultsToSend: 0, resultsToGet: 2 })).toBe('3 to get');
    expect(itemsText([item('script', 'get'), item('script', 'get'), item('suite', 'get')])).toBe('1 suite, 2 scripts');
  });
});

describe("teammates' runs in the Runs list (BR-SYNC-11, D98)", () => {
  it('Ran by: You for this machine, the person for a teammate; options You first, counted', () => {
    const runs = [{}, { pulledAt: 'x', ranBy: 'Ali Rahman' }, {}, { pulledAt: 'x', ranBy: 'Ali Rahman' }, { pulledAt: 'x', ranBy: 'Bea Lim' }];
    expect(ranByLabel(runs[0]!)).toBe('You');
    expect(ranByLabel(runs[1]!)).toBe('Ali Rahman');
    expect(ranByOptions(runs)).toEqual([{ label: 'You', count: 2 }, { label: 'Ali Rahman', count: 2 }, { label: 'Bea Lim', count: 1 }]);
  });
});

describe('holding back changes to send (D114, BR-SYNC-22)', () => {
  const item = (key: string, change: 'added' | 'changed' = 'changed', direction: 'send' | 'get' = 'send') => ({ key, kind: key.split(':')[0] as never, direction, change, module: 'suites' as const, itemId: key, name: key });
  const items = [item('suite:s9', 'added'), item('test:t1', 'added'), item('test:t2'), item('platform:p9', 'added'), item('environment:e9', 'added'), item('account:a1', 'added'), item('script:t1'), item('suite:s1', 'changed')];
  const content: Record<string, unknown> = {
    'test:t1': { suiteId: 's9' },
    'test:t2': { suiteId: 's1' }, // its suite only changed: not needed
    'account:a1': { platformId: 'p9', environmentId: 'e9' },
    'platform:p9': { urls: { e9: 'https://x', 'env-uat': null } },
    'script:t1': { testId: 't1' },
  };
  const needs = sendNeeds(items, (k) => content[k] as never);
  it('a test needs its new suite; an account its new platform and environment; a script the test being sent', () => {
    expect(needs).toEqual({ 'test:t1': ['suite:s9'], 'account:a1': ['platform:p9', 'environment:e9'], 'platform:p9': ['environment:e9'], 'script:t1': ['test:t1'] });
  });
  it('holding an item keeps what needs it; ticking an item ticks what it needs', () => {
    expect([...heldWithDependents(['suite:s9'], needs)].sort()).toEqual(['script:t1', 'suite:s9', 'test:t1']);
    expect([...heldWithDependents(['environment:e9'], needs)].sort()).toEqual(['account:a1', 'environment:e9', 'platform:p9']);
    const held = heldWithDependents(['suite:s9', 'environment:e9'], needs);
    expect([...releaseWithNeeds('script:t1', held, needs)].sort()).toEqual(['account:a1', 'environment:e9', 'platform:p9']);
    expect([...releaseWithNeeds('account:a1', held, needs)].sort()).toEqual(['script:t1', 'suite:s9', 'test:t1']);
  });
  it('the Projects line counts behind the arrows', () => {
    expect(projectSyncCounts({ items: [item('test:t1'), item('test:t2'), item('test:t3', 'changed', 'get')], resultsToSend: 0, resultsToGet: 0 })).toEqual({ send: 2, get: 1, conflicts: 0 });
  });
  it('the outcome says what stayed on this computer', () => {
    expect(syncOutcomeText({ sent: [{ kind: 'test' }], got: [], resultsSent: 0, resultsGot: 0, kept: 2, sync: 4 })).toBe('Synced (Sync #4): sent 1 test case; kept 2 changes on this computer.');
    expect(syncOutcomeText({ sent: [], got: [], resultsSent: 0, resultsGot: 0, kept: 1 })).toBe('Nothing synced; kept 1 change on this computer.');
  });
});
