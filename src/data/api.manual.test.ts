import * as api from './api';
import { getDb, resetMockDb, setMockLatency } from './mock/store';

const QC = 'p-qcfixer';
const CONTACT = ['t-cnt-01', 't-cnt-02', 't-cnt-03', 't-cnt-04'];
const start = () => api.startManualRun({ projectId: QC, testIds: CONTACT, environmentId: 'env-uat', testedOn: ' Chrome on Windows ' });

beforeAll(() => {
  setMockLatency(0);
  api.setRunSpeedForTests(5);
});
beforeEach(() => resetMockDb());

describe('manual runs (D113, BR-MANUAL)', () => {
  it('starts like any run (number, frozen tests, environment), with Tested on and no model or browsers', async () => {
    const before = Math.max(...getDb().runs.filter((r) => r.projectId === QC).map((r) => r.number));
    const run = await start();
    expect(run).toMatchObject({ number: before + 1, state: 'running', model: '', browsers: [], manual: { testedOn: 'Chrome on Windows' }, testIds: CONTACT, progress: { done: 0, total: 4, currentTestId: 't-cnt-01' } });
    expect(run.environment.name).toBe('UAT');
    await expect(api.startManualRun({ projectId: QC, testIds: CONTACT, environmentId: 'env-uat', testedOn: ' ' })).rejects.toThrow(/Enter what you test on/);
  });

  it('the engine never drives a manual run: nothing happens until the tester records a result', async () => {
    const run = await start();
    await new Promise((r) => setTimeout(r, 60));
    expect(await api.listResults(run.id)).toEqual([]);
    expect((await api.getRun(run.id)).state).toBe('running');
  });

  it('records results, moves to the next untested test, and replaces a result saved again before Finish', async () => {
    const run = await start();
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'passed', durationMs: 30_000 });
    let r = await api.getRun(run.id);
    expect(r.progress).toMatchObject({ done: 1, currentTestId: 't-cnt-02' });
    await expect(api.saveManualResult(run.id, 't-cnt-02', { status: 'failed', durationMs: 1 })).rejects.toThrow('Describe what actually happened.');
    const failed = await api.saveManualResult(run.id, 't-cnt-02', { status: 'failed', reason: 'product_bug', found: 'No error under the empty field', durationMs: 60_000 });
    expect(failed).toMatchObject({ mode: 'manual', status: 'failed', recordedBy: { by: 'Sam Tan' }, cost: 0 });
    const again = await api.saveManualResult(run.id, 't-cnt-02', { status: 'passed', durationMs: 70_000 });
    expect(again.id).toBe(failed.id);
    expect((await api.listResults(run.id)).map((x) => [x.testId, x.status])).toEqual([
      ['t-cnt-01', 'passed'],
      ['t-cnt-02', 'passed'],
    ]);
    r = await api.getRun(run.id);
    expect(r).toMatchObject({ durationMs: 100_000, progress: { done: 2, currentTestId: 't-cnt-03' } });
  });

  it('Finish completes it; untested tests are Not run; results are then frozen; the test history and latest result include it', async () => {
    const run = await start();
    await api.saveManualResult(run.id, 't-cnt-04', { status: 'failed', reason: 'product_bug', found: 'Opens WhatsApp', durationMs: 1 });
    const done = await api.finishManualRun(run.id);
    expect(done.state).toBe('completed');
    expect(done.finishedAt).toBeTruthy();
    await expect(api.saveManualResult(run.id, 't-cnt-01', { status: 'passed', durationMs: 1 })).rejects.toThrow(/finished/);
    expect((await api.getLatestResult('t-cnt-04'))?.runId).toBe(run.id);
    expect((await api.getTestHistory('t-cnt-04'))[0]).toMatchObject({ runId: run.id, mode: 'manual' });
    // An override still works on a manual result (BR-ACTION-01).
    const res = (await api.listResults(run.id))[0]!;
    expect((await api.overrideResult(res.id, { status: 'passed', reason: 'Lead rechecked', proofLink: 'https://example.com/x' })).status).toBe('passed');
  });

  it('a manual result never touches the script or the next AI run’s plan', async () => {
    const before = (await api.getTest('t-cnt-01')).script;
    const run = await start();
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'failed', reason: 'product_bug', found: 'x', durationMs: 1 });
    await api.finishManualRun(run.id);
    expect((await api.getTest('t-cnt-01')).script).toEqual(before);
  });

  it("QAI works without an AI provider: Skip for now is kept; a project starts without a model and takes the first provider's", async () => {
    const settings = await api.getGlobalSettings();
    for (const p of settings.providers) await api.removeProvider(p.id);
    await expect(api.createChat(QC, 'Explore the contact page')).rejects.toThrow('Add an AI provider in Global settings to use AI explore.');
    const skipped = await api.saveGlobalSettings({ ...(await api.getGlobalSettings()), setupSkipped: true });
    expect(skipped.setupSkipped).toBe(true);
    expect((await api.saveGlobalSettings({ ...skipped, theme: 'dark' })).setupSkipped).toBe(true); // a later save keeps it
    const project = await api.createProject({ name: 'Manual only', defaultModel: '', environments: [{ id: 'e1', name: 'UAT' }], platforms: [] });
    expect(project.defaultModel).toBe('');
    await api.saveProvider({ kind: 'anthropic', label: 'Anthropic', defaultModel: 'claude-sonnet-5-5' }, { apiKey: 'k' });
    expect((await api.getProject(project.id)).defaultModel).toBe('claude-sonnet-5-5');
  });
});
