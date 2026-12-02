/**
 * Cross-check fixes (2026-12-02), QAI Cloud: rules that the code had drifted from.
 */
import * as api from './api';
import { getWorld, mutate, mutateWorld, resetMockDb, setMockLatency } from './mock/store';
import { auditSentence } from '@/lib/auditRules';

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

describe('Second cross-check (D130), QAI Cloud', () => {
  it("BR-SYNC-15: a Tester can't bring a version back (it changes the library)", async () => {
    await api.applyDemoScenario(6);
    mutateWorld((w) => {
      w.cloud.projects.find((p) => p.id === 'cp-qcfixer')!.members.find((m) => m.userId === 'u-sam')!.role = 'tester';
    });
    await api.listSyncStatuses({ refresh: true });
    const entry = (await api.getSyncHistory('cp-qcfixer')).find((h) => h.changes.some((c) => c.kind === 'test'))!;
    const change = entry.changes.find((c) => c.kind === 'test')!;
    await expect(api.bringBackVersion('p-qcfixer', entry.number, change.key)).rejects.toThrow("You're a Tester in this project");
  });

  it('BR-SYNC-05: a Sync whose only change was dropped (script reset by a test it got) gets no number', async () => {
    const w0 = getWorld();
    const cloudScripts = new Set(w0.cloud.revisions.filter((r) => r.kind === 'script').map((r) => r.itemId));
    const t = w0.desktops['u-sam']!.tests.find((x) => x.projectId === 'p-qcfixer' && x.location === 'suites' && !cloudScripts.has(x.id))!;
    mutateWorld((w) => {
      w.desktops['u-sam']!.tests.find((x) => x.id === t.id)!.script = { state: 'recorded', at: new Date().toISOString() };
    });
    await api.switchUser('u-ali');
    mutate((db) => {
      const at = db.tests.find((x) => x.id === t.id)!;
      at.steps = [...at.steps, 'Extra step.'];
      at.version += 1;
    });
    await api.syncProject('p-qcfixer');
    await api.switchUser('u-sam');
    const before = getWorld().cloud.syncs.length;
    await api.getSyncStatus('p-qcfixer', { refresh: true });
    const out = await api.syncProject('p-qcfixer');
    expect(getWorld().cloud.syncs.length).toBe(before);
    expect(out.sync).toBeUndefined();
    expect(out.sent).toEqual([]);
  });

  it('BR-AUDIT-01: a workspace role reads as a workspace role', async () => {
    await api.switchUser('u-nadia');
    await api.setWorkspaceRole('u-mei', 'viewer');
    const ev = (await api.listAuditEvents()).filter((e) => e.action === 'workspace_role_changed').at(-1)!;
    expect(auditSentence(ev)).toMatch(/→ Workspace viewer$/);
  });
});
