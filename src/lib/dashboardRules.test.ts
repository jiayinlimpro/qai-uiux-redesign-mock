import {
  activityFeed,
  activityText,
  attentionList,
  environmentOptions,
  freshnessText,
  isStale,
  mixedEnvironmentsNote,
  recentlyTested,
  staleBySuite,
  summarize,
  testRows,
  weeklyTrend,
  type DashResult,
  type DashRun,
  type DashTest,
} from './dashboardRules';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const env = (name: string) => ({ name, platforms: [] });

const tests: DashTest[] = [
  { id: 't1', testId: 'A-01', title: 'One', version: 1, suiteId: 's1' },
  { id: 't2', testId: 'A-02', title: 'Two', version: 3, suiteId: 's1' },
  { id: 't3', testId: 'B-01', title: 'Three', version: 1, suiteId: 's2' },
  { id: 't4', testId: 'B-02', title: 'Four', version: 1, suiteId: 's2' },
];
const runs: DashRun[] = [
  { id: 'old', startedAt: daysAgo(20), ranBy: 'Sam Tan', environment: env('UAT') },
  { id: 'prod', startedAt: daysAgo(5), ranBy: 'Ali Rahman', environment: env('Prod') },
  { id: 'new', startedAt: daysAgo(2), finishedAt: daysAgo(1.9), ranBy: 'Ali Rahman', environment: env('uat ') },
];
const res = (runId: string, testId: string, status: DashResult['status'], extra: Partial<DashResult> = {}): DashResult => ({ id: `${runId}-${testId}`, runId, testId, status, testVersion: 1, ...extra });
const results: DashResult[] = [
  res('old', 't1', 'failed'),
  res('old', 't2', 'passed'),
  res('prod', 't1', 'failed', { reason: 'product_bug' }),
  res('new', 't1', 'passed', { overrides: [{ status: 'passed', reason: 'ok', proofName: 'p.png', by: 'Ali Rahman', at: daysAgo(1) }] }),
  res('new', 't3', 'failed', { knownIssue: { markedAt: daysAgo(1) } }), // D116: the latest result carries the mark
];

describe('dashboard rows and counts (BR-DASH-02, BR-DASH-04, BR-DASH-05)', () => {
  const rows = testRows(tests, results, runs, null, NOW);
  const by = (id: string) => rows.find((r) => r.test.id === id)!;
  it('latest result = newest run start across people; never run = Not run', () => {
    expect(by('t1')).toMatchObject({ status: 'passed', ranBy: 'Ali Rahman', environment: 'uat ', overridden: true, stale: false });
    expect(by('t4')).toMatchObject({ status: 'not_run', stale: false });
  });
  it('a result older than 14 days is Stale; a result on an older version says so', () => {
    expect(by('t2')).toMatchObject({ status: 'passed', stale: true, olderVersion: { ran: 1, now: 3 } });
    expect(isStale(daysAgo(14.5), NOW)).toBe(true);
    expect(isStale(daysAgo(13.5), NOW)).toBe(false);
  });
  it('summary: pass rate over passed + failed (BR-STATUS-02), failed split into known issue or not', () => {
    const s = summarize(rows);
    expect(s.counts).toEqual({ passed: 2, failed: 1, couldnt_complete: 0, not_run: 1 });
    expect(s.passRate).toBeCloseTo(2 / 3);
    expect(s).toMatchObject({ tests: 4, failedKnown: 1, failedNotKnown: 0, stale: 1, notRun: 1, overridden: 1, olderVersion: 1 });
    expect(s.latest).toEqual({ at: daysAgo(2), by: 'Ali Rahman', environment: 'uat ' });
  });
  it('Needs attention groups, newest first', () => {
    expect(attentionList(rows, 'known_issue').map((r) => r.test.testId)).toEqual(['B-01']);
    expect(attentionList(rows, 'failed')).toEqual([]);
    expect(attentionList(rows, 'overridden').map((r) => r.test.testId)).toEqual(['A-01']);
    expect(attentionList(rows, 'older_version').map((r) => r.test.testId)).toEqual(['A-02']);
  });
  it('stale or never run per suite, the largest share first', () => {
    expect(staleBySuite(rows, [{ suiteId: 's1', name: 'Suite 1' }, { suiteId: 's2', name: 'Suite 2' }])).toEqual([
      { suiteId: 's1', name: 'Suite 1', tests: 2, stale: 1, notRun: 0, oldest: daysAgo(20) },
      { suiteId: 's2', name: 'Suite 2', tests: 2, stale: 0, notRun: 1 },
    ]);
  });
});

describe('environments (BR-DASH-03)', () => {
  it('matched by name, any case and spacing; first spelling kept', () => {
    expect(environmentOptions(runs.map((r) => r.environment.name))).toEqual(['Prod', 'UAT']);
  });
  it('filtering keeps only that environment: Prod shows the failure UAT hides', () => {
    const prod = testRows(tests, results, runs, 'prod', NOW);
    expect(prod.find((r) => r.test.id === 't1')).toMatchObject({ status: 'failed', reason: 'product_bug' });
    expect(prod.find((r) => r.test.id === 't2')!.status).toBe('not_run');
  });
  it('a note whenever there are results from more than one environment', () => {
    expect(mixedEnvironmentsNote(['UAT'])).toBeNull();
    expect(mixedEnvironmentsNote(['Prod', 'UAT'])).toMatch(/^Results come from Prod and UAT\. /);
    expect(mixedEnvironmentsNote(['Prod', 'SIT', 'UAT'])).toMatch(/^Results come from Prod, SIT and UAT\. /);
  });
});

describe('trend and recent results (BR-DASH-07)', () => {
  it('eight rolling weeks; each test once per week (its newest result that week); empty weeks have no rate', () => {
    const t = weeklyTrend(['t1', 't2', 't3', 't4'], results, runs, null, NOW);
    expect(t).toHaveLength(8);
    const last = t[7]!;
    expect(last.counts).toMatchObject({ passed: 1, failed: 1 }); // t1 passed (newest that week, not the Prod failure), t3 failed
    expect(last.rate).toBe(0.5);
    expect(t[6]!.results).toBe(0);
    expect(t[6]!.rate).toBeNull();
    expect(t[5]!.counts).toMatchObject({ passed: 1, failed: 1 }); // 20 days ago: the third week back
  });
  it('tests run in the last 7 days: each test once, however often it ran; only library tests', () => {
    const ids = tests.map((t) => t.id);
    expect(recentlyTested(ids, results, runs, null, NOW)).toEqual({ tests: 2, runs: 2 }); // t1 ran twice
    expect(recentlyTested(ids, results, runs, 'UAT', NOW)).toEqual({ tests: 2, runs: 1 });
    expect(recentlyTested(['t3'], results, runs, null, NOW)).toEqual({ tests: 1, runs: 1 }); // t1 no longer in the library
  });
});

describe('activity and freshness (BR-DASH-06, BR-DASH-09)', () => {
  it('syncs that changed something and runs with results, newest first; texts name what happened, never a score', () => {
    const feed = activityFeed(
      [
        { at: daysAgo(1), by: 'Sam Tan', number: 2, note: 'Fix', changes: [{ kind: 'suite' }, { kind: 'account' }] },
        { at: daysAgo(0.5), by: 'Ali Rahman', number: 3, changes: [] }, // results only: the run's own item says it
      ],
      runs,
      results,
    );
    expect(feed.map((a) => a.kind)).toEqual(['sync', 'results', 'results', 'results']);
    expect(activityText(feed[0]!)).toBe('synced 1 suite, Environments (Sync #2)');
    expect(activityText(feed[1]!)).toBe('ran 2 tests on uat ');
  });
  it('freshness line', () => {
    expect(freshnessText(undefined, NOW)).toBe('No results in the cloud yet');
    expect(freshnessText({ at: daysAgo(10), by: 'Ali Rahman', environment: 'UAT' }, NOW)).toBe('Latest result: 17 Nov · Ali Rahman · UAT');
  });
});
