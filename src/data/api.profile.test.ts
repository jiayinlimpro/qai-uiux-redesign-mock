import * as api from './api';
import { resetMockDb, setMockLatency } from './mock/store';

beforeAll(() => setMockLatency(0));
beforeEach(() => resetMockDb());

describe('your profile, linked to QAI Cloud (D118, D119)', () => {
  it('the profile is your QAI Cloud account; records store who; the name comes from QAI Cloud', async () => {
    const before = await api.getGlobalSettings();
    expect(before.profile).toEqual({ id: 'u-sam', name: 'Sam Tan' });
    const r = await api.overrideResult('res-12-abt-03', { status: 'passed', reason: 'Confirmed', proofLink: 'https://example.com/p' });
    expect(r.overrides!.at(-1)).toMatchObject({ by: 'Sam Tan', byId: 'u-sam' });
    await expect(api.saveProfile({ name: 'Someone else' })).rejects.toThrow('Your name comes from your QAI Cloud account.');
    expect((await api.listPeople()).find((p) => p.id === 'u-ali')).toEqual({ id: 'u-ali', name: 'Ali Rahman' });
  });
});

describe('signing in and out of QAI Cloud (D119)', () => {
  it('signed out, everything local keeps working; syncing waits and says why; signing in sends what waited', async () => {
    expect((await api.getSession()).state).toBe('signed_in');
    await api.signOut();
    expect((await api.getSession()).state).toBe('signed_out');
    expect((await api.getSyncStatus('p-qcfixer'))).toMatchObject({ session: 'signed_out' });
    await expect(api.syncProject('p-qcfixer')).rejects.toThrow('Sign in to QAI Cloud to sync.');
    await expect(api.getSyncReview('p-qcfixer')).rejects.toThrow('Sign in to QAI Cloud to sync.');
    // Local work goes on: a manual run and its result.
    const run = await api.startManualRun({ projectId: 'p-qcfixer', testIds: ['t-cnt-01'], environmentId: 'env-uat', testedOn: 'Chrome' });
    await api.saveManualResult(run.id, 't-cnt-01', { status: 'passed', durationMs: 1 });
    expect((await api.listRunUploads('p-qcfixer'))[run.id]).toBe('waiting');
    await api.signIn();
    expect((await api.getSession()).state).toBe('signed_in');
    expect((await api.listRunUploads('p-qcfixer'))[run.id]).not.toBe('waiting');
  });

  it('when the company ends the session, QAI asks to sign in again', async () => {
    await api.expireSession();
    expect((await api.getSession()).state).toBe('expired');
    await expect(api.syncProject('p-qcfixer')).rejects.toThrow('Your QAI Cloud sign-in ended. Sign in again to sync.');
  });

  it('removed from the project: no access, sync stops, the local copy stays', async () => {
    await api.switchUser('u-ali');
    const { mutateWorld } = await import('./mock/store');
    mutateWorld((w) => {
      const p = w.cloud.projects.find((x) => x.id === 'cp-qcfixer')!;
      p.members = p.members.filter((m) => m.userId !== 'u-ali');
    });
    const s = (await api.getSyncStatus('p-qcfixer', { refresh: true }))!;
    expect(s).toMatchObject({ noAccess: true, canSync: false });
    expect((await api.listLibraryTests('p-qcfixer')).length).toBeGreaterThan(0);
  });
});
