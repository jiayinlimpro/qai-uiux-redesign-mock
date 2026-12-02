import type { CcReason, FailReason, ID, Result, ResultStep, Run, Status, TestCase } from '@/data/types';
import { carriedKnownIssue } from './resultRules';

/**
 * Manual testing (D113, BR-MANUAL): a person tests each test of a manual run and records its result. Pure rules; the
 * data layer stores what they return.
 */

/** BR-MANUAL-03: the statuses a tester records. Not run is what a test without a result shows at Finish. */
export type ManualStatus = 'passed' | 'failed' | 'couldnt_complete';
export const MANUAL_STATUSES: ManualStatus[] = ['passed', 'failed', 'couldnt_complete'];

/** BR-MANUAL-04: the reasons a tester picks from. QAI-only reasons (QAI or AI service, AI couldn't finish) are not offered. */
export const MANUAL_REASONS: { failed: FailReason[]; couldnt_complete: CcReason[] } = {
  failed: ['product_bug', 'needs_confirmation', 'test_data_problem', 'test_case_unclear', 'blocked'],
  couldnt_complete: ['environment_down'],
};

/** What the tester enters for one test (BR-MANUAL-03). Steps and rows hold only what was marked (optional, BR-MANUAL-05). */
export interface ManualResultInput {
  status: ManualStatus;
  reason?: FailReason | CcReason;
  /** What actually happened: required for Failed and Couldn't complete. */
  found?: string;
  steps?: { index: number; status: 'passed' | 'failed' }[];
  dataRows?: { rowId: ID; status: 'passed' | 'failed' }[];
  evidence?: NonNullable<Result['evidence']>;
  note?: string;
  /** Time spent on this test (from opening it to saving). */
  durationMs: number;
}

/** BR-MANUAL-01: "Tested on" is required (browser, and device if any), at most 80 characters. */
export function validateTestedOn(text: string): string | undefined {
  const t = text.trim();
  if (!t) return 'Enter what you test on, for example Chrome on Windows.';
  if (t.length > 80) return 'Keep it under 80 characters.';
  return undefined;
}

/** BR-MANUAL-03/04: Found and a reason are required for Failed and Couldn't complete. */
export function validateManualResult(input: Pick<ManualResultInput, 'status' | 'reason' | 'found'>): { found?: string; reason?: string } {
  if (input.status === 'passed') return {};
  const reasons: readonly string[] = MANUAL_REASONS[input.status];
  return {
    ...(input.found?.trim() ? {} : { found: 'Describe what actually happened.' }),
    ...(input.reason && reasons.includes(input.reason) ? {} : { reason: 'Choose a reason.' }),
  };
}

/** BR-MANUAL-05: the first step marked Failed, if any. */
export const firstFailedStep = (steps: ManualResultInput['steps']) => steps?.filter((s) => s.status === 'failed').sort((a, b) => a.index - b.index)[0]?.index;

/** BR-MANUAL-05: a step marked Failed makes the test Failed (unless the tester chose Couldn't complete). */
export function suggestedStatus(current: ManualStatus | null, steps: ManualResultInput['steps']): ManualStatus | null {
  return firstFailedStep(steps) && current !== 'couldnt_complete' ? 'failed' : current;
}

/**
 * BR-MANUAL-03: the result a manual run stores for one test. The tester's verdict sits where an AI run keeps the AI's
 * (aiVerdict), with who and when (recordedBy); no browsers, no cost; unmarked steps are Not run ("Not marked").
 */
export function buildManualResult(
  run: Pick<Run, 'id' | 'number'>,
  test: Pick<TestCase, 'id' | 'testId' | 'title' | 'version' | 'steps' | 'expectedResult'>,
  input: ManualResultInput,
  by: string,
  at: string,
  id?: ID,
  /** The test's previous result (D116: its Known issue mark carries to a failure). */
  previous?: Pick<Result, 'id' | 'status' | 'knownIssue'>,
  /** D118: who recorded it. */
  byId?: ID,
): Result {
  const status: Status = input.status;
  const reason = status === 'passed' ? undefined : input.reason;
  const failedStep = firstFailedStep(input.steps);
  const marks = new Map((input.steps ?? []).map((s) => [s.index, s.status]));
  const found = input.found?.trim();
  const steps: ResultStep[] = test.steps.map((text, i) => {
    const mark = marks.get(i + 1);
    return {
      index: i + 1,
      text,
      status: mark ?? 'not_run',
      durationMs: 0,
      actions: [],
      ...(mark === 'failed' && i + 1 === failedStep && found ? { check: { expected: test.expectedResult?.trim() || 'Not recorded', found, ok: false } } : {}),
    };
  });
  const known = carriedKnownIssue(status, previous); // D116: a failure keeps the previous result's Known issue
  const note = input.note?.trim();
  return {
    id: id ?? `res-${run.number}-${test.testId.toLowerCase()}-${Math.random().toString(36).slice(2, 6)}`,
    runId: run.id,
    testId: test.id,
    testVersion: test.version,
    mode: 'manual',
    testSnapshot: { testId: test.testId, title: test.title },
    status,
    ...(reason ? { reason } : {}),
    aiVerdict: { status, ...(reason ? { reason } : {}), confidence: 'high' },
    perBrowser: [],
    ...(input.dataRows?.length ? { dataRows: input.dataRows.map((r) => ({ ...r })) } : {}),
    ...(status !== 'passed' && found ? { failure: { stepIndex: failedStep ?? 0, expected: test.expectedResult?.trim() || 'Not recorded', found } } : {}),
    ...(known ? { knownIssue: known } : {}),
    steps,
    cost: 0,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    flags: {},
    ...(note ? { note } : {}),
    stepsSource: 'test',
    recordedBy: { by, ...(byId ? { byId } : {}), at },
    ...(input.evidence?.length ? { evidence: input.evidence.map((e) => ({ ...e })) } : {}),
  };
}

/** BR-MANUAL-06: the next test to test after `testId`: the next one without a result, wrapping round; null when all have one. */
export function nextUntested(testIds: ID[], tested: Set<ID>, after: ID | null): ID | null {
  const start = after ? testIds.indexOf(after) + 1 : 0;
  for (let k = 0; k < testIds.length; k++) {
    const id = testIds[(start + k) % testIds.length]!;
    if (!tested.has(id)) return id;
  }
  return null;
}

/** BR-MANUAL-02: a manual run is In progress until Finish. */
export const isManualRun = (run: Pick<Run, 'manual'>) => Boolean(run.manual);
