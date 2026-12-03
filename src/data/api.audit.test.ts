/**
 * D128: the workspace audit log (QAI Cloud › Audit log). BR-AUDIT-01/02.
 */
import * as api from './api';
import { resetMockDb, setMockLatency } from './mock/store';

beforeAll(() => setMockLatency(0));
beforeEach(() => resetMockDb());

const actions = async () => (await api.listAuditEvents()).map((e) => e.action);

describe('D131: Users › Change name, run codes never reused, cloud project names', () => {
  it('a Workspace admin renames a person: validated, recorded with both names', async () => {
    await api.switchUser('u-nadia');
    await expect(api.renameWorkspaceUser('u-mei', '  ')).rejects.toThrow('Enter a name.');
    await expect(api.renameWorkspaceUser('u-mei', 'x'.repeat(61))).rejects.toThrow('Use 60 characters or fewer.');
    expect((await api.renameWorkspaceUser('u-mei', 'Mei Ling Wong')).name).toBe('Mei Ling Wong');
    const e = (await api.listAuditEvents()).find((x) => x.action === 'user_renamed')!;
    expect(e).toMatchObject({ targetId: 'u-mei', targetName: 'Mei Wong', toName: 'Mei Ling Wong' });
    await api.switchUser('u-sam');
    await expect(api.renameWorkspaceUser('u-mei', 'Someone')).rejects.toThrow();
  });

  it("a removed person's run code stays taken; the same email back restores the same person and code", async () => {
    await api.switchUser('u-nadia');
    const siti = await api.addWorkspaceUser({ name: 'Siti Tan', email: 'siti.tan@example.com' });
    expect(siti.runCode).toBe('ST2');
    await api.removeWorkspaceUser(siti.id);
    expect((await api.addWorkspaceUser({ name: 'Sara Tay', email: 'sara.tay@example.com' })).runCode).toBe('ST3');
    const back = await api.addWorkspaceUser({ name: 'Siti Tan', email: 'Siti.Tan@example.com' });
    expect(back).toMatchObject({ id: siti.id, runCode: 'ST2', workspaceRole: 'member' });
  });

  it('cloud project names have at most 100 characters; cards are sorted by name, any case', async () => {
    await api.switchUser('u-nadia');
    await expect(api.createCloudProject('x'.repeat(101))).rejects.toThrow('Use 100 characters or fewer.');
    await api.createCloudProject('alpha portal');
    const names = (await api.listCloudProjects()).map((p) => p.project.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })));
    expect(names[0]).toBe('alpha portal');
  });
});

describe('audit log (D128)', () => {
  it('starts with the workspace history: projects created, first members, the first syncs', async () => {
    await api.switchUser('u-nadia');
    const log = await api.listAuditEvents();
    expect(log.some((e) => e.action === 'project_created' && e.cloudProjectId === 'cp-qcfixer' && e.byId === 'u-nadia')).toBe(true);
    expect(log.some((e) => e.action === 'member_added' && e.targetId === 'u-ali')).toBe(true);
    expect(log.some((e) => e.action === 'synced' && e.byId === 'u-sam' && e.syncNumber === 1)).toBe(true);
  });

  it('only a Workspace admin reads it', async () => {
    await expect(api.listAuditEvents()).rejects.toThrow(); // Sam is a member
    await api.switchUser('u-nadia');
    expect((await api.listAuditEvents()).length).toBeGreaterThan(0);
  });

  it('records people, roles, settings, connections and sign-ins with who and when; entries are never changed', async () => {
    // Sam on the desktop: sign out and in, disconnect.
    await api.signOut();
    await api.signIn();
    await api.disconnectProject('p-qcfixer');
    // Nadia in QAI Cloud: people, roles, settings.
    await api.switchUser('u-nadia');
    const before = await api.listAuditEvents();
    const mei = 'u-mei';
    await api.setProjectMemberRole('cp-qcfixer', mei, 'tester');
    await api.removeProjectMember('cp-qcfixer', mei);
    await api.addProjectMember('cp-qcfixer', mei, 'viewer');
    const user = await api.addWorkspaceUser({ name: 'Lina Ong', email: 'lina.ong@example.com' });
    await api.setWorkspaceRole(user.id, 'viewer');
    await api.removeWorkspaceUser(user.id);
    const other = (await api.getProjectCreation()).setting === 'everyone' ? 'admins' : 'everyone';
    await api.setProjectCreation(other);
    const after = await api.listAuditEvents();
    expect(after.slice(0, before.length)).toEqual(before); // earlier entries untouched
    expect(after.slice(before.length).map((e) => e.action)).toEqual([
      'member_role_changed',
      'member_removed',
      'member_added',
      'user_added',
      'workspace_role_changed',
      'user_removed',
      'project_creation_changed',
    ]);
    expect(after.find((e) => e.action === 'member_role_changed')).toMatchObject({ byId: 'u-nadia', by: 'Nadia Lee', targetId: mei, fromRole: 'viewer', role: 'tester', projectName: 'qcfixer.com' });
    expect(before.filter((e) => e.byId === 'u-sam').map((e) => e.action)).toEqual(expect.arrayContaining(['signed_out', 'signed_in', 'project_disconnected']));
    // A change that changes nothing is not an entry.
    await api.setProjectCreation(other);
    expect((await actions()).length).toBe(after.length);
  });
});
