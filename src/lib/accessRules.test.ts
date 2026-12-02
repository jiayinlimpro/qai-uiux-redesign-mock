import { describe, expect, it } from 'vitest';
import { accessLabel, canChangeLibrary, canManageMembers, canSeeProject, canSyncAs, managesWorkspace, seesEveryProject } from './accessRules';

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

  it('members are managed by a project Admin or a Workspace admin, never by a Workspace viewer, Editor or Tester', () => {
    expect(canManageMembers('member', 'admin')).toBe(true);
    expect(canManageMembers('admin', null)).toBe(true);
    expect(canManageMembers('viewer', null)).toBe(false);
    expect(canManageMembers('viewer', 'editor')).toBe(false);
    expect(canManageMembers('member', 'editor')).toBe(false);
    expect(canManageMembers('member', 'tester')).toBe(false);
  });

  it('project Admins, Editors and Testers sync; a workspace role alone never does (D106)', () => {
    expect(canSyncAs('admin')).toBe(true);
    expect(canSyncAs('editor')).toBe(true);
    expect(canSyncAs('tester')).toBe(true);
    expect(canSyncAs('viewer')).toBe(false);
    expect(canSyncAs(null)).toBe(false);
  });

  it('only Admins and Editors change the library of a connected project; a project that is not connected is yours (D106)', () => {
    expect(canChangeLibrary('admin')).toBe(true);
    expect(canChangeLibrary('editor')).toBe(true);
    expect(canChangeLibrary('tester')).toBe(false);
    expect(canChangeLibrary('viewer')).toBe(false);
    expect(canChangeLibrary(undefined)).toBe(true);
  });

  it('the chip shows the project role first, else the workspace role', () => {
    expect(accessLabel('viewer', 'editor')).toBe('Editor');
    expect(accessLabel('viewer', null)).toBe('Workspace viewer');
    expect(accessLabel('admin', undefined)).toBe('Workspace admin');
  });
});
