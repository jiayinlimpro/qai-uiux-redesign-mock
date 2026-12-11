import { describe, expect, it } from 'vitest';
import type { Result, ResultStep } from '@/data/types';
import {
  allBrowserSteps,
  applyOverride,
  canCarryKnownIssue,
  carriedKnownIssue,
  latestResultBefore,
  markResult,
  unmarkResult,
  resultKnownIssue,
  decisionDiff,
  decisionKeys,
  isOverruled,
  mergeResultDecisions,
  newerResultThan,
  browserEvidence,
  browserNotRunNote,
  latestByBrowser,
  leadBrowser,
  latestOverride,
  platformForStartPage,
  browserMarks,
  buildBugReportFor,
  bugReportScreenshots,
  buildResultRows,
  canOverride,
  clampRect,
  comparedSteps,
  dataRowsBreakdown,
  defaultExpandedStep,
  failureHeadline,
  formatBugReport,
  hasBugReport,
  NO_RESULT_FILTERS,
  notComparedReason,
  notComparedText,
  reasonCounts,
  reasonGroups,
  reasonOptions,
  rectFromCorners,
  rollUpBrowsers,
  rowDetails,
  setVisualDismissed,
  shownRows,
  sortResultRows,
  validateOverride,
  versionLine,
  visualFlagCount,
  visualMark,
  visualResultText,
  withStatus,
  previousReplayOf,
} from './resultRules';

const step = (index: number, status: ResultStep['status'], extra: Partial<ResultStep> = {}): ResultStep => ({ index, text: `Step ${index} text.`, status, durationMs: 1000, actions: [], ...extra });
const result = (over: Partial<Result> = {}): Result => ({
  id: 'r1',
  runId: 'run-12',
  testId: 't-cnt-04',
  testVersion: 2,
  mode: 'ai',
  testSnapshot: { testId: 'CNT-04', title: 'Contact phone and email links' },
  status: 'failed',
  reason: 'needs_confirmation',
  aiVerdict: { status: 'failed', reason: 'needs_confirmation', confidence: 'medium' },
  perBrowser: [{ browser: 'chrome', status: 'failed' }],
  failure: { stepIndex: 2, expected: 'tel: link', found: 'https://wa.link/mgz96d' },
  steps: [step(1, 'passed', { screenshotId: 's1' }), step(2, 'failed', { screenshotId: 's2' }), step(3, 'not_run')],
  cost: 0.07,
  durationMs: 174_000,
  flags: {},
  ...over,
});

describe('rows (BR-STATUS-01, D55, D46)', () => {
  const tests = [
    { id: 'a', testId: 'CNT-02', title: 'B', suiteId: 's1' },
    { id: 'b', testId: 'CNT-01', title: 'A', suiteId: 's1' },
    { id: 'c', testId: 'T-01', title: 'C', suiteId: null },
  ];
  const suites = [{ id: 's1', name: '09 Contact Us' }];
  it('one row per test in the run; no result → Not run, with the stop note', () => {
    const rows = buildResultRows({ testIds: ['a', 'b', 'c'], stoppedAt: { done: 1, total: 3, at: 'x' } }, [result({ id: 'ra', testId: 'a' })], tests, suites);
    expect(rows.map((r) => [r.displayId, r.status, r.suiteName])).toEqual([
      ['CNT-02', 'failed', '09 Contact Us'],
      ['CNT-01', 'not_run', '09 Contact Us'],
      ['T-01', 'not_run', 'Not in a suite'],
    ]);
    expect(rows[1]!.note).toBe('The run was stopped before this test');
    expect(rows[1]!.cost).toBeNull();
  });
  it('D112: the Known issue label comes only from the mark saved on the result', () => {
    const saved = result({ id: 'ra', testId: 'a', knownIssue: { ticketRef: 'BUG-1', markedAt: 'x' } });
    const rows = buildResultRows({ testIds: ['a', 'b'] }, [saved, result({ id: 'rb', testId: 'b' })], tests, suites);
    expect(rows.map((r) => r.knownIssue)).toEqual([true, false]);
  });
  it('a deleted test shows its snapshot', () => {
    const [row] = buildResultRows({ testIds: ['gone'] }, [result({ testId: 'gone' })], tests, suites);
    expect(row).toMatchObject({ displayId: 'CNT-04', title: 'Contact phone and email links', deleted: true });
  });
  it('second line: reason · mode · suite (Overridden replaces the reason)', () => {
    expect(rowDetails({ reason: 'product_bug', mode: 'ai', suiteName: '04 About Us', overridden: false })).toBe('Product bug · AI · 04 About Us');
    expect(rowDetails({ reason: 'product_bug', mode: 'script', suiteName: 'X', overridden: true })).toBe('Overridden · Script · X');
  });
});

describe('sorting and filters (BR-LIST-03 / BR-LIST-04)', () => {
  const row = (displayId: string, status: Result['status'], extra: object = {}) => ({ key: displayId, testId: displayId, result: null, displayId, title: displayId, deleted: false, suiteName: '', cost: 0, knownIssue: false, overridden: false, status, ...extra });
  const rows = [row('PRT-02', 'passed'), row('ABT-03', 'failed', { reason: 'product_bug', mode: 'ai' }), row('NAV-01', 'not_run'), row('GEN-02', 'couldnt_complete', { reason: 'ai_couldnt_finish', mode: 'ai', worthALook: 'Low confidence verdict' }), row('ABT-10', 'failed', { reason: 'blocked', mode: 'script' }), row('ABT-2', 'failed', { mode: 'script', reason: 'blocked' })];
  it('Failed → Couldn’t complete → Passed → Not run, then by ID (numeric)', () => {
    expect(sortResultRows(rows).map((r) => r.displayId)).toEqual(['ABT-2', 'ABT-03', 'ABT-10', 'GEN-02', 'PRT-02', 'NAV-01']);
  });
  it('reason options follow the status; hidden for Passed and Not run', () => {
    expect(reasonOptions('failed')).toEqual(['product_bug', 'needs_confirmation', 'test_data_problem', 'test_case_unclear', 'blocked']);
    expect(reasonOptions('couldnt_complete')).toEqual(['environment_down', 'service_problem', 'ai_couldnt_finish']);
    expect(reasonOptions('all')).toHaveLength(8);
    expect(reasonOptions('passed')).toBeNull();
    expect(reasonOptions('not_run')).toBeNull();
  });
  it('D87: reason options are grouped by status; All has both groups; none for Passed and Not run', () => {
    expect(reasonGroups('failed')!.map((g) => g.status)).toEqual(['failed']);
    expect(reasonGroups('couldnt_complete')![0]!.reasons).toEqual(['environment_down', 'service_problem', 'ai_couldnt_finish']);
    expect(reasonGroups('all')!.map((g) => [g.status, g.reasons.length])).toEqual([['failed', 5], ['couldnt_complete', 3]]);
    expect(reasonGroups('passed')).toBeNull();
    expect(reasonGroups('not_run')).toBeNull();
  });
  it('D87: reason counts follow the other filters, not the chosen reason', () => {
    const all = reasonCounts(rows, NO_RESULT_FILTERS);
    expect(all).toMatchObject({ product_bug: 1, blocked: 2, ai_couldnt_finish: 1, needs_confirmation: 0, environment_down: 0 });
    expect(reasonCounts(rows, { ...NO_RESULT_FILTERS, reason: 'product_bug' })).toEqual(all);
    expect(reasonCounts(rows, { ...NO_RESULT_FILTERS, mode: 'script' })).toMatchObject({ product_bug: 0, blocked: 2, ai_couldnt_finish: 0 });
    expect(reasonCounts(rows, { ...NO_RESULT_FILTERS, status: 'failed' }).ai_couldnt_finish).toBe(0);
    expect(reasonCounts(rows, { ...NO_RESULT_FILTERS, search: 'abt-10' }).blocked).toBe(1);
  });
  it('changing the status drops a reason that is no longer offered', () => {
    const f = { ...NO_RESULT_FILTERS, status: 'failed' as const, reason: 'blocked' as const };
    expect(withStatus(f, 'all').reason).toBe('blocked');
    expect(withStatus(f, 'couldnt_complete').reason).toBe('all');
  });
  it('filters by status, reason, mode, search and Worth a look; shown = filtered + sorted', () => {
    expect(shownRows(rows, { ...NO_RESULT_FILTERS, status: 'failed', mode: 'script' }).map((r) => r.displayId)).toEqual(['ABT-2', 'ABT-10']);
    expect(shownRows(rows, { ...NO_RESULT_FILTERS, reason: 'product_bug' }).map((r) => r.displayId)).toEqual(['ABT-03']);
    expect(shownRows(rows, { ...NO_RESULT_FILTERS, search: 'abt' })).toHaveLength(3);
    expect(shownRows(rows, { ...NO_RESULT_FILTERS, worthALook: true }).map((r) => r.displayId)).toEqual(['GEN-02']);
  });
});

describe('result detail', () => {
  it('failure headline uses the AI verdict and the failing step (BR-REASON-04 card)', () => {
    expect(failureHeadline(result())).toBe('Failed at step 2 of 3: Step 2 text.');
    expect(failureHeadline(result({ aiVerdict: { status: 'couldnt_complete', confidence: 'low' } }))).toMatch(/^Couldn't complete at step 2 of 3/);
    expect(failureHeadline(result({ failure: undefined }))).toBeNull();
  });
  it('the failed step is expanded by default', () => {
    expect(defaultExpandedStep(result().steps)).toBe(2);
    expect(defaultExpandedStep([step(1, 'passed')])).toBeNull();
  });
  it('version line (BR-VERSION-02)', () => {
    expect(versionLine(2, 2)).toBe('Ran on test v2 (current)');
    expect(versionLine(1, 3)).toBe('Ran on test v1 (old) · now v3');
    expect(versionLine(2, null)).toBe('Ran on test v2');
  });
  it('browser roll-up and marks (BR-STATUS-03)', () => {
    expect(rollUpBrowsers([{ status: 'passed' }, { status: 'failed' }])).toBe('failed');
    expect(rollUpBrowsers([{ status: 'passed' }, { status: 'couldnt_complete' }])).toBe('couldnt_complete');
    expect(rollUpBrowsers([{ status: 'passed' }, { status: 'passed' }])).toBe('passed');
    expect(rollUpBrowsers([{ status: 'passed' }, { status: 'not_run' }])).toBe('not_run');
    expect(browserMarks([{ browser: 'chrome', status: 'passed' }])).toEqual([]);
    // D85: marks only when the browsers disagree; the row's status icon covers the rest.
    expect(browserMarks([{ browser: 'chrome', status: 'passed' }, { browser: 'firefox', status: 'passed' }, { browser: 'webkit', status: 'passed' }])).toEqual([]);
    expect(browserMarks([{ browser: 'chrome', status: 'failed' }, { browser: 'firefox', status: 'not_run' }])).toEqual([
      { label: 'Chrome', status: 'failed' },
      { label: 'Firefox', status: 'not_run' },
    ]);
    expect(browserMarks([{ browser: 'chrome', status: 'passed' }, { browser: 'webkit', status: 'failed' }])).toEqual([
      { label: 'Chrome', status: 'passed' },
      { label: 'Safari', status: 'failed' },
    ]);
  });
  it('data rows breakdown (BR-STATUS-04)', () => {
    const testData = {
      fields: [{ name: 'email', type: 'text' as const }],
      rows: [
        { id: 'r1', index: 1, values: { email: 'a@b.c' }, expected: 'accepted' as const, use: true, generated: false },
        { id: 'r2', index: 2, values: { email: 'bad' }, expected: 'rejected' as const, use: true, generated: false, variedField: 'email' },
      ],
    };
    expect(dataRowsBreakdown([{ rowId: 'r1', status: 'passed' }, { rowId: 'r2', status: 'failed' }, { rowId: 'gone', status: 'passed' }], testData)).toEqual([
      { rowId: 'r1', index: 1, varied: 'Recorded row', expected: 'Accepted', status: 'passed' },
      { rowId: 'r2', index: 2, varied: 'email = “bad”', expected: 'Rejected', status: 'failed' },
      { rowId: 'gone', index: null, varied: 'Row no longer in the test', expected: '', status: 'passed' },
    ]);
  });
});

describe('known issue on results (BR-STATUS-06, BR-ACTION-02, D116)', () => {
  const mark = { note: 'Footer link wrong', ticketRef: 'BUG-123', markedAt: 't', by: 'Sam Tan' };
  it("a new failure keeps the previous result's mark (who and when kept, where it came from); a pass, or an unmarked previous result, carries nothing", () => {
    const prev = { id: 'r1', status: 'failed' as const, knownIssue: mark };
    expect(carriedKnownIssue('failed', prev)).toEqual({ ...mark, carriedFrom: 'r1' });
    expect(carriedKnownIssue('couldnt_complete', prev)).toEqual({ ...mark, carriedFrom: 'r1' });
    expect(carriedKnownIssue('passed', prev)).toBeUndefined();
    expect(carriedKnownIssue('failed', { id: 'r0', status: 'passed' })).toBeUndefined(); // a pass ended it
    expect(carriedKnownIssue('failed', undefined)).toBeUndefined();
    expect([canCarryKnownIssue('failed'), canCarryKnownIssue('couldnt_complete'), canCarryKnownIssue('passed'), canCarryKnownIssue('not_run')]).toEqual([true, true, false, false]);
  });
  it('the previous result is the newest earlier run start, anyone\'s, Not run skipped', () => {
    const runs = [
      { id: 'a', startedAt: '2026-11-01', number: 1 },
      { id: 'b', startedAt: '2026-11-05', number: 2 },
      { id: 'c', startedAt: '2026-11-07', number: 3 },
      { id: 'now', startedAt: '2026-11-08', number: 4 },
    ];
    const rs = [
      { id: '1', testId: 't', runId: 'a', status: 'failed' as const },
      { id: '2', testId: 't', runId: 'b', status: 'failed' as const },
      { id: '3', testId: 't', runId: 'c', status: 'not_run' as const },
      { id: '4', testId: 'x', runId: 'c', status: 'failed' as const },
    ];
    expect(latestResultBefore(rs, runs, 't', runs[3]!)?.id).toBe('2');
    const same = [...runs, { id: 'tie', startedAt: '2026-11-05', number: 9 }];
    expect(latestResultBefore([...rs, { id: '5', testId: 't', runId: 'tie', status: 'passed' as const }], same, 't', runs[3]!)?.id).toBe('5'); // same instant: the higher number is later
  });
  it('marking keeps a history; removing keeps it too; a pass takes no mark', () => {
    const r = result({ status: 'failed' });
    const m = markResult(r, { note: ' x ', ticketRef: 'BUG-1' }, 'Ali Rahman', 'T1');
    expect(m.knownIssue).toEqual({ note: 'x', ticketRef: 'BUG-1', markedAt: 'T1', by: 'Ali Rahman' });
    const u = unmarkResult(markResult(m, { ticketRef: 'BUG-2' }, 'Sam Tan', 'T2'), 'Nadia Lim', 'T3');
    expect(u.knownIssue).toBeUndefined();
    expect(u.knownIssueHistory!.map((h) => [h.ticketRef ?? '', h.by, Boolean(h.removed)])).toEqual([
      ['BUG-1', 'Ali Rahman', false],
      ['BUG-2', 'Sam Tan', false],
      ['', 'Nadia Lim', true],
    ]);
    expect(markResult(result({ status: 'passed' }), { ticketRef: 'BUG-1' }, 'A', 'T').knownIssue).toBeUndefined();
  });
  it("D112: a result shows only its saved mark, never the test's current one", () => {
    expect(resultKnownIssue({ knownIssue: mark, status: 'failed' })).toEqual(mark);
    expect(resultKnownIssue({ status: 'failed' })).toBeUndefined();
    expect(resultKnownIssue(null)).toBeUndefined();
    expect(resultKnownIssue({ knownIssue: mark, status: 'passed' })).toBeUndefined(); // overridden to Passed: kept, not shown
  });
});

describe('override (BR-ACTION-01 / BR-STATUS-05)', () => {
  it('needs a reason and proof: a file, a link, or both (D99)', () => {
    expect(validateOverride({ reason: ' ', proofName: '' })).toEqual({ reason: 'Enter the reason.', proof: 'Add a proof file or a link.' });
    expect(validateOverride({ reason: 'PM confirmed', proofName: 'x.png' })).toEqual({});
    expect(validateOverride({ reason: 'PM confirmed', proofLink: 'https://app.clickup.com/t/86ex1' })).toEqual({});
    expect(validateOverride({ reason: 'PM confirmed', proofLink: 'clickup task 12' })).toEqual({ link: 'Enter a full link, starting with https://' });
    expect(validateOverride({ reason: 'PM confirmed', proofName: 'x.png', proofLink: 'ftp://x' })).toEqual({ link: 'Enter a full link, starting with https://' });
  });
  it('stores the proof file and link with the override; a link alone is enough (D99)', () => {
    const file = { type: 'image/jpeg', size: 1200, data: 'data:image/jpeg;base64,AAA' };
    const r = applyOverride(result(), { status: 'passed', reason: 'ok', proofName: ' shot.png ', proofFile: file, proofLink: ' https://x.test/1 ' }, 'Sam Tan', 't');
    expect(r.overrides![0]).toEqual({ status: 'passed', reason: 'ok', proofName: 'shot.png', proofFile: file, proofLink: 'https://x.test/1', by: 'Sam Tan', at: 't' });
    const linkOnly = applyOverride(result(), { status: 'passed', reason: 'ok', proofLink: 'https://x.test/1' }, 'Sam Tan', 't');
    expect(linkOnly.overrides![0]).toEqual({ status: 'passed', reason: 'ok', proofLink: 'https://x.test/1', by: 'Sam Tan', at: 't' });
  });
  it('the AI verdict reads as history only when the newest override disagrees with it (D99)', () => {
    expect(isOverruled(result())).toBe(false);
    expect(isOverruled(applyOverride(result(), { status: 'passed', reason: 'a', proofName: 'x' }, 'u', 't1'))).toBe(true);
    const back = applyOverride(applyOverride(result(), { status: 'passed', reason: 'a', proofName: 'x' }, 'u', 't1'), { status: 'failed', reason: 'b', proofName: 'y' }, 'u', 't2');
    expect(isOverruled(back)).toBe(false);
  });
  it('a newer result of the same test means the override changes only this run (D99, BR-SYNC-10)', () => {
    const old = result({ id: 'r-old' });
    const latest = { [old.testId]: result({ id: 'r-new' }) };
    expect(newerResultThan(old, latest)?.id).toBe('r-new');
    expect(newerResultThan(latest[old.testId]!, latest)).toBeUndefined();
    expect(newerResultThan(old, {})).toBeUndefined();
  });
  it('replaces the status, keeps the AI verdict, stores who and when', () => {
    const r = applyOverride(result(), { status: 'passed', reason: ' PM confirmed ', proofName: 'x.png' }, 'Sam Tan', '2026-11-10T10:00:00Z');
    expect(r.status).toBe('passed');
    expect(r.reason).toBeUndefined();
    expect(r.aiVerdict).toEqual(result().aiVerdict);
    expect(r.overrides).toEqual([{ status: 'passed', reason: 'PM confirmed', proofName: 'x.png', by: 'Sam Tan', at: '2026-11-10T10:00:00Z' }]);
  });
  it('keeps every override as history; the newest applies (D62)', () => {
    const first = applyOverride(result(), { status: 'passed', reason: 'a', proofName: 'x.png' }, 'Sam Tan', 't1');
    const second = applyOverride(first, { status: 'failed', reason: 'b', proofName: 'y.png' }, 'Sam', 't2');
    expect(second.overrides!.map((o) => [o.status, o.by])).toEqual([['passed', 'Sam Tan'], ['failed', 'Sam']]);
    expect(latestOverride(second)?.reason).toBe('b');
    expect(second.status).toBe('failed');
    expect(latestOverride(result())).toBeUndefined();
  });
  it('a failed override keeps the AI reason only when the AI also said Failed (BR-REASON-03)', () => {
    expect(applyOverride(result(), { status: 'failed', reason: 'x', proofName: 'y' }, 'u', 't').reason).toBe('needs_confirmation');
    const cc = result({ status: 'couldnt_complete', reason: 'environment_down', aiVerdict: { status: 'couldnt_complete', reason: 'environment_down', confidence: 'high' } });
    expect(applyOverride(cc, { status: 'failed', reason: 'x', proofName: 'y' }, 'u', 't').reason).toBeUndefined();
  });
  it('a Not run result cannot be overridden', () => {
    expect(canOverride(result({ aiVerdict: { status: 'not_run', confidence: 'high' } }))).toBe(false);
    expect(canOverride(result())).toBe(true);
  });
});

describe('screenshot viewer and visual mark (D88, BR-VISUAL-01/02)', () => {
  const base = { comparisonOn: true, excluded: false, hasPrevious: true };
  it('records why a step is not compared', () => {
    expect(notComparedReason({ ...base, mode: 'script' })).toBeUndefined();
    expect(notComparedReason({ ...base, mode: 'script', hasPrevious: false })).toBe('no_previous');
    expect(notComparedReason({ ...base, mode: 'script', excluded: true, hasPrevious: false })).toBe('test_excluded');
    expect(notComparedReason({ ...base, mode: 'ai' })).toBe('ai_run');
    expect(notComparedReason({ ...base, mode: 'data_rows' })).toBe('ai_run');
    expect(notComparedReason({ ...base, mode: 'data_rows', dataRowsReplayed: true })).toBeUndefined();
    expect(notComparedReason({ ...base, mode: 'ai', comparisonOn: false })).toBe('comparison_off');
  });
  it('says why in the viewer; an older result without a reason says so', () => {
    expect(notComparedText({ notCompared: 'no_previous' }, 'UAT', 'webkit')).toBe('No earlier replay on UAT · Safari (WebKit) to compare with.');
    expect(notComparedText({ notCompared: 'ai_run' }, 'UAT', 'chrome')).toMatch(/^AI runs are not compared/);
    expect(notComparedText({ notCompared: 'test_excluded' }, 'UAT', 'chrome')).toBe('Visual check is off for this test.');
    expect(notComparedText({}, 'UAT', 'chrome')).toBe('Not compared. Reason not recorded.');
  });
  it('D89: Visual check result text says more than the mark, and ignored areas come from the comparison', () => {
    const v = { previousScreenshotId: 'p', changedAreas: 3 };
    const shot = { screenshotId: 's' };
    expect(visualResultText({ ...shot, visual: v })).toEqual({ text: '3 areas changed', tone: 'cc' });
    expect(visualResultText({ ...shot, visual: { ...v, dismissed: { by: 'Sam Tan', at: '2026-11-03T10:00:00' } } })).toEqual({ text: 'Looks fine · Sam Tan · 3 Nov 2026', tone: 'passed' });
    expect(visualResultText({ ...shot, visual: { ...v, changedAreas: 0, ignoredAreas: 3 } })).toEqual({ text: 'No change · 3 areas ignored', tone: 'passed' });
    expect(visualResultText({ ...shot, visual: { ...v, changedAreas: 0, ignoredAreas: 1 } }).text).toBe('No change · 1 area ignored');
    expect(visualResultText({ ...shot, visual: { ...v, changedAreas: 0 } }).text).toBe('No change');
    expect(visualResultText({ ...shot })).toEqual({ text: 'No previous run', tone: 'neutral' });
    expect(visualResultText({})).toEqual({ text: 'Not run', tone: 'neutral' });
  });
  it('marks only open changes and Looks fine; no change and no comparison have no mark', () => {
    const v = { previousScreenshotId: 'p', changedAreas: 3 };
    expect(visualMark({ visual: v })).toEqual({ kind: 'changed', areas: 3 });
    expect(visualMark({ visual: { ...v, dismissed: { by: 'Sam Tan', at: '2026-11-03T10:00:00.000Z' } } })).toEqual({ kind: 'looks_fine' });
    expect(visualMark({ visual: { ...v, changedAreas: 0 } })).toBeNull();
    expect(visualMark({})).toBeNull();
  });
});

describe('visual flags (BR-VISUAL-03, D59)', () => {
  const visualResult = () =>
    result({
      status: 'passed',
      mode: 'script',
      steps: [step(1, 'passed', { visual: { previousScreenshotId: 'p1', changedAreas: 0 } }), step(2, 'passed', { visual: { previousScreenshotId: 'p2', changedAreas: 3 } }), step(3, 'passed')],
      flags: { visualChanges: 3 },
    });
  it('counts changed areas that are not dismissed', () => {
    expect(visualFlagCount(visualResult().steps)).toBe(3);
    expect(comparedSteps(visualResult().steps).map((s) => s.index)).toEqual([1, 2]);
  });
  it('Looks fine keeps the change with who and when; the flag count leaves it out; Undo restores it, with who and when (D99)', () => {
    const dismissed = setVisualDismissed(visualResult(), 2, true, { by: 'Sam Tan', at: 't' });
    expect(dismissed.steps[1]!.visual).toEqual({ previousScreenshotId: 'p2', changedAreas: 3, dismissed: { by: 'Sam Tan', at: 't' } });
    expect(dismissed.flags.visualChanges).toBeUndefined();
    const undone = setVisualDismissed(dismissed, 2, false, { by: 'Ali', at: 't2' });
    // Rule 10 (D130): the Looks fine stays recorded; the newer Undo applies.
    expect(undone.steps[1]!.visual).toEqual({ previousScreenshotId: 'p2', changedAreas: 3, dismissed: { by: 'Sam Tan', at: 't' }, reopened: { by: 'Ali', at: 't2' } });
    expect(undone.flags.visualChanges).toBe(3);
  });
});

describe('result decisions follow their result (BR-SYNC-19, D99)', () => {
  const visual = () =>
    result({
      status: 'passed',
      mode: 'script',
      steps: [step(1, 'passed', { visual: { previousScreenshotId: 'p1', changedAreas: 2 } }), step(2, 'passed', { visual: { previousScreenshotId: 'p2', changedAreas: 1 } })],
      flags: { visualChanges: 3 },
    });
  it('merging keeps every override from both copies, oldest first; the newest applies', () => {
    const mine = applyOverride(result(), { status: 'passed', reason: 'mine', proofName: 'a.png' }, 'Sam Tan', '2026-11-28T10:00:00Z');
    const theirs = applyOverride(result(), { status: 'failed', reason: 'theirs', proofLink: 'https://x.test' }, 'Ali Rahman', '2026-11-29T09:00:00Z');
    const merged = mergeResultDecisions(mine, theirs);
    expect(merged.overrides!.map((o) => o.reason)).toEqual(['mine', 'theirs']);
    expect(merged.status).toBe('failed');
    expect(mergeResultDecisions(theirs, mine)).toEqual(merged);
    expect(mergeResultDecisions(merged, mine).overrides).toHaveLength(2); // the same override is never added twice
    expect(decisionDiff(decisionKeys(mine), decisionKeys(theirs))).toEqual({ toSend: 1, toGet: 1 });
  });
  it('each step keeps the newer Looks fine and the newer Undo; the newer applies, flags are counted again', () => {
    const mine = setVisualDismissed(visual(), 1, true, { by: 'Sam Tan', at: '2026-11-28T10:00:00Z' });
    const theirs = setVisualDismissed(setVisualDismissed(visual(), 1, true, { by: 'Ali', at: '2026-11-27T10:00:00Z' }), 2, true, { by: 'Ali', at: '2026-11-27T11:00:00Z' });
    const merged = mergeResultDecisions(mine, theirs);
    expect(merged.steps[0]!.visual!.dismissed).toEqual({ by: 'Sam Tan', at: '2026-11-28T10:00:00Z' });
    expect(merged.steps[1]!.visual!.dismissed).toEqual({ by: 'Ali', at: '2026-11-27T11:00:00Z' });
    expect(merged.flags.visualChanges).toBeUndefined();
    // Step 1: mine is newer (send); step 2: only theirs (get). Their older step-1 decision is not counted.
    expect(decisionDiff(decisionKeys(mine), decisionKeys(theirs))).toEqual({ toSend: 1, toGet: 1 });
    const reopened = setVisualDismissed(merged, 2, false, { by: 'Sam Tan', at: '2026-11-29T08:00:00Z' });
    const again = mergeResultDecisions(merged, reopened);
    expect(again.steps[1]!.visual!.reopened).toEqual({ by: 'Sam Tan', at: '2026-11-29T08:00:00Z' });
    expect(again.steps[1]!.visual!.dismissed).toEqual({ by: 'Ali', at: '2026-11-27T11:00:00Z' }); // kept (rule 10, D130)
    expect(visualFlagCount(again.steps)).toBeGreaterThan(0); // the newer Undo applies
    expect(again.flags.visualChanges).toBe(1);
  });
  it('the same decisions on both copies: nothing to send or get', () => {
    const r = applyOverride(visual(), { status: 'failed', reason: 'x', proofName: 'y' }, 'u', 't');
    expect(decisionDiff(decisionKeys(r), decisionKeys(structuredClone(r)))).toEqual({ toSend: 0, toGet: 0 });
    expect(decisionKeys(visual())).toEqual([]);
  });
  it('D112: a saved Known issue mark travels as a decision; the newer one wins, never a conflict', () => {
    const older = result({ knownIssue: { ticketRef: 'BUG-1', markedAt: '2026-11-28T10:00:00Z', by: 'Sam Tan' } });
    const newer = result({ knownIssue: { ticketRef: 'BUG-2', markedAt: '2026-11-29T10:00:00Z', by: 'Ali Rahman' } });
    expect(mergeResultDecisions(older, newer).knownIssue).toMatchObject({ ticketRef: 'BUG-2' });
    expect(mergeResultDecisions(newer, older).knownIssue).toMatchObject({ ticketRef: 'BUG-2' });
    expect(mergeResultDecisions(result(), older).knownIssue).toMatchObject({ ticketRef: 'BUG-1' });
    expect(decisionDiff(decisionKeys(older), decisionKeys(newer))).toEqual({ toSend: 0, toGet: 1 });
    expect(decisionDiff(decisionKeys(newer), decisionKeys(result()))).toEqual({ toSend: 1, toGet: 0 });
  });
});

describe('ignore area drawing (BR-VISUAL-04, D45)', () => {
  it('a rectangle from two corners, as a share of the screenshot, kept inside', () => {
    expect(rectFromCorners({ x: 0.5, y: 0.6 }, { x: 0.1, y: 0.2 })).toEqual({ x: 0.1, y: 0.2, width: 0.4, height: 0.39999999999999997 });
    expect(rectFromCorners({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 })).toEqual({ x: 0.5, y: 0.5, width: 0.02, height: 0.02 });
    expect(clampRect({ x: 0.9, y: -0.1, width: 0.3, height: 0.2 })).toEqual({ x: 0.7, y: 0, width: 0.3, height: 0.2 });
  });
});

describe('bug report (BR-ACTION-03)', () => {
  const run = { number: 12, environment: { name: 'UAT', platforms: [] }, viewport: { width: 1920, height: 1080 }, startedAt: '2026-11-03T08:30:00.000Z' };
  it('only Failed results have one (D63)', () => {
    expect(hasBugReport({ status: 'failed' })).toBe(true);
    expect(hasBugReport({ status: 'couldnt_complete' })).toBe(false);
    expect(hasBugReport({ status: 'passed' })).toBe(false);
  });
  it('finds the platform by the start page host in any environment', () => {
    const platforms = [{ id: 'a', name: 'Customer website', urls: { uat: 'https://uat.qcfixer.com', prod: 'https://www.qcfixer.com' } }];
    expect(platformForStartPage('https://www.qcfixer.com/', platforms)?.name).toBe('Customer website');
    expect(platformForStartPage('https://other.test/', platforms)).toBeUndefined();
    expect(platformForStartPage(undefined, platforms)).toBeUndefined();
  });
  it("title, environment, steps up to the failing step, expected, actual, the failing step's screenshot", () => {
    const r = buildBugReportFor({ result: result(), test: { testId: 'CNT-04', title: 'Contact phone and email links' }, platformName: 'Customer website', run });
    expect(r).toMatchObject({
      title: 'Contact phone and email links: https://wa.link/mgz96d',
      environment: 'UAT · Customer website · Chrome · 1920×1080 · Run #12, 3 Nov 2026',
      steps: ['Step 1 text.', 'Step 2 text.'],
      expected: 'tel: link',
      actual: 'https://wa.link/mgz96d',
      screenshot: { stepIndex: 2, screenshotId: 's2', atProblemStep: true },
      earlierScreenshots: [{ stepIndex: 1, screenshotId: 's1' }],
    });
    expect(formatBugReport(r)).toBe(
      'Contact phone and email links: https://wa.link/mgz96d\n\nEnvironment: UAT · Customer website · Chrome · 1920×1080 · Run #12, 3 Nov 2026\n\nSteps to reproduce:\n1. Step 1 text.\n2. Step 2 text.\n\nExpected: tel: link\nActual: https://wa.link/mgz96d\n\nScreenshot: step 2',
    );
  });
  it('BR-RUN-16 (D135): the browser version and operating system the run recorded; never the QAI version', () => {
    const recorded = { ...run, versions: { qai: '3.0.0', os: 'Windows 11', browsers: { chrome: '131' } } };
    const r = buildBugReportFor({ result: result(), test: { testId: 'CNT-04', title: 'Contact phone and email links' }, platformName: 'Customer website', run: recorded });
    expect(r.environment).toBe('UAT · Customer website · Chrome 131 · Windows 11 · 1920×1080 · Run #12, 3 Nov 2026');
    expect(r.environment).not.toContain('3.0.0');
  });
  it('D113: a manual run shows what the tester used, nothing else', () => {
    const manual = { ...run, manual: { testedOn: 'Chrome on iPhone 15' } };
    const r = buildBugReportFor({ result: result(), test: { testId: 'CNT-04', title: 'Contact phone and email links' }, run: manual });
    expect(r.environment).toBe('UAT · Chrome on iPhone 15 · Run #12, 3 Nov 2026');
  });
  it('a visual change report (6.2 Mark as bug)', () => {
    const res = result({ status: 'passed', failure: undefined, steps: [step(1, 'passed', { screenshotId: 's1' }), step(2, 'passed', { screenshotId: 's2', visual: { previousScreenshotId: 'p', changedAreas: 3 } })] });
    const r = buildBugReportFor({ result: res, test: { testId: 'NAV-01', title: 'Homepage loads' }, run, visualStep: { index: 2, previousRunName: 'Run #9' } });
    expect(r.expected).toBe('The page looks as it did in Run #9.');
    expect(r.actual).toBe('3 areas changed at step 2 (Step 2 text).');
    expect(r.screenshot).toEqual({ stepIndex: 2, screenshotId: 's2', atProblemStep: true });
    expect(r.earlierScreenshots).toEqual([]);
  });
  it("D90: the failing step's screenshot, else the last one before it; none → no screenshot line", () => {
    const steps = [{ index: 1, screenshotId: 's1' }, { index: 2, screenshotId: 's2' }, { index: 3 }, { index: 4, screenshotId: 's4' }];
    expect(bugReportScreenshots(steps, 2)).toEqual({ screenshot: { stepIndex: 2, screenshotId: 's2', atProblemStep: true }, earlierScreenshots: [{ stepIndex: 1, screenshotId: 's1' }] });
    expect(bugReportScreenshots(steps, 3)).toEqual({
      screenshot: { stepIndex: 2, screenshotId: 's2', atProblemStep: false },
      earlierScreenshots: [{ stepIndex: 1, screenshotId: 's1' }],
    });
    expect(bugReportScreenshots([{ index: 1 }], 1)).toEqual({ earlierScreenshots: [] });
    const r = buildBugReportFor({ result: result({ steps: [step(1, 'passed'), step(2, 'failed')] }), test: { testId: 'CNT-04', title: 'Contact phone and email links' }, run });
    expect(r.screenshot).toBeUndefined();
    expect(formatBugReport(r)).not.toContain('Screenshot');
  });
});

describe('evidence per browser (D86)', () => {
  // NAV-07 in #7: passed in Chrome and Firefox, failed in Safari; the result-level evidence is Safari's.
  const safariSteps = [step(1, 'passed', { screenshotId: 'w1' }), step(2, 'failed', { screenshotId: 'w2', visual: { previousScreenshotId: 'pw2', changedAreas: 2 } })];
  const passSteps = (b: string) => [step(1, 'passed', { screenshotId: `${b}1` }), step(2, 'passed', { screenshotId: `${b}2`, visual: { previousScreenshotId: `p${b}2`, changedAreas: 1 } })];
  const failure = { stepIndex: 2, expected: 'A services menu opens', found: 'No menu in Safari' };
  const multi = result({
    mode: 'script',
    reason: 'product_bug',
    aiVerdict: { status: 'failed', reason: 'product_bug', confidence: 'high' },
    perBrowser: [
      { browser: 'chrome', status: 'passed', steps: passSteps('c'), durationMs: 1000 },
      { browser: 'firefox', status: 'passed', steps: passSteps('f'), durationMs: 900 },
      { browser: 'webkit', status: 'failed', steps: safariSteps, failure, reason: 'product_bug', durationMs: 1050 },
    ],
    failure,
    steps: safariSteps,
    flags: { visualChanges: 4 },
  });

  it('the lead browser is the first with the rolled-up status', () => {
    expect(leadBrowser(multi.perBrowser)).toBe('webkit');
    expect(leadBrowser([{ browser: 'chrome', status: 'failed' }, { browser: 'firefox', status: 'not_run' }])).toBe('chrome');
    expect(leadBrowser([{ browser: 'chrome', status: 'passed' }, { browser: 'firefox', status: 'passed' }])).toBe('chrome');
  });

  it("each browser's own evidence; the lead by default", () => {
    expect(browserEvidence(multi)).toMatchObject({ browser: 'webkit', status: 'failed', lead: true, failure, reason: 'product_bug' });
    const ff = browserEvidence(multi, 'firefox');
    expect(ff).toMatchObject({ browser: 'firefox', status: 'passed', lead: false, durationMs: 900 });
    expect(ff.failure).toBeUndefined();
    expect(ff.steps!.map((x) => x.screenshotId)).toEqual(['f1', 'f2']);
    // A single-browser result: the result-level evidence.
    expect(browserEvidence(result())).toMatchObject({ browser: 'chrome', status: 'failed', lead: true, failure: result().failure });
    // A browser that did not run has no evidence.
    const notRun = result({ perBrowser: [{ browser: 'chrome', status: 'failed' }, { browser: 'firefox', status: 'not_run' }] });
    expect(browserEvidence(notRun, 'firefox')).toMatchObject({ status: 'not_run', lead: false, steps: null });
    expect(allBrowserSteps(multi).map((x) => x.screenshotId)).toEqual(['w1', 'w2', 'c1', 'c2', 'f1', 'f2', 'w1', 'w2']);
  });

  it('why a browser was not run (BR-RUN-03)', () => {
    const ai = result({ mode: 'ai', perBrowser: [{ browser: 'chrome', status: 'failed' }, { browser: 'firefox', status: 'not_run' }] });
    expect(browserNotRunNote(ai, 'firefox')).toBe('Not run in Firefox: the AI run in Chrome failed, so there was no script to replay.');
    const cc = result({ mode: 'ai', perBrowser: [{ browser: 'chrome', status: 'couldnt_complete' }, { browser: 'webkit', status: 'not_run' }] });
    expect(browserNotRunNote(cc, 'webkit')).toBe("Not run in Safari (WebKit): the AI run in Chrome couldn't complete, so there was no script to replay.");
    expect(browserNotRunNote(result({ mode: 'script', perBrowser: [{ browser: 'chrome', status: 'passed' }, { browser: 'firefox', status: 'not_run' }] }), 'firefox')).toBe('Not run in Firefox.');
  });

  it("each browser's most recent result, only when the test ran in more than one browser (Suites › By browser)", () => {
    const r13 = result({ id: 'r13', perBrowser: [{ browser: 'chrome', status: 'passed' }] });
    const r7 = result({ id: 'r7', perBrowser: multi.perBrowser });
    const r1 = result({ id: 'r1', perBrowser: [{ browser: 'chrome', status: 'failed' }] });
    expect(latestByBrowser([r13, r7, r1]).map((x) => [x.browser, x.status, x.result.id])).toEqual([
      ['chrome', 'passed', 'r13'],
      ['firefox', 'passed', 'r7'],
      ['webkit', 'failed', 'r7'],
    ]);
    expect(latestByBrowser([r13, r1])).toEqual([]);
  });

  it("Looks fine on one browser's step; flags count every browser", () => {
    const next = setVisualDismissed(multi, 2, true, { by: 'QA', at: 'now' }, 'firefox');
    expect(next.perBrowser[1]!.steps![1]!.visual!.dismissed).toEqual({ by: 'QA', at: 'now' });
    expect(next.steps[1]!.visual!.dismissed).toBeUndefined();
    expect(next.flags.visualChanges).toBe(3); // Safari 2 + Chrome 1; Firefox dismissed
    const lead = setVisualDismissed(multi, 2, true, { by: 'QA', at: 'now' });
    expect(lead.steps[1]!.visual!.dismissed).toBeDefined();
    expect(lead.perBrowser[2]!.steps![1]!.visual!.dismissed).toBeDefined();
    expect(lead.flags.visualChanges).toBe(2);
  });

  it("the bug report describes the chosen browser's evidence", () => {
    const run = { number: 7, environment: { name: 'Prod', platforms: [] }, viewport: { width: 1920, height: 1080 }, startedAt: '2026-10-06T09:00:00.000Z' };
    const r = buildBugReportFor({ result: multi, test: { testId: 'NAV-07', title: 'Our Services mega menu' }, run });
    expect(r.environment).toBe('Prod · Safari (WebKit) · 1920×1080 · Run #7, 6 Oct 2026');
    expect(r.actual).toBe('No menu in Safari');
    expect(r.screenshot?.screenshotId).toBe('w2');
    expect(r.earlierScreenshots.map((x) => x.screenshotId)).toEqual(['w1']);
  });
});

describe('BR-VISUAL-02 previousReplayOf (D126)', () => {
  const runs = [
    { id: 'r1', number: 1, startedAt: '2026-11-01T09:00:00Z', environmentId: 'uat' },
    { id: 'a4', number: 4, startedAt: '2026-11-03T09:00:00Z', environmentId: 'uat' }, // a teammate's run: its own numbers
    { id: 'r2', number: 2, startedAt: '2026-11-02T09:00:00Z', environmentId: 'prod' },
    { id: 'r3', number: 3, startedAt: '2026-11-04T09:00:00Z', environmentId: 'uat' },
  ];
  const res = (id: string, runId: string, mode: 'script' | 'ai' = 'script') => ({ id, runId, testId: 't', status: 'passed' as const, mode });
  const results = [res('x1', 'r1'), res('x4', 'a4'), res('x2', 'r2'), res('ai', 'a4', 'ai')];
  it('takes the latest earlier replay by run start, by anyone, in the same environment', () => {
    expect(previousReplayOf(results, runs, 't', runs[3]!)?.id).toBe('x4');
  });
  it('skips replays from before the current script and ones that cannot be used here', () => {
    expect(previousReplayOf(results, runs, 't', runs[3]!, 'a4')?.id).toBe('x4');
    expect(previousReplayOf(results, runs, 't', runs[3]!, undefined, (r) => r.runId !== 'a4')?.id).toBe('x1');
    expect(previousReplayOf([res('x1', 'r1')], runs, 't', runs[3]!, 'a4')).toBeUndefined();
  });
  it('needs the same browser and viewport (D130)', () => {
    const vp = { width: 1920, height: 1080 };
    const sized = runs.map((r) => ({ ...r, viewport: r.id === 'a4' ? { width: 1280, height: 720 } : vp }));
    expect(previousReplayOf(results, sized, 't', sized[3]!)?.id).toBe('x1');
    const firefoxOnly = [{ ...res('x1', 'r1'), perBrowser: [{ browser: 'firefox' as const, status: 'passed' as const }] }];
    expect(previousReplayOf(firefoxOnly, runs, 't', runs[3]!, undefined, undefined, 'chrome')).toBeUndefined();
    expect(previousReplayOf(firefoxOnly, runs, 't', runs[3]!, undefined, undefined, 'firefox')?.id).toBe('x1');
  });
});
