/**
 * Run results rules (screens/07-results.md, 6.1–6.4): rows, sorting, filters, reason guidance, version line,
 * override, visual flags, bug report. Pure functions; the rule ID is in each comment.
 */
import type { Platform, Browser, CcReason, FailReason, ID, Mode, NotComparedReason, Result, ResultOverride, ResultStep, Run, Status, Suite, TestCase, TestData, Viewport } from '@/data/types';
import { browserLabels, browserShortLabels, modeLabels, reasonLabels } from './labels';
import { compareTestIds } from './suiteRules';
import { formatDate, plural } from './format';
import { runName } from './syncRules';
import { browserWithVersion } from './runRules';
import type { NameOf } from './people';

export type Reason = FailReason | CcReason;

// ---------- rows (BR-STATUS-01, D55) ----------
export interface ResultRow {
  /** Result id, or `not-run:<testId>` for a test of the run with no result (stopped before it, D55). */
  key: string;
  testId: ID;
  result: Result | null;
  status: Status;
  displayId: string;
  title: string;
  deleted: boolean;
  reason?: Reason;
  mode?: Mode;
  suiteName: string;
  cost: number | null;
  worthALook?: string;
  knownIssue: boolean;
  overridden: boolean;
  note?: string;
}

export const NOT_IN_A_SUITE = 'Not in a suite';

/**
 * BR-STATUS-06 (D109, D112): the Known issue a result shows is only the mark saved on that result, never the test's current
 * mark, so marking, changing or removing a test's mark later never changes what an earlier result shows.
 */
export const resultKnownIssue = (r: Pick<Result, 'knownIssue' | 'status'> | null | undefined): Result['knownIssue'] =>
  // The saved record stays (rule 10); a result whose status is Passed (e.g. overridden to Passed) just doesn't show it.
  r && canCarryKnownIssue(r.status) ? r.knownIssue : undefined;

/** BR-STATUS-06 (D112): only failed and couldn't-complete results carry a Known issue; a pass never does. */
export const canCarryKnownIssue = (status: Status) => status === 'failed' || status === 'couldnt_complete';

/**
 * BR-STATUS-06 (D116): a new failed or couldn't-complete result carries the Known issue mark of the test's previous result,
 * so a known issue follows the test until a run passes (a pass carries nothing) or someone removes it.
 */
export function carriedKnownIssue(status: Status, previous: Pick<Result, 'id' | 'status' | 'knownIssue'> | undefined): Result['knownIssue'] {
  const mark = resultKnownIssue(previous);
  if (!canCarryKnownIssue(status) || !mark || !previous) return undefined;
  return { ...mark, carriedFrom: previous.id };
}

/** BR-STATUS-06 (D116): the test's previous result, before a run that started at `startedAt` (any person's; Not run skipped). */
export function latestResultBefore<R extends Pick<Result, 'testId' | 'runId' | 'status'>>(
  results: R[],
  runs: Pick<Run, 'id' | 'startedAt' | 'number'>[],
  testId: ID,
  run: Pick<Run, 'id' | 'startedAt' | 'number'>,
): R | undefined {
  // Ordered by start time, then run number (runs started in the same instant).
  const key = (r: Pick<Run, 'startedAt' | 'number'>) => `${r.startedAt}|${String(r.number).padStart(9, '0')}`;
  const order = new Map(runs.map((r) => [r.id, key(r)]));
  const now = key(run);
  return results
    .filter((r) => r.testId === testId && r.runId !== run.id && r.status !== 'not_run' && (order.get(r.runId) ?? '') < now)
    .sort((a, b) => (order.get(b.runId) ?? '').localeCompare(order.get(a.runId) ?? ''))[0];
}

/** When a result's Known issue last changed (its newest history entry, or the carried mark's time); undefined = never. */
export function knownIssueChangedAt(r: Pick<Result, 'knownIssue' | 'knownIssueHistory'>): string | undefined {
  const last = r.knownIssueHistory?.[r.knownIssueHistory.length - 1]?.at;
  const mark = r.knownIssue?.markedAt;
  return [last, mark].filter(Boolean).sort().pop();
}

type ReplayRun = Pick<Run, 'id' | 'startedAt' | 'number' | 'environmentId'> & { viewport?: Viewport };
/**
 * BR-VISUAL-02 (D126): the replay a script replay is compared with: the latest earlier script replay of the same test in
 * the same environment, browser and viewport, ordered by run start (as BR-STATUS-06), by anyone whose runs are on this
 * computer, and recorded since the current script (`scriptFromRunId`). `browser`: the browser whose screenshots are
 * compared (the earlier replay must have run on it); `usable` leaves out replays whose screenshots can't be had here.
 */
export function previousReplayOf<R extends Pick<Result, 'testId' | 'runId' | 'status' | 'mode'> & { perBrowser?: Result['perBrowser'] }>(
  results: R[],
  runs: ReplayRun[],
  testId: ID,
  run: ReplayRun,
  scriptFromRunId?: ID,
  usable: (r: R) => boolean = () => true,
  browser?: Browser,
): R | undefined {
  const byId = new Map(runs.map((r) => [r.id, r]));
  const from = scriptFromRunId ? byId.get(scriptFromRunId)?.startedAt : undefined;
  const sameViewport = (rr: ReplayRun) => !run.viewport || !rr.viewport || (rr.viewport.width === run.viewport.width && rr.viewport.height === run.viewport.height);
  const ranOn = (r: R) => !browser || !r.perBrowser || r.perBrowser.some((b) => b.browser === browser && b.status !== 'not_run');
  const candidates = results.filter((r) => {
    const rr = byId.get(r.runId);
    return r.mode === 'script' && rr?.environmentId === run.environmentId && sameViewport(rr) && ranOn(r) && (!from || rr.startedAt >= from) && usable(r);
  });
  return latestResultBefore(candidates, runs, testId, run);
}

/** BR-ACTION-02 (D116): mark or update a result's Known issue; only a failed or couldn't-complete result takes one. */
export function markResult(r: Result, input: { note?: string; ticketRef?: string }, by: string, at: string, byId?: ID): Result {
  if (!canCarryKnownIssue(r.status)) return r;
  const note = input.note?.trim();
  const ticketRef = input.ticketRef?.trim();
  const mark = { ...(note ? { note } : {}), ...(ticketRef ? { ticketRef } : {}) };
  const who = { by, ...(byId ? { byId } : {}) };
  return { ...r, knownIssue: { ...mark, markedAt: at, ...who }, knownIssueHistory: [...(r.knownIssueHistory ?? []), { ...mark, at, ...who }] };
}

/** BR-ACTION-02 (D116): remove a result's Known issue; kept in its history with who and when. */
export function unmarkResult(r: Result, by: string, at: string, byId?: ID): Result {
  if (!r.knownIssue) return r;
  const { knownIssue: _k, ...rest } = r;
  return { ...rest, knownIssueHistory: [...(r.knownIssueHistory ?? []), { at, by, ...(byId ? { byId } : {}), removed: true }] };
}
export const notRunKey = (testId: ID) => `not-run:${testId}`;

/**
 * BR-STATUS-01 / D55: one row per test in the run's frozen list. A test with no result (the run was stopped before it)
 * is Not run. Names follow BR-TEST-06 / D46 (current ID + title; the snapshot once the test is deleted).
 */
export function buildResultRows(
  run: Pick<Run, 'testIds' | 'stoppedAt' | 'manual'>,
  results: Result[],
  tests: Pick<TestCase, 'id' | 'testId' | 'title' | 'suiteId'>[],
  suites: Pick<Suite, 'id' | 'name'>[],
): ResultRow[] {
  const byTest = new Map(results.map((r) => [r.testId, r]));
  const testsById = new Map(tests.map((t) => [t.id, t]));
  const suiteName = (t: { suiteId: ID | null } | undefined) => (t?.suiteId ? (suites.find((s) => s.id === t.suiteId)?.name ?? NOT_IN_A_SUITE) : NOT_IN_A_SUITE);
  return run.testIds.map((testId) => {
    const r = byTest.get(testId) ?? null;
    const t = testsById.get(testId);
    const name = t ? { displayId: t.testId, title: t.title, deleted: false } : r ? { displayId: r.testSnapshot.testId, title: r.testSnapshot.title, deleted: true } : { displayId: '(deleted test)', title: '', deleted: true };
    return {
      key: r?.id ?? notRunKey(testId),
      testId,
      result: r,
      status: r?.status ?? 'not_run',
      ...name,
      ...(r?.reason ? { reason: r.reason } : {}),
      ...(r ? { mode: r.mode } : {}),
      suiteName: t ? suiteName(t) : '',
      cost: r && r.mode !== 'manual' ? r.cost : null, // D113: a manual result has no AI cost
      ...(r?.flags.worthALook ? { worthALook: r.flags.worthALook } : {}),
      knownIssue: Boolean(resultKnownIssue(r)),
      overridden: Boolean(r?.overrides?.length),
      ...(r?.note ? { note: r.note } : !r && run.manual ? { note: 'Not tested' } : !r && run.stoppedAt ? { note: 'The run was stopped before this test' } : {}),
    };
  });
}

// ---------- sorting and filters (BR-LIST-03 / BR-LIST-04) ----------
const STATUS_ORDER: Record<Status, number> = { failed: 0, couldnt_complete: 1, passed: 2, not_run: 3 };

// BR-LIST-03: flat list sorted Failed → Couldn't complete → Passed → Not run, then by ID.
export function sortResultRows<R extends Pick<ResultRow, 'status' | 'displayId'>>(rows: R[]): R[] {
  return [...rows].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || compareTestIds(a.displayId, b.displayId));
}

export const FAIL_REASONS: FailReason[] = ['product_bug', 'needs_confirmation', 'test_data_problem', 'test_case_unclear', 'blocked']; // BR-REASON-01
export const CC_REASONS: CcReason[] = ['environment_down', 'service_problem', 'ai_couldnt_finish']; // BR-REASON-02

export type StatusFilter = Status | 'all';

// BR-LIST-03: reason options depend on the status: failed reasons for Failed, couldn't-complete reasons for
// Couldn't complete, all for All; hidden (null) for Passed and Not run.
export function reasonOptions(status: StatusFilter): Reason[] | null {
  if (status === 'failed') return FAIL_REASONS;
  if (status === 'couldnt_complete') return CC_REASONS;
  if (status === 'all') return [...FAIL_REASONS, ...CC_REASONS];
  return null;
}

/**
 * BR-LIST-03 (D87): the reason options grouped by the status they belong to, so "All" shows a Failed group and a
 * Couldn't complete group instead of one mixed list. null for Passed and Not run (no reasons; the filter is disabled).
 */
export function reasonGroups(status: StatusFilter): { status: 'failed' | 'couldnt_complete'; reasons: Reason[] }[] | null {
  if (status === 'failed') return [{ status: 'failed', reasons: FAIL_REASONS }];
  if (status === 'couldnt_complete') return [{ status: 'couldnt_complete', reasons: CC_REASONS }];
  if (status === 'all') return [{ status: 'failed', reasons: FAIL_REASONS }, { status: 'couldnt_complete', reasons: CC_REASONS }];
  return null;
}

export interface ResultFilterState {
  status: StatusFilter;
  reason: Reason | 'all';
  mode: Mode | 'all';
  search: string;
  worthALook: boolean;
}
export const NO_RESULT_FILTERS: ResultFilterState = { status: 'all', reason: 'all', mode: 'all', search: '', worthALook: false };

export function hasActiveResultFilters(f: ResultFilterState): boolean {
  return f.status !== 'all' || f.reason !== 'all' || f.mode !== 'all' || f.search.trim() !== '' || f.worthALook;
}

/** BR-LIST-03: a status change drops a reason that is no longer offered. */
export function withStatus(f: ResultFilterState, status: StatusFilter): ResultFilterState {
  const options = reasonOptions(status);
  return { ...f, status, reason: f.reason !== 'all' && options?.includes(f.reason) ? f.reason : 'all' };
}

// BR-LIST-03: status (summary buttons), reason, mode (AI / Script / Data rows), search (ID / title), Worth a look [PROPOSAL].
export function matchesResultFilters(row: Pick<ResultRow, 'status' | 'reason' | 'mode' | 'displayId' | 'title' | 'worthALook'>, f: ResultFilterState): boolean {
  if (f.status !== 'all' && row.status !== f.status) return false;
  if (f.reason !== 'all' && row.reason !== f.reason) return false;
  if (f.mode !== 'all' && row.mode !== f.mode) return false;
  if (f.worthALook && !row.worthALook) return false;
  const q = f.search.trim().toLowerCase();
  return !q || row.displayId.toLowerCase().includes(q) || row.title.toLowerCase().includes(q);
}

/**
 * BR-LIST-03 (D87): how many rows each reason option would show, given every other filter (status, mode, search,
 * Worth a look). Computed from the rows, never hard-coded; the current reason choice does not change the counts.
 */
export function reasonCounts(rows: Pick<ResultRow, 'status' | 'reason' | 'mode' | 'displayId' | 'title' | 'worthALook'>[], f: ResultFilterState): Record<Reason, number> {
  const counts = Object.fromEntries([...FAIL_REASONS, ...CC_REASONS].map((r) => [r, 0])) as Record<Reason, number>;
  const others = { ...f, reason: 'all' as const };
  for (const row of rows) if (row.reason && matchesResultFilters(row, others)) counts[row.reason] += 1;
  return counts;
}

/** BR-LIST-03 + BR-LIST-04: the rows shown (filtered, sorted); "Select all shown" selects exactly these. */
export function shownRows<R extends ResultRow>(rows: R[], f: ResultFilterState): R[] {
  return sortResultRows(rows.filter((r) => matchesResultFilters(r, f)));
}

// ---------- reason guidance (BR-REASON-04, 04 · F5) ----------
export const reasonGuidance: Record<Reason, { explanation: string; action: string }> = {
  product_bug: { explanation: 'The platform clearly does not work (an error, crash, missing element or wrong data), or a linked document confirms the expected result.', action: 'Copy the bug report into ClickUp; re-run the test after the fix.' },
  needs_confirmation: { explanation: 'The behaviour looks deliberate and no linked document confirms the expected result.', action: 'Confirm with the BA or PM, then report a bug or edit the test.' },
  test_data_problem: { explanation: 'The account or data the test needs did not work.', action: 'Fix the account in Environments or the test data in Suites, then re-run.' },
  test_case_unclear: { explanation: 'The steps or the expected result can be read more than one way.', action: 'Edit the test (Save and re-run).' },
  blocked: { explanation: 'An earlier failure stopped this test from reaching its checks.', action: 'Fix the root failure first, then re-run the group.' },
  environment_down: { explanation: 'The site did not respond.', action: 'Check the site, then re-run.' },
  service_problem: { explanation: 'QAI or the AI provider failed (for example the key or credits).', action: 'Fix the key or credits in Global settings, then resume or re-run.' },
  ai_couldnt_finish: { explanation: 'The AI ran out of steps or could not reach a verdict.', action: 'Filter this reason, select all shown and use Re-run with model….' },
};

/**
 * "Failed at step 2 of 3: <step>" for the failure summary card; null when there is no failure evidence. D113: a manual
 * result with no step marked (stepIndex 0) reads "Failed" alone.
 */
export function failureHeadline(result: Pick<Result, 'aiVerdict' | 'failure' | 'steps'>): string | null {
  const point = failurePoint(result);
  if (!point) return null;
  const step = result.steps.find((s) => s.index === result.failure!.stepIndex);
  return `${point}${step ? `: ${step.text}` : ''}`;
}

/** "Failed at step 2 of 3" without the step text (D99: the override card's AI verdict column). */
export function failurePoint(result: Pick<Result, 'aiVerdict' | 'failure' | 'steps'>): string | null {
  if (!result.failure || (result.aiVerdict.status !== 'failed' && result.aiVerdict.status !== 'couldnt_complete')) return null;
  const verb = result.aiVerdict.status === 'failed' ? 'Failed' : "Couldn't complete";
  if (!result.failure.stepIndex) return verb; // D113: a manual result with no step marked
  return `${verb} at step ${result.failure.stepIndex} of ${result.steps.length}`;
}

/** D113: whose verdict a result carries: the AI's, or for a manual result the tester's. */
export const verdictLabel = (r: Pick<Result, 'recordedBy'>) => (r.recordedBy ? "Tester's verdict" : 'AI verdict');

/** The step to expand by default: the failed (or couldn't-complete) step (07-results 6.1). */
export function defaultExpandedStep(steps: Pick<ResultStep, 'index' | 'status'>[]): number | null {
  return steps.find((s) => s.status === 'failed' || s.status === 'couldnt_complete')?.index ?? null;
}

// ---------- versions (BR-VERSION-02) ----------
export function versionLine(testVersion: number, currentVersion: number | null): string {
  if (currentVersion === null) return `Ran on test v${testVersion}`;
  return testVersion === currentVersion ? `Ran on test v${testVersion} (current)` : `Ran on test v${testVersion} (old) · now v${currentVersion}`;
}

// ---------- browsers and data rows (BR-STATUS-03 / BR-STATUS-04) ----------
// BR-STATUS-03: failed if any browser failed; else couldn't complete if any; else passed if all passed; else not run.
export function rollUpBrowsers(perBrowser: { status: Status }[]): Status {
  if (perBrowser.some((b) => b.status === 'failed')) return 'failed';
  if (perBrowser.some((b) => b.status === 'couldnt_complete')) return 'couldnt_complete';
  if (perBrowser.length > 0 && perBrowser.every((b) => b.status === 'passed')) return 'passed';
  return 'not_run';
}

/**
 * Short browser names for row marks ("Chrome ✓ Safari ✕"), BR-STATUS-03: only when the browsers disagree (D85).
 * When every browser has the same status, the row's status icon already says it.
 */
export function browserMarks(perBrowser: { browser: Browser; status: Status }[]): { label: string; status: Status }[] {
  if (perBrowser.length < 2 || perBrowser.every((b) => b.status === perBrowser[0]!.status)) return [];
  return perBrowser.map((b) => ({ label: browserShortLabels[b.browser], status: b.status }));
}

// BR-STATUS-04 / BR-DATA-04: Row · varied field/value · Expected · Result. Rows removed from the test since keep their result.
export function dataRowsBreakdown(
  dataRows: NonNullable<Result['dataRows']>,
  testData: TestData | undefined,
): { rowId: ID; index: number | null; varied: string; expected: string; status: Status }[] {
  return dataRows.map((d) => {
    const row = testData?.rows.find((r) => r.id === d.rowId);
    if (!row) return { rowId: d.rowId, index: null, varied: 'Row no longer in the test', expected: '', status: d.status };
    const field = row.index === 1 ? null : row.variedField;
    return {
      rowId: d.rowId,
      index: row.index,
      varied: row.index === 1 ? 'Recorded row' : field ? `${field} = “${row.values[field] ?? ''}”` : 'Several fields',
      expected: row.expected === 'accepted' ? 'Accepted' : 'Rejected',
      status: d.status,
    };
  });
}

// ---------- override (BR-ACTION-01 / BR-STATUS-05) ----------
/** Single result only; a Not run result has no verdict to override. */
export const canOverride = (r: Pick<Result, 'aiVerdict'>) => r.aiVerdict.status !== 'not_run';

export type { ResultOverride };

/** What the Override dialog sends (BR-ACTION-01, D99): proof is a file, a link, or both. */
export interface OverrideInput {
  status: 'passed' | 'failed';
  reason: string;
  proofName?: string;
  proofFile?: ResultOverride['proofFile'];
  proofLink?: string;
}

/** D99: a proof link is a full web address (http or https). */
export function isWebLink(text: string): boolean {
  try {
    const u = new URL(text.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/** BR-ACTION-01 (D99): a reason, and proof: a file, a link, or both. A link must be a full web address. */
export function validateOverride(input: Pick<OverrideInput, 'reason' | 'proofName' | 'proofLink'>): { reason?: string; proof?: string; link?: string } {
  const name = input.proofName?.trim() ?? '';
  const link = input.proofLink?.trim() ?? '';
  return {
    ...(input.reason.trim() ? {} : { reason: 'Enter the reason.' }),
    ...(name || link ? {} : { proof: 'Add a proof file or a link.' }),
    ...(link && !isWebLink(link) ? { link: 'Enter a full link, starting with https://' } : {}),
  };
}

/** The override that applies: the newest one (D62). */
export const latestOverride = (r: Pick<Result, 'overrides'>): ResultOverride | undefined => r.overrides?.[r.overrides.length - 1];

/** D99: the newest override says something other than the AI, so the AI's evidence reads as history ("AI verdict"). */
export function isOverruled(r: Pick<Result, 'overrides' | 'aiVerdict'>): boolean {
  const latest = latestOverride(r);
  return Boolean(latest && latest.status !== r.aiVerdict.status);
}

/**
 * BR-STATUS-05: the status comes from the newest override; the AI verdict is kept. A failed override keeps the AI's
 * failure reason when the AI also said Failed (BR-REASON-03: reasons are set by the system, never typed).
 */
function withOverrides(result: Result, overrides: ResultOverride[]): Result {
  const latest = overrides[overrides.length - 1];
  if (!latest) return result;
  const { reason: _r, ...rest } = result;
  const keepReason = latest.status === 'failed' && result.aiVerdict.status === 'failed' ? result.aiVerdict.reason : undefined;
  return { ...rest, status: latest.status, ...(keepReason ? { reason: keepReason } : {}), overrides };
}

/**
 * BR-STATUS-05: the override replaces the status used in all counts; the AI verdict is kept. Every override is kept as
 * history (oldest first) and the newest applies (D62, CLAUDE.md rule 10). D99: the proof is a file, a link, or both.
 */
export function applyOverride(result: Result, input: OverrideInput, by: string, at: string, byId?: ID): Result {
  const name = input.proofName?.trim();
  const link = input.proofLink?.trim();
  const entry: ResultOverride = {
    status: input.status,
    reason: input.reason.trim(),
    ...(name ? { proofName: name, ...(input.proofFile ? { proofFile: input.proofFile } : {}) } : {}),
    ...(link ? { proofLink: link } : {}),
    by,
    ...(byId ? { byId } : {}),
    at,
  };
  return withOverrides(result, [...(result.overrides ?? []), entry]);
}

/** D99: the test's latest result (BR-SYNC-10) when it is not this one: an override of an older result changes only its run. */
export function newerResultThan<R extends Pick<Result, 'id' | 'testId'>>(result: Pick<Result, 'id' | 'testId'>, latestByTest: Record<ID, R>): R | undefined {
  const latest = latestByTest[result.testId];
  return latest && latest.id !== result.id ? latest : undefined;
}

// ---------- result decisions (BR-SYNC-19, D99) ----------
const overrideKey = (o: Pick<ResultOverride, 'by' | 'at'>) => `${o.at}|${o.by}`;
const newerDecision = (a: VisualDecision | undefined, b: VisualDecision | undefined) => (!a ? b : !b ? a : b.at > a.at ? b : a);
/** When a step's latest visual decision was made: Looks fine or its Undo ('' when none). */
const visualDecidedAt = (v: ResultStep['visual']) => newerDecision(v?.dismissed, v?.reopened)?.at ?? '';

/**
 * BR-SYNC-19: every result decision on a result, as keys: each override, and each step's Looks fine or Undo (per browser
 * that keeps its own steps). Two copies of a result with the same keys have the same decisions.
 */
export function decisionKeys(r: Result): string[] {
  const keys = (r.overrides ?? []).map((o) => `override|${overrideKey(o)}`);
  const lead = leadBrowser(r.perBrowser);
  const add = (label: string, steps: ResultStep[] | undefined) => {
    for (const s of steps ?? []) {
      const at = visualDecidedAt(s.visual);
      if (at) keys.push(`visual|${label}|${s.index}|${looksFineOf(s.visual) ? 'fine' : 'back'}|${at}`);
    }
  };
  add('lead', r.steps);
  for (const b of r.perBrowser) if (b.browser !== lead) add(b.browser, b.steps);
  // D112: a Known issue saved on the result; one slot per result, the newest saved mark wins (same shape as a visual key).
  // D116/D117: the result's Known issue (shared triage): its newest change, a mark or a removal, is one decision slot.
  const known = knownIssueChangedAt(r);
  if (known) keys.push(`known|result|-|${r.knownIssue ? 'on' : 'off'}|${known}`);
  return keys;
}

/**
 * BR-SYNC-19: how many decisions each side would take from the other, from their keys. Overrides add up; a step keeps
 * only its newest Looks fine or Undo, so an older one on either side is not counted.
 */
export function decisionDiff(mine: string[], theirs: string[]): { toSend: number; toGet: number } {
  const mineSet = new Set(mine);
  const theirSet = new Set(theirs);
  const isOverride = (k: string) => k.startsWith('override|');
  let toSend = mine.filter((k) => isOverride(k) && !theirSet.has(k)).length;
  let toGet = theirs.filter((k) => isOverride(k) && !mineSet.has(k)).length;
  // Visual keys: "visual|<browser>|<step>|<fine|back>|<at>"; per step, the newest wins.
  const newest = new Map<string, string>();
  for (const k of [...mine, ...theirs]) {
    if (isOverride(k)) continue;
    const parts = k.split('|');
    const slot = parts.slice(0, 3).join('|');
    const prev = newest.get(slot);
    if (!prev || prev.split('|')[4]! < parts[4]!) newest.set(slot, k);
  }
  for (const k of newest.values()) {
    if (mineSet.has(k) && !theirSet.has(k)) toSend++;
    if (theirSet.has(k) && !mineSet.has(k)) toGet++;
  }
  return { toSend, toGet };
}

/** Each step keeps the newer Looks fine and the newer Undo of the two copies (BR-SYNC-19, D130); the newer of those applies. */
function mergeVisual(steps: ResultStep[], other: ResultStep[] | undefined): ResultStep[] {
  if (!other) return steps;
  return steps.map((s) => {
    const o = other.find((x) => x.index === s.index);
    if (!s.visual || !o?.visual) return s;
    const dismissed = newerDecision(s.visual.dismissed, o.visual.dismissed);
    const reopened = newerDecision(s.visual.reopened, o.visual.reopened);
    const { dismissed: _d, reopened: _r, ...visual } = s.visual;
    return { ...s, visual: { ...visual, ...(dismissed ? { dismissed } : {}), ...(reopened ? { reopened } : {}) } };
  });
}

/**
 * BR-SYNC-19 (D99): result decisions follow their result to every computer. Two copies of one result merge: every override
 * from both is kept (oldest first) and the newest applies; each step keeps the newer Looks fine and the newer Undo (the newer of those applies, D130); the newer saved Known
 * issue mark is kept (D112). Never a conflict;
 * the evidence is never changed (CLAUDE.md rule 10). A newer run changes the test's status, not this result (BR-SYNC-10).
 */
export function mergeResultDecisions(here: Result, other: Result): Result {
  const all = new Map<string, ResultOverride>();
  for (const o of [...(here.overrides ?? []), ...(other.overrides ?? [])]) if (!all.has(overrideKey(o))) all.set(overrideKey(o), o);
  const overrides = [...all.values()].sort((a, b) => a.at.localeCompare(b.at));
  const steps = mergeVisual(here.steps, other.steps);
  const perBrowser = here.perBrowser.map((b) => (b.steps ? { ...b, steps: mergeVisual(b.steps, other.perBrowser.find((x) => x.browser === b.browser)?.steps) } : b));
  const merged = withOverrides(withVisualCount(here, steps, perBrowser), overrides);
  // D116/D117: Known issue is shared triage: both copies' histories are kept, and the newer change (a mark or a removal) wins.
  // Only a failed or couldn't-complete result carries a mark (BR-STATUS-06).
  const seen = new Set<string>();
  const history = [...(here.knownIssueHistory ?? []), ...(other.knownIssueHistory ?? [])]
    .filter((h) => {
      const k = `${h.at}|${h.by}|${h.removed ? 1 : 0}|${h.ticketRef ?? ''}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  const theirsNewer = (knownIssueChangedAt(other) ?? '') > (knownIssueChangedAt(here) ?? '');
  const mark = theirsNewer ? other.knownIssue : here.knownIssue;
  const { knownIssue: _k, knownIssueHistory: _h, ...rest } = merged;
  return {
    ...rest,
    ...(mark && canCarryKnownIssue(here.aiVerdict.status) ? { knownIssue: { ...mark } } : {}),
    ...(history.length ? { knownIssueHistory: history } : {}),
  };
}

// ---------- evidence per browser (D86, BR-STATUS-03, BR-RUN-03) ----------
const BROWSER_ORDER: Browser[] = ['chrome', 'firefox', 'webkit'];

/** The browser the result's status comes from: the first, in run order, with the rolled-up status (BR-STATUS-03). */
export function leadBrowser(perBrowser: { browser: Browser; status: Status }[]): Browser | undefined {
  const status = rollUpBrowsers(perBrowser);
  return (perBrowser.find((b) => b.status === status) ?? perBrowser[0])?.browser;
}

export interface BrowserEvidence {
  browser: Browser;
  status: Status;
  /** True for the lead browser: its evidence is the result-level evidence (and the AI verdict describes it). */
  lead: boolean;
  reason?: Reason;
  failure?: Result['failure'];
  /** null: nothing stored for this browser (Not run, or Not recorded when it ran). */
  steps: ResultStep[] | null;
  durationMs?: number;
}

/**
 * D86: one browser's evidence (default: the lead browser). A multi-browser result stores each browser's own steps,
 * failure and reason; the result-level evidence is the lead browser's, so a single-browser result needs nothing more.
 */
export function browserEvidence(result: Pick<Result, 'perBrowser' | 'steps' | 'failure' | 'reason' | 'durationMs'>, browser?: Browser): BrowserEvidence {
  const lead = leadBrowser(result.perBrowser);
  const entry = result.perBrowser.find((b) => b.browser === (browser ?? lead)) ?? result.perBrowser[0];
  const which = entry?.browser ?? browser ?? lead ?? 'chrome';
  const isLead = which === lead || result.perBrowser.length < 2;
  if (entry?.steps) {
    return { browser: which, status: entry.status, lead: isLead, steps: entry.steps, ...(entry.reason ? { reason: entry.reason } : {}), ...(entry.failure ? { failure: entry.failure } : {}), ...(entry.durationMs !== undefined ? { durationMs: entry.durationMs } : {}) };
  }
  if (isLead) {
    return { browser: which, status: entry?.status ?? 'not_run', lead: true, steps: result.steps, ...(result.reason ? { reason: result.reason } : {}), ...(result.failure ? { failure: result.failure } : {}), durationMs: result.durationMs };
  }
  return { browser: which, status: entry?.status ?? 'not_run', lead: false, steps: null };
}

/** Every step of a result in every browser (finding which result a screenshot belongs to). */
export function allBrowserSteps(result: Pick<Result, 'perBrowser' | 'steps'>): ResultStep[] {
  return [...result.steps, ...result.perBrowser.flatMap((b) => b.steps ?? [])];
}

/** Why a browser has no evidence (D86). BR-RUN-03: other browsers replay the script only after the AI run in Chrome passed. */
export function browserNotRunNote(result: Pick<Result, 'mode' | 'perBrowser'>, browser: Browser): string {
  const name = browserLabels[browser];
  const chrome = result.perBrowser.find((b) => b.browser === 'chrome');
  if (result.mode === 'ai' && browser !== 'chrome' && chrome && chrome.status !== 'passed' && chrome.status !== 'not_run') {
    return `Not run in ${name}: the AI run in Chrome ${chrome.status === 'failed' ? 'failed' : "couldn't complete"}, so there was no script to replay.`;
  }
  return `Not run in ${name}.`;
}

/**
 * D86 (Suites › "By browser"): each browser's most recent result of a test, from its history (newest first), in browser
 * order. Empty unless the test has results in more than one browser. The test's status stays its latest result.
 */
export function latestByBrowser<R extends Pick<Result, 'perBrowser'>>(history: R[]): { browser: Browser; status: Status; result: R }[] {
  const seen = new Map<Browser, { browser: Browser; status: Status; result: R }>();
  for (const r of history) for (const b of r.perBrowser) if (!seen.has(b.browser)) seen.set(b.browser, { browser: b.browser, status: b.status, result: r });
  if (seen.size < 2) return [];
  return BROWSER_ORDER.filter((b) => seen.has(b)).map((b) => seen.get(b)!);
}

// ---------- visual flags (BR-VISUAL-03, D59) ----------
type VisualDecision = { by: string; byId?: ID; at: string };
/**
 * BR-VISUAL-03 (D59, D130): the Looks fine that applies to a step, if any. Looks fine and its Undo are both kept with who
 * and when (CLAUDE.md rule 10); the newer of the two applies.
 */
export function looksFineOf(v: ResultStep['visual']): VisualDecision | undefined {
  if (!v?.dismissed) return undefined;
  return !v.reopened || v.reopened.at < v.dismissed.at ? v.dismissed : undefined;
}
/** Changed areas still flagged: steps with a comparison, changes, and no "Looks fine". */
export function visualFlagCount(steps: Pick<ResultStep, 'visual'>[]): number {
  return steps.reduce((n, s) => n + (s.visual && !looksFineOf(s.visual) ? s.visual.changedAreas : 0), 0);
}

/** Steps that have a comparison with a previous run (Previous step / Next step in 6.2 move between these). */
export function comparedSteps<S extends Pick<ResultStep, 'index' | 'visual'>>(steps: S[]): S[] {
  return steps.filter((s) => s.visual?.previousScreenshotId);
}

/**
 * BR-VISUAL-01/02 (D88): why a step's screenshot is not compared, written on the step when the result is created.
 * Only script replays are compared, with the previous replay of the same test, environment, browser and viewport.
 * undefined: the step is compared, or (data rows replayed by script) the engine does not record a reason.
 */
export function notComparedReason(o: { mode: Mode; dataRowsReplayed?: boolean; comparisonOn: boolean; excluded: boolean; hasPrevious: boolean }): NotComparedReason | undefined {
  if (!o.comparisonOn) return 'comparison_off';
  if (o.mode === 'ai' || (o.mode === 'data_rows' && !o.dataRowsReplayed)) return 'ai_run';
  if (o.mode === 'data_rows') return undefined;
  if (o.excluded) return 'test_excluded';
  if (!o.hasPrevious) return 'no_previous';
  return undefined;
}

/** D88: the line the screenshot viewer shows when a step has no comparison. */
export function notComparedText(step: Pick<ResultStep, 'notCompared'>, environmentName: string, browser: Browser): string {
  switch (step.notCompared) {
    case 'ai_run':
      return 'AI runs are not compared. Only script replays are compared with the previous replay.';
    case 'no_previous':
      return `No earlier replay on ${environmentName} · ${browserLabels[browser]} to compare with.`;
    case 'test_excluded':
      return 'Visual check is off for this test.';
    case 'comparison_off':
      return 'Visual comparison was off for this project.';
    default:
      return 'Not compared. Reason not recorded.';
  }
}

/**
 * D88: the visual mark on a step's screenshot (top-right corner). Only what needs attention is marked: open changes
 * ("changed") and changes someone marked Looks fine ("looks_fine"). No change or no comparison → no mark.
 */
export type VisualMark = { kind: 'changed'; areas: number } | { kind: 'looks_fine' } | null;
export function visualMark(step: Pick<ResultStep, 'visual'>): VisualMark {
  const v = step.visual;
  if (!v?.previousScreenshotId || v.changedAreas === 0) return null;
  return looksFineOf(v) ? { kind: 'looks_fine' } : { kind: 'changed', areas: v.changedAreas };
}

/**
 * D89: the result text for a step in Suites › Visual check, where the comparison is the content, so it says more than the
 * mark: "3 areas changed" · "Looks fine · <user> · <date>" · "No change · 3 areas ignored" · "No change" · "No previous run"
 * · "Not run" (the step has no screenshot). Ignored areas come from the comparison (`visual.ignoredAreas`), never from
 * today's ignore areas, which may have been added later.
 */
export function visualResultText(step: Pick<ResultStep, 'visual' | 'screenshotId'>, nameOf: NameOf = (by) => by ?? ''): { text: string; tone: 'cc' | 'passed' | 'neutral' } {
  const v = step.visual;
  if (!step.screenshotId) return { text: 'Not run', tone: 'neutral' };
  if (!v?.previousScreenshotId) return { text: 'No previous run', tone: 'neutral' };
  const fine = looksFineOf(v);
  if (v.changedAreas > 0) return fine ? { text: `Looks fine · ${nameOf(fine.by, fine.byId)} · ${formatDate(fine.at)}`, tone: 'passed' } : { text: `${plural(v.changedAreas, 'area')} changed`, tone: 'cc' };
  return { text: v.ignoredAreas ? `No change · ${plural(v.ignoredAreas, 'area')} ignored` : 'No change', tone: 'passed' };
}

/**
 * "Looks fine" (dismiss) or Undo: the decision is stored with who and when (CLAUDE.md rule 10; D99, D130: Undo too, as
 * `reopened`). `browser` (D86): the browser whose step it is (default: the lead browser); its stored steps change, and
 * the result-level steps when it leads.
 */
export function setVisualDismissed(result: Result, stepIndex: number, looksFine: boolean, who: { by: string; byId?: ID; at: string }, browser?: Browser): Result {
  const mark = (steps: ResultStep[]) =>
    steps.map((s) => {
      if (s.index !== stepIndex || !s.visual) return s;
      // Both decisions stay recorded; the newer applies (looksFineOf).
      return { ...s, visual: looksFine ? { ...s.visual, dismissed: who } : { ...s.visual, reopened: who } };
    });
  const lead = leadBrowser(result.perBrowser);
  const which = browser ?? lead;
  const steps = !browser || which === lead || result.perBrowser.length < 2 ? mark(result.steps) : result.steps;
  const perBrowser = result.perBrowser.map((b) => (b.browser === which && b.steps ? { ...b, steps: mark(b.steps) } : b));
  return withVisualCount(result, steps, perBrowser);
}

/** Flags count every browser's open changes (each browser that ran once; the lead's are the result-level steps). */
function withVisualCount(result: Result, steps: ResultStep[], perBrowser: Result['perBrowser']): Result {
  const lead = leadBrowser(result.perBrowser);
  const count = visualFlagCount(steps) + perBrowser.filter((b) => b.browser !== lead && b.steps).reduce((n, b) => n + visualFlagCount(b.steps!), 0);
  const { visualChanges: _v, ...flags } = result.flags;
  return { ...result, steps, perBrowser, flags: count > 0 ? { ...flags, visualChanges: count } : flags };
}

// ---------- ignore areas (BR-VISUAL-04, D45) ----------
export type Rect = { x: number; y: number; width: number; height: number };
export const MIN_AREA = 0.02;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** A rectangle from two corners, as a share of the screenshot (0–1), at least MIN_AREA in each direction. */
export function rectFromCorners(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  const x1 = clamp01(Math.min(a.x, b.x));
  const y1 = clamp01(Math.min(a.y, b.y));
  const x2 = clamp01(Math.max(a.x, b.x));
  const y2 = clamp01(Math.max(a.y, b.y));
  return clampRect({ x: x1, y: y1, width: Math.max(MIN_AREA, x2 - x1), height: Math.max(MIN_AREA, y2 - y1) });
}

/** Keep a rectangle inside the screenshot (keyboard move / resize). */
export function clampRect(r: Rect): Rect {
  const width = Math.min(1, Math.max(MIN_AREA, r.width));
  const height = Math.min(1, Math.max(MIN_AREA, r.height));
  return { x: Math.min(1 - width, clamp01(r.x)), y: Math.min(1 - height, clamp01(r.y)), width, height };
}

// ---------- bug report (BR-ACTION-03) ----------
export interface BugReport {
  resultId: ID;
  title: string;
  /** env · platform · browser (with its version) · operating system · viewport · run · date (BR-RUN-16: versions only when the run recorded them) */
  environment: string;
  steps: string[];
  expected: string;
  actual: string;
  /**
   * D90: the one screenshot that shows the problem: the failing (or changed) step's, else the last one before it
   * (`atProblemStep` false). Absent when no step up to the problem has a screenshot.
   */
  screenshot?: BugReportScreenshot & { atProblemStep: boolean };
  /** D90: the other screenshots up to the problem, oldest first; offered in the dialog, not in the report text. */
  earlierScreenshots: BugReportScreenshot[];
}

export interface BugReportScreenshot {
  stepIndex: number;
  screenshotId: ID;
}

/** D90: the screenshot that shows the problem, and the earlier ones (steps up to the problem, oldest first). */
export function bugReportScreenshots(steps: Pick<ResultStep, 'index' | 'screenshotId'>[], problemStep: number): Pick<BugReport, 'screenshot' | 'earlierScreenshots'> {
  const shots = steps.filter((s) => s.index <= problemStep && s.screenshotId).map((s) => ({ stepIndex: s.index, screenshotId: s.screenshotId! }));
  const main = shots[shots.length - 1];
  return main ? { screenshot: { ...main, atProblemStep: main.stepIndex === problemStep }, earlierScreenshots: shots.slice(0, -1) } : { earlierScreenshots: [] };
}

/** Bug reports describe platform problems: Failed results only (D63). Visual compare › Mark as bug reports a visual change for any status. */
export const hasBugReport = (r: Pick<Result, 'status'>) => r.status === 'failed';

/** The platform a test uses: the one whose URL (in any environment) has the test's start page host. */
export function platformForStartPage(startPage: string | undefined, platforms: Pick<Platform, 'id' | 'name' | 'urls'>[]): Pick<Platform, 'id' | 'name' | 'urls'> | undefined {
  if (!startPage) return undefined;
  const host = (u: string) => {
    try {
      return new URL(u).host;
    } catch {
      return null;
    }
  };
  const h = host(startPage);
  return h ? platforms.find((a) => Object.values(a.urls).some((u) => u && host(u) === h)) : undefined;
}

/**
 * BR-ACTION-03: generated per result — title, environment (env · platform · browser · operating system · viewport · run ·
 * date), steps to reproduce in plain language (up to the failing step), expected, actual, screenshot (D90: the failing
 * step's, the earlier ones offered). `visualStep` → a report of a visual change at that step (6.2 Mark as bug).
 * BR-RUN-16 (D135): the browser carries its version and the operating system is added when the run recorded them; a run
 * that didn't leaves them out (a ticket never says "Not recorded"). No QAI version: the report is about the website.
 */
export function buildBugReportFor(opts: {
  result: Result;
  test: { testId: string; title: string; expectedResult?: string } ;
  platformName?: string;
  run: Pick<Run, 'number' | 'environment' | 'viewport' | 'startedAt' | 'manual' | 'versions'>;
  visualStep?: { index: number; previousRunName?: string };
  /** D86: whose evidence the report describes (default: the lead browser, the one the status comes from). */
  browser?: Browser;
}): BugReport {
  const { test, run } = opts;
  const ev = browserEvidence(opts.result, opts.browser);
  const result = { ...opts.result, steps: ev.steps ?? opts.result.steps, failure: ev.failure, reason: ev.reason };
  // A manual failure with no step marked (stepIndex 0, D113) reproduces every step.
  const failing = opts.visualStep?.index ?? (result.failure?.stepIndex || ([...result.steps].reverse().find((s) => s.status !== 'not_run')?.index ?? result.steps.length));
  const upTo = result.steps.filter((s) => s.index <= failing);
  const step = result.steps.find((s) => s.index === failing);
  const browser = ev.browser;
  const target = run.manual
    ? [run.manual.testedOn] // D113: what the tester used
    : [browserWithVersion(browser, run.versions), run.versions?.os, `${run.viewport.width}×${run.viewport.height}`];
  const environment = [run.environment.name, opts.platformName, ...target, `${runName(run)}, ${formatDate(run.startedAt)}`]
    .filter(Boolean)
    .join(' · ');
  if (opts.visualStep) {
    const areas = step?.visual?.changedAreas ?? 0;
    return {
      resultId: result.id,
      title: `${test.title}: the page looks different at step ${failing}`,
      environment,
      steps: upTo.map((s) => s.text),
      expected: `The page looks as it did in ${opts.visualStep.previousRunName ?? 'the previous run'}.`,
      actual: `${areas} ${areas === 1 ? 'area' : 'areas'} changed at step ${failing}${step ? ` (${step.text.replace(/\.$/, '')})` : ''}.`,
      ...(step?.screenshotId ? { screenshot: { stepIndex: failing, screenshotId: step.screenshotId, atProblemStep: true } } : {}),
      earlierScreenshots: [],
    };
  }
  return {
    resultId: result.id,
    title: result.failure ? `${test.title}: ${result.failure.found}` : `${test.title}: ${result.reason ? reasonLabels[result.reason] : 'does not behave as expected'}`,
    environment,
    steps: upTo.map((s) => s.text),
    expected: result.failure?.expected ?? test.expectedResult ?? '',
    actual: result.failure?.found ?? result.note ?? '',
    ...bugReportScreenshots(upTo, failing),
  };
}

/** Copy report: formatted text for a ClickUp task. Several reports are separated by a line. */
export function formatBugReport(r: Pick<BugReport, 'title' | 'environment' | 'steps' | 'expected' | 'actual' | 'screenshot'>): string {
  return [
    r.title,
    '',
    `Environment: ${r.environment}`,
    '',
    'Steps to reproduce:',
    ...r.steps.map((s, i) => `${i + 1}. ${s}`),
    '',
    `Expected: ${r.expected}`,
    `Actual: ${r.actual}`,
    ...(r.screenshot ? ['', `Screenshot: step ${r.screenshot.stepIndex}`] : []),
  ].join('\n');
}

export function formatBugReports(reports: Parameters<typeof formatBugReport>[0][]): string {
  return reports.map(formatBugReport).join('\n\n----------\n\n');
}

/** Second line of a row: "<reason> · <mode> · <suite>" (07-results 6.1). */
export function rowDetails(row: Pick<ResultRow, 'reason' | 'mode' | 'suiteName' | 'overridden' | 'note'>): string {
  return [row.overridden ? 'Overridden' : row.reason ? reasonLabels[row.reason] : null, row.mode ? modeLabels[row.mode] : null, row.suiteName || null, row.note ?? null]
    .filter(Boolean)
    .join(' · ');
}
