import type { ProjectRole, WorkspaceRole } from '@/data/types';

/*
 * Who may do what in QAI Cloud and project sync (D97, docs/16-cloud.md § Roles). Two levels: a workspace role for the
 * company (Workspace admin, Workspace viewer, Member) and a role per project (Admin, QA, Viewer). Passwords and other
 * environment data follow the same project access as everything else.
 */

export const workspaceRoleLabels: Record<WorkspaceRole, string> = { admin: 'Workspace admin', viewer: 'Workspace viewer', member: 'Member' };
export const projectRoleLabels: Record<ProjectRole, string> = { admin: 'Admin', qa: 'QA', viewer: 'Viewer' };

/** BR-SYNC-15: Workspace admins and Workspace viewers see every cloud project, including new ones; a Member sees their own. */
export const seesEveryProject = (workspaceRole: WorkspaceRole): boolean => workspaceRole === 'admin' || workspaceRole === 'viewer';

/** BR-SYNC-15: may open this cloud project in QAI Cloud. */
export const canSeeProject = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null | undefined): boolean =>
  seesEveryProject(workspaceRole) || Boolean(projectRole);

/** BR-SYNC-15: manages users and workspace roles, creates cloud projects. */
export const managesWorkspace = (workspaceRole: WorkspaceRole): boolean => workspaceRole === 'admin';

/** BR-SYNC-15: adds members, changes their roles and removes them (project Admin or Workspace admin). */
export const canManageMembers = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null | undefined): boolean =>
  workspaceRole === 'admin' || projectRole === 'admin';

/** BR-SYNC-15: syncs in QAI Desktop (project Admin or QA). A workspace role alone never syncs. */
export const canSyncAs = (projectRole: ProjectRole | null | undefined): boolean => projectRole === 'admin' || projectRole === 'qa';

/** BR-SYNC-15: the chip beside a project's name: your role in it, or the workspace role that lets you see it. */
export const accessLabel = (workspaceRole: WorkspaceRole, projectRole: ProjectRole | null | undefined): string =>
  projectRole ? projectRoleLabels[projectRole] : workspaceRoleLabels[workspaceRole];
