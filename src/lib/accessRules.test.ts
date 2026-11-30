import { describe, expect, it } from 'vitest';
import { accessLabel, canManageMembers, canSeeProject, canSyncAs, managesWorkspace, seesEveryProject } from './accessRules';

describe('access (BR-SYNC-15, D97)', () => {
  it('Workspace admins and Workspace viewers see every project; a Member only their own', () => {
    expect(seesEveryProject('admin')).toBe(true);
    expect(seesEveryProject('viewer')).toBe(true);
    expect(seesEveryProject('member')).toBe(false);
    expect(canSeeProject('member', null)).toBe(false);
    expect(canSeeProject('member', 'viewer')).toBe(true);
    expect(canSeeProject('viewer', null)).toBe(true);
  });

  it('only Workspace admins manage the workspace', () => {
    expect(managesWorkspace('admin')).toBe(true);
    expect(managesWorkspace('viewer')).toBe(false);
    expect(managesWorkspace('member')).toBe(false);
  });

  it('members are managed by a project Admin or a Workspace admin, never by a Workspace viewer or QA', () => {
    expect(canManageMembers('member', 'admin')).toBe(true);
    expect(canManageMembers('admin', null)).toBe(true);
    expect(canManageMembers('viewer', null)).toBe(false);
    expect(canManageMembers('viewer', 'qa')).toBe(false);
    expect(canManageMembers('member', 'qa')).toBe(false);
  });

  it('only project Admins and QAs sync; a workspace role alone never does', () => {
    expect(canSyncAs('admin')).toBe(true);
    expect(canSyncAs('qa')).toBe(true);
    expect(canSyncAs('viewer')).toBe(false);
    expect(canSyncAs(null)).toBe(false);
  });

  it('the chip shows the project role first, else the workspace role', () => {
    expect(accessLabel('viewer', 'qa')).toBe('QA');
    expect(accessLabel('viewer', null)).toBe('Workspace viewer');
    expect(accessLabel('admin', undefined)).toBe('Workspace admin');
  });
});
