import type { ProjectRole, WorkspaceRole } from '@/data/types';

/*
 * Who may do what in QAI Cloud and project sync (D97, docs/16-cloud.md § Roles). Two levels: a workspace role for the
 * company (Workspace admin, Workspace viewer, Member) and a role per project (Admin, Editor, Tester, Viewer; D106). Passwords and other
 * environment data follow the same project access as everything else.
 */

export const workspaceRoleLabels: Record<WorkspaceRole, string> = { admin: 'Workspace admin', viewer: 'Workspace viewer', member: 'Member' };
export const projectRoleLabels: Record<ProjectRole, string> = { admin: 'Admin', editor: 'Editor', tester: 'Tester', viewer: 'Viewer' };
/** D106: what each project role does, in one line (Members legend and role picker). */
export const projectRoleHelp: Record<ProjectRole, string> = {
  admin: 'Manages members and roles; changes the library and syncs in QAI Desktop',
  editor: 'Changes suites, tests, environments and knowledge; syncs in QAI Desktop',
  tester: 'Runs tests, reviews results, overrides and marks known issues; syncs results, but cannot change the library',
  viewer: 'Views the project in QAI Cloud only',
};
export const PROJECT_ROLES: readonly ProjectRole[] = ['admin', 'editor', 'tester', 'viewer'];

/** BR-SYNC-15: Workspace admins and Workspace viewers see every cloud project, including new ones; a Member sees their own. */
export const seesEveryProject = (workspaceRole: WorkspaceRole): boolean => workspaceRole === 'admin' || workspaceRole === 'viewer';

/** BR-SYNC-15: may open this cloud project in QAI Cloud. */
export const canSeeProject = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null | undefined): boolean =>
  seesEveryProject(workspaceRole) || Boolean(projectRole);

/** BR-SYNC-15: manages users and workspace roles, creates cloud projects. */
export const managesWorkspace = (workspaceRole: WorkspaceRole): boolean => workspaceRole === 'admin';

/** BR-SYNC-15 (D110): creates cloud projects: Workspace admins, and Members when the workspace allows it (a Workspace viewer only views). */
export const canCreateProjects = (workspaceRole: WorkspaceRole, projectCreation: 'admins' | 'everyone' = 'everyone'): boolean =>
  workspaceRole === 'admin' || (projectCreation === 'everyone' && workspaceRole === 'member');

/** BR-SYNC-15: adds members, changes their roles and removes them (project Admin or Workspace admin). */
export const canManageMembers = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null | undefined): boolean =>
  workspaceRole === 'admin' || projectRole === 'admin';

/** BR-SYNC-15: syncs in QAI Desktop (project Admin, Editor or Tester). A workspace role alone never syncs. */
export const canSyncAs = (projectRole: ProjectRole | null | undefined): boolean => projectRole === 'admin' || projectRole === 'editor' || projectRole === 'tester';

/**
 * BR-SYNC-15 (D106): may change the library (suites, tests, environments, knowledge, shared settings) of a project.
 * A project that is not connected (no role) is yours alone. A Tester may still mark known issues and enter passwords.
 */
export const canChangeLibrary = (projectRole: ProjectRole | null | undefined): boolean => projectRole === undefined || projectRole === null || projectRole === 'admin' || projectRole === 'editor';

/** BR-SYNC-15: the chip beside a project's name: your role in it, or the workspace role that lets you see it. */
export const accessLabel = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null | undefined): string =>
  projectRole ? projectRoleLabels[projectRole] : workspaceRoleLabels[workspaceRole];
