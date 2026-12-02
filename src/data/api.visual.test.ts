/**
 * D126 (QAI Cloud): a script replay is compared with the team's latest replay of the test, by run start.
 */
import * as api from './api';
import { getDb, mutate, resetMockDb, setMockLatency } from './mock/store';

const advanced = { headless: false, parallel: false, workers: 2, maxAiSteps: 40, maxActionsPerStep: 10 };
const waitFor = async (cond: () => boolean, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return cond();
};

beforeAll(() => {
  setMockLatency(0);
  api.setRunSpeedForTests(5);
});
beforeEach(() => resetMockDb());

/** Ali replayed CNT-01 on UAT a minute ago (synced, screenshots not downloaded). Returns Sam's own latest replay. */
function aliReplayedJustNow() {
  const db = getDb();
  const number = new Map(db.runs.map((r) => [r.id, r]));
  const own = db.results
    .filter((r) => r.testId === 't-cnt-01' && r.mode === 'script' && number.get(r.runId)?.environmentId === 'env-uat' && !number.get(r.runId)?.pulledAt)
    .sort((a, b) => number.get(b.runId)!.startedAt.localeCompare(number.get(a.runId)!.startedAt))[0]!;
  const base = number.get(own.runId)!;
  const at = new Date(Date.now() - 60_000).toISOString();
  mutate((d) => {
    d.runs.push({ ...structuredClone(base), id: 'run-ali-9', number: 9, runCode: 'AR', ranBy: 'Ali Rahman', startedAt: at, finishedAt: at, pulledAt: at });
    d.results.push({ ...structuredClone(own), id: 'res-ali-9-cnt-01', runId: 'run-ali-9', steps: own.steps.map((s) => ({ ...s, screenshotId: `shot-ali-9-${s.index}` })) });
  });
  return own;
}

async function samReplaysCnt01() {
  await api.stopRun('run-14');
  const run = await api.startRun({ projectId: 'p-qcfixer', testIds: ['t-cnt-01'], environmentId: 'env-uat', browsers: ['chrome'], model: 'gpt-4.1', forceAi: false, advanced });
  expect(await waitFor(() => getDb().runs.find((r) => r.id === run.id)!.state === 'completed')).toBe(true);
  return getDb().results.find((r) => r.runId === run.id)!;
}

describe("visual comparison uses the team's latest replay (D126)", () => {
  it("online: compares with Ali's newer replay and downloads its screenshots", async () => {
    aliReplayedJustNow();
    const r = await samReplaysCnt01();
    expect(r.mode).toBe('script');
    expect(r.steps[0]!.visual?.previousScreenshotId).toBe('shot-ali-9-1');
    expect(getDb().runs.find((x) => x.id === 'run-ali-9')!.screenshotsAt).toBeDefined();
  });

  it('offline: compares with the latest replay whose screenshots are on this computer', async () => {
    const own = aliReplayedJustNow();
    await api.setOffline(true);
    const r = await samReplaysCnt01();
    expect(r.steps[0]!.visual?.previousScreenshotId).toBe(own.steps[0]!.screenshotId);
    expect(getDb().runs.find((x) => x.id === 'run-ali-9')!.screenshotsAt).toBeUndefined();
  });
});
