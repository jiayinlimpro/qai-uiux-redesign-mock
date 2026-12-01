/**
 * QAI Cloud › Dashboard rules (D93, docs/16-cloud.md § Dashboard, BR-DASH). Pure functions over what the cloud holds:
 * each suite's latest revision (its tests) and the pushed results with their runs. Every count is computed (rule 5).
 * The desktop Overview is not involved: it stays local (BR-DASH-01).
 */
import type { ID, Result, Run, Status, SyncChange, TestCase } from '@/data/types';
import { countByStatus, passRate, type StatusCounts } from './status';
import { formatStarted, plural } from './format';
import { reasonLabels, statusLabels } from './labels';
import { itemsText, latestResultsByStart } from './syncRules';
import { resultKnownIssue } from './resultRules';

const DAY = 86_400_000;

/** BR-DASH-04: a test whose latest result is older than this many days is Stale. */
export const STALE_DAYS = 14;

/** BR-DASH-07: the weekly trend shows this many weeks. */
export const TREND_WEEKS = 8;

export type DashTest = Pick<TestCase, 'id' | 'testId' | 'title' | 'version'> & { suiteId: ID };
export type DashRun = Pick<Run, 'id' | 'startedAt' | 'finishedAt' | 'ranBy' | 'environment'>;
export type DashResult = Pick<Result, 'id' | 'runId' | 'testId' | 'status' | 'reason' | 'testVersion' | 'overrides' | 'knownIssue'>;

// ---------- BR-DASH-03 environment ----------
/** BR-DASH-03: environments do not sync, so they are matched by name (trimmed, any case). */
export const environmentKey = (name: string) => name.trim().toLowerCase();

/** BR-DASH-03: environment names, one per name (first spelling seen), alphabetical. */
export function environmentOptions(names: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const name of names) {
    const key = environmentKey(name);
    if (key && !byKey.has(key)) byKey.set(key, name.trim());
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/** BR-DASH-03: the runs in an environment (null = All environments). */
export const runsInEnvironment = <R extends Pick<Run, 'environment'>>(runs: R[], environment: string | null): R[] =>
  environment === null ? runs : runs.filter((r) => environmentKey(r.environment.name) === environmentKey(environment));

/**
 * BR-DASH-03: All environments takes each test's newest result from any environment, so a newer pass in one environment
 * can hide a failure in another. Say so whenever there are results from more than one environment.
 */
export function mixedEnvironmentsNote(environments: string[]): string | null {
  if (environments.length < 2) return null;
  const names = environments.length > 2 ? `${environments.slice(0, -1).join(', ')} and ${environments.at(-1)}` : environments.join(' and ');
  return `Results come from ${names}. Each test shows its newest result from any of them, so a pass in one can hide a failure in another: pick an environment to compare like with like.`;
}

// ---------- BR-DASH-02, BR-DASH-04, BR-DASH-05 one row per test ----------
export interface TestRow {
  test: DashTest;
  /** Latest status (BR-SYNC-10, newest run start; Not run when there is no result). */
  status: Status;
  reason?: Result['reason'];
  /** When the latest result's run started, who ran it, where. */
  lastAt?: string;
  ranBy?: string;
  environment?: string;
  resultId?: ID;
  /** BR-DASH-04: has a result, and it is older than STALE_DAYS. */
  stale: boolean;
  /** BR-DASH-05: the latest result ran on an older version of the test. */
  olderVersion?: { ran: number; now: number };
  /** BR-DASH-05: the latest result's status was overridden by a person. */
  overridden: boolean;
  knownIssue: boolean;
}

/** BR-DASH-04: older than STALE_DAYS days at `now`. */
export const isStale = (iso: string, now: Date) => now.getTime() - new Date(iso).getTime() > STALE_DAYS * DAY;

/**
 * BR-DASH-02: one row per library test (the latest revisions): its latest result in the environment (or any), and the
 * signals a lead needs to trust it (stale, older version, overridden, known issue).
 */
export function testRows(tests: DashTest[], results: DashResult[], runs: DashRun[], environment: string | null, now: Date): TestRow[] {
  const shown = runsInEnvironment(runs, environment);
  const byId = new Map(shown.map((r) => [r.id, r]));
  const latest = latestResultsByStart(results, new Map(shown.map((r) => [r.id, r.startedAt])));
  return tests.map((test) => {
    const r = latest[test.id];
    const run = r ? byId.get(r.runId) : undefined;
    // D116: a test is a known issue while its latest result carries the mark (the same mark Run results shows).
    const knownIssue = Boolean(r && resultKnownIssue(r));
    if (!r || !run) return { test, status: 'not_run', stale: false, overridden: false, knownIssue };
    return {
      test,
      status: r.status,
      ...(r.reason ? { reason: r.reason } : {}),
      lastAt: run.startedAt,
      ...(run.ranBy ? { ranBy: run.ranBy } : {}),
      environment: run.environment.name,
      resultId: r.id,
      stale: isStale(run.startedAt, now),
      ...(r.testVersion < test.version ? { olderVersion: { ran: r.testVersion, now: test.version } } : {}),
      overridden: Boolean(r.overrides?.length),
      knownIssue,
    };
  });
}

export interface DashSummary {
  tests: number;
  counts: StatusCounts;
  /** BR-STATUS-02 over the latest statuses. */
  passRate: number | null;
  failedKnown: number;
  failedNotKnown: number;
  stale: number;
  notRun: number;
  overridden: number;
  olderVersion: number;
  /** The newest latest result. */
  latest?: { at: string; by?: string; environment?: string };
  /** Environments the latest results come from (BR-DASH-03). */
  environments: string[];
}

/** BR-DASH-02: the dashboard's counts, from the rows. */
export function summarize(rows: TestRow[]): DashSummary {
  const counts = countByStatus(rows);
  const newest = rows.filter((r) => r.lastAt).sort((a, b) => (a.lastAt! < b.lastAt! ? 1 : -1))[0];
  return {
    tests: rows.length,
    counts,
    passRate: passRate(counts),
    failedKnown: rows.filter((r) => r.status === 'failed' && r.knownIssue).length,
    failedNotKnown: rows.filter((r) => r.status === 'failed' && !r.knownIssue).length,
    stale: rows.filter((r) => r.stale).length,
    notRun: counts.not_run,
    overridden: rows.filter((r) => r.overridden).length,
    olderVersion: rows.filter((r) => r.olderVersion).length,
    ...(newest ? { latest: { at: newest.lastAt!, ...(newest.ranBy ? { by: newest.ranBy } : {}), ...(newest.environment ? { environment: newest.environment } : {}) } } : {}),
    environments: environmentOptions(rows.flatMap((r) => (r.environment ? [r.environment] : []))),
  };
}

// ---------- BR-DASH-05 needs attention ----------
export type AttentionKind = 'failed' | 'couldnt_complete' | 'known_issue' | 'overridden' | 'older_version';
export const ATTENTION_KINDS: readonly AttentionKind[] = ['failed', 'couldnt_complete', 'known_issue', 'overridden', 'older_version'];
export const attentionLabels: Record<AttentionKind, string> = {
  failed: 'Failed',
  couldnt_complete: "Couldn't complete",
  known_issue: 'Known issues',
  overridden: 'Overridden',
  older_version: 'Older version',
};
export const attentionEmpty: Record<AttentionKind, string> = {
  failed: 'No failed tests apart from known issues.',
  couldnt_complete: "No test ended as Couldn't complete.",
  known_issue: 'No test is marked as a known issue.',
  overridden: 'No latest status was overridden.',
  older_version: 'Every latest result ran on the current version of its test.',
};

const attentionTest: Record<AttentionKind, (r: TestRow) => boolean> = {
  failed: (r) => r.status === 'failed' && !r.knownIssue,
  couldnt_complete: (r) => r.status === 'couldnt_complete',
  known_issue: (r) => r.knownIssue,
  overridden: (r) => r.overridden,
  older_version: (r) => Boolean(r.olderVersion),
};

/** BR-DASH-05: the tests in one Needs attention group, newest result first, then by test ID. */
export function attentionList(rows: TestRow[], kind: AttentionKind): TestRow[] {
  return rows
    .filter(attentionTest[kind])
    .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '') || a.test.testId.localeCompare(b.test.testId, undefined, { numeric: true }));
}

/** "Failed · Product bug", "Couldn't complete · Environment down", "Passed". */
export const statusWithReason = (r: Pick<TestRow, 'status' | 'reason'>) => (r.reason ? `${statusLabels[r.status]} · ${reasonLabels[r.reason]}` : statusLabels[r.status]);

// ---------- BR-DASH-04 stale or not run, per suite ----------
export interface StaleSuite {
  suiteId: ID;
  name: string;
  tests: number;
  stale: number;
  notRun: number;
  /** The oldest latest result among its stale tests. */
  oldest?: string;
}

/** BR-DASH-04: suites with stale or never-run tests, the largest share first, then by name. */
export function staleBySuite(rows: TestRow[], suites: { suiteId: ID; name: string }[]): StaleSuite[] {
  return suites
    .map((s) => {
      const own = rows.filter((r) => r.test.suiteId === s.suiteId);
      const stale = own.filter((r) => r.stale);
      const oldest = stale.map((r) => r.lastAt!).sort()[0];
      return { suiteId: s.suiteId, name: s.name, tests: own.length, stale: stale.length, notRun: own.filter((r) => r.status === 'not_run').length, ...(oldest ? { oldest } : {}) };
    })
    .filter((s) => s.stale + s.notRun > 0)
    .sort((a, b) => (b.stale + b.notRun) / b.tests - (a.stale + a.notRun) / a.tests || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** "6 of 6 tests · last result 3 Nov" / "2 never run". */
export function staleSuiteText(s: StaleSuite, now: Date): string {
  const parts = [];
  if (s.stale) parts.push(`${s.stale} of ${plural(s.tests, 'test')} stale${s.oldest ? ` (oldest ${formatStarted(s.oldest, now)})` : ''}`);
  if (s.notRun) parts.push(`${s.notRun} never run`);
  return parts.join(' · ');
}

// ---------- BR-DASH-07 weekly trend ----------
export interface TrendWeek {
  /** The week: [from, to), seven days, the last one ending now. */
  from: string;
  to: string;
  counts: StatusCounts;
  /** Tests with a result that week. */
  results: number;
  rate: number | null;
}

/**
 * BR-DASH-07: pass rate per week for the last TREND_WEEKS weeks (rolling seven-day weeks ending now). Each library test
 * counts once per week: its newest result that week (in the environment). A week without results has no rate.
 */
export function weeklyTrend(testIds: ID[], results: DashResult[], runs: DashRun[], environment: string | null, now: Date, weeks = TREND_WEEKS): TrendWeek[] {
  const library = new Set(testIds);
  const shown = runsInEnvironment(runs, environment);
  const out: TrendWeek[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const to = now.getTime() - i * 7 * DAY;
    const from = to - 7 * DAY;
    const inWeek = shown.filter((r) => {
      const t = new Date(r.startedAt).getTime();
      return t >= from && t < to;
    });
    const latest = Object.values(latestResultsByStart(results.filter((r) => library.has(r.testId)), new Map(inWeek.map((r) => [r.id, r.startedAt]))));
    const counts = countByStatus(latest);
    out.push({ from: new Date(from).toISOString(), to: new Date(to).toISOString(), counts, results: latest.length, rate: passRate(counts) });
  }
  return out;
}

/**
 * BR-DASH-07: library tests with a result from a run that started in the last `days` days (in the environment), each test
 * counted once however often it ran, and how many runs those results came from.
 */
export function recentlyTested(
  testIds: ID[],
  results: Pick<Result, 'runId' | 'testId'>[],
  runs: DashRun[],
  environment: string | null,
  now: Date,
  days = 7,
): { tests: number; runs: number } {
  const library = new Set(testIds);
  const recent = new Set(runsInEnvironment(runs, environment).filter((r) => now.getTime() - new Date(r.startedAt).getTime() <= days * DAY).map((r) => r.id));
  const counted = results.filter((r) => recent.has(r.runId) && library.has(r.testId));
  return { tests: new Set(counted.map((r) => r.testId)).size, runs: new Set(counted.map((r) => r.runId)).size };
}

// ---------- BR-DASH-09 activity ----------
export type ActivityItem =
  | { kind: 'sync'; at: string; by: string; number: number; note?: string; changes: Pick<SyncChange, 'kind'>[] }
  | { kind: 'results'; at: string; by: string; environment: string; counts: StatusCounts; tests: number };

/**
 * BR-DASH-09: what the team did, newest first: syncs that changed suites, environments or knowledge (D95), and runs
 * whose results reached the cloud. Activity only: never a ranking or a score per person.
 */
export function activityFeed(
  syncs: { at: string; by: string; number: number; note?: string; changes: Pick<SyncChange, 'kind'>[] }[],
  runs: DashRun[],
  results: Pick<Result, 'runId' | 'status'>[],
  limit = 8,
): ActivityItem[] {
  const pushes: ActivityItem[] = syncs
    .filter((x) => x.changes.length > 0)
    .map((x) => ({ kind: 'sync', at: x.at, by: x.by, number: x.number, ...(x.note ? { note: x.note } : {}), changes: x.changes }));
  const ran: ActivityItem[] = runs
    .map((run) => {
      const own = results.filter((x) => x.runId === run.id);
      return {
        kind: 'results' as const,
        at: run.finishedAt ?? run.startedAt,
        by: run.ranBy ?? 'Someone',
        environment: run.environment.name,
        counts: countByStatus(own),
        tests: own.length,
      };
    })
    .filter((x) => x.tests > 0);
  return [...pushes, ...ran].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}

/** "synced 1 suite, Environments (Sync #12)" / "ran 29 tests on UAT". */
export function activityText(a: ActivityItem): string {
  if (a.kind === 'sync') return `synced ${itemsText(a.changes)} (Sync #${a.number})`;
  return `ran ${plural(a.tests, 'test')} on ${a.environment}`;
}

/** "25 passed, 2 failed, 2 couldn't complete" (zero counts left out). */
export function countsText(c: StatusCounts): string {
  return (['passed', 'failed', 'couldnt_complete', 'not_run'] as const)
    .filter((k) => c[k] > 0)
    .map((k) => `${c[k]} ${statusLabels[k].toLowerCase()}`)
    .join(', ');
}

/** BR-DASH-06: "Latest result: Today 10:02 · Ali Rahman · UAT" / "No results in the cloud yet". */
export function freshnessText(latest: DashSummary['latest'], now: Date): string {
  if (!latest) return 'No results in the cloud yet';
  return ['Latest result: ' + formatStarted(latest.at, now), latest.by, latest.environment].filter(Boolean).join(' · ');
}
