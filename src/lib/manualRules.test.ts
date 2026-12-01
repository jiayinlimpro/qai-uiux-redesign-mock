import { buildManualResult, firstFailedStep, MANUAL_REASONS, nextUntested, suggestedStatus, validateManualResult, validateTestedOn } from './manualRules';

const run = { id: 'run-20', number: 20 };
const test = { id: 't-cnt-04', testId: 'CNT-04', title: 'Contact phone and email links', version: 2, steps: ['Open Contact Us', 'Check the phone link', 'Check the email link'], expectedResult: 'tel: and mailto: links' };

describe('manual testing (BR-MANUAL, D113)', () => {
  it('Tested on is required and short (BR-MANUAL-01)', () => {
    expect(validateTestedOn('  ')).toMatch(/Enter what you test on/);
    expect(validateTestedOn('x'.repeat(81))).toMatch(/under 80/);
    expect(validateTestedOn('Chrome on Windows')).toBeUndefined();
  });

  it('Found and a reason are required for Failed and Couldn’t complete; nothing for Passed (BR-MANUAL-03/04)', () => {
    expect(validateManualResult({ status: 'passed' })).toEqual({});
    expect(validateManualResult({ status: 'failed' })).toEqual({ found: 'Describe what actually happened.', reason: 'Choose a reason.' });
    expect(validateManualResult({ status: 'failed', found: 'Opens WhatsApp', reason: 'product_bug' })).toEqual({});
    expect(validateManualResult({ status: 'couldnt_complete', found: 'UAT down', reason: 'product_bug' })).toEqual({ reason: 'Choose a reason.' });
    expect(validateManualResult({ status: 'couldnt_complete', found: 'UAT down', reason: 'environment_down' })).toEqual({});
    expect(MANUAL_REASONS.couldnt_complete).not.toContain('ai_couldnt_finish');
  });

  it('a step marked Failed suggests Failed, unless Couldn’t complete was chosen (BR-MANUAL-05)', () => {
    const steps = [{ index: 3, status: 'failed' as const }, { index: 2, status: 'failed' as const }, { index: 1, status: 'passed' as const }];
    expect(firstFailedStep(steps)).toBe(2);
    expect(suggestedStatus('passed', steps)).toBe('failed');
    expect(suggestedStatus(null, steps)).toBe('failed');
    expect(suggestedStatus('couldnt_complete', steps)).toBe('couldnt_complete');
    expect(suggestedStatus('passed', [{ index: 1, status: 'passed' }])).toBe('passed');
  });

  it('a failed manual result: the tester’s verdict, who and when, Found next to Expected on the failed step; no browsers, no cost', () => {
    const r = buildManualResult(run, test, { status: 'failed', reason: 'product_bug', found: ' Opens WhatsApp ', steps: [{ index: 1, status: 'passed' }, { index: 2, status: 'failed' }], durationMs: 95_000 }, 'Jia Yin', 'T', 'res-x');
    expect(r).toMatchObject({ id: 'res-x', mode: 'manual', status: 'failed', reason: 'product_bug', aiVerdict: { status: 'failed', reason: 'product_bug' }, perBrowser: [], cost: 0, durationMs: 95_000, testVersion: 2, recordedBy: { by: 'Jia Yin', at: 'T' } });
    expect(r.failure).toEqual({ stepIndex: 2, expected: 'tel: and mailto: links', found: 'Opens WhatsApp' });
    expect(r.steps.map((s) => s.status)).toEqual(['passed', 'failed', 'not_run']); // step 3: not marked
    expect(r.steps[1]!.check).toEqual({ expected: 'tel: and mailto: links', found: 'Opens WhatsApp', ok: false });
  });

  it("a pass keeps no reason or failure; no step marked means failure step 0; a failure keeps the previous result's Known issue (D116)", () => {
    const previous = { id: 'r-prev', status: 'failed' as const, knownIssue: { ticketRef: 'BUG-1', markedAt: 'm' } };
    const pass = buildManualResult(run, test, { status: 'passed', reason: 'product_bug', found: 'x', durationMs: 1 }, 'Jia Yin', 'T', undefined, previous);
    expect(pass.reason).toBeUndefined();
    expect(pass.failure).toBeUndefined();
    expect(pass.knownIssue).toBeUndefined();
    const fail = buildManualResult(run, test, { status: 'failed', reason: 'blocked', found: 'Login page missing', durationMs: 1 }, 'Jia Yin', 'T', undefined, previous);
    expect(fail.failure?.stepIndex).toBe(0);
    expect(fail.knownIssue).toMatchObject({ ticketRef: 'BUG-1', carriedFrom: 'r-prev' });
  });

  it('next test: the next one without a result, wrapping round; null when every test has one (BR-MANUAL-06)', () => {
    const ids = ['a', 'b', 'c'];
    expect(nextUntested(ids, new Set(['a']), 'a')).toBe('b');
    expect(nextUntested(ids, new Set(['b', 'c']), 'c')).toBe('a');
    expect(nextUntested(ids, new Set(), null)).toBe('a');
    expect(nextUntested(ids, new Set(ids), 'b')).toBeNull();
  });
});
