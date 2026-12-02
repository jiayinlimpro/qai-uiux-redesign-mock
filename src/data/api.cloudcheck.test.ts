/**
 * Cross-check fixes (2026-12-02), QAI Cloud: rules that the code had drifted from.
 */
import * as api from './api';
import { getWorld, mutate, resetMockDb, setMockLatency } from './mock/store';

beforeAll(() => setMockLatency(0));
beforeEach(() => resetMockDb());

describe('BR-SYNC-05 (D117): result decisions never make a numbered Sync', () => {
  it('a Known issue that waited offline goes up with a Sync, but the Sync gets no number', async () => {
    const before = getWorld().cloud.syncs.length;
    const failed = (await api.listResults('run-12')).find((r) => r.status === 'failed')!;
    await api.setOffline(true);
    await api.markKnownIssue([failed.id], { ticketRef: 'BUG-9' });
    mutate((db) => {
      db.offline = false; // back online without the automatic upload having run yet
    });
    await api.syncProject('p-qcfixer');
    expect(getWorld().cloud.syncs.length).toBe(before);
    expect(getWorld().cloud.results.find((r) => r.id === failed.id)?.knownIssue?.ticketRef).toBe('BUG-9');
  });
});

describe('BR-SYNC-17 (D106): only an Admin or Editor connects a project', () => {
  it("a Tester can't send a project's library to an empty cloud project", async () => {
    await api.switchUser('u-nadia');
    const cp = await api.createCloudProject('Tester check');
    await api.addProjectMember(cp.id, 'u-ali', 'tester');
    await api.switchUser('u-ali');
    const local = await api.createProject({ name: 'Ali local', environments: [{ id: 'env-x', name: 'UAT' }], platforms: [], defaultModel: '' });
    await expect(api.connectProjectToCloud(local.id, cp.id)).rejects.toThrow('Only an Admin or Editor of this cloud project can connect a project to it.');
    await api.switchUser('u-nadia');
    await api.setProjectMemberRole(cp.id, 'u-ali', 'editor');
    await api.switchUser('u-ali');
    await expect(api.connectProjectToCloud(local.id, cp.id)).resolves.toMatchObject({ cloud: { cloudProjectId: cp.id } });
  });
});
