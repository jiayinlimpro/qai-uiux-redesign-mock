import type { AuditAction, AuditEvent, ID, ProjectRole, WorkspaceRole } from '@/data/types';
import { projectRoleLabels, workspaceRoleLabels } from './accessRules';

/** BR-AUDIT-02 (D128): the audit log's filter groups, in the order the filter lists them. */
export type AuditCategory = 'people' | 'projects' | 'settings' | 'sync' | 'sign_in';
export const auditCategories: { value: AuditCategory; label: string; actions: AuditAction[] }[] = [
  { value: 'people', label: 'People and roles', actions: ['user_added', 'user_removed', 'workspace_role_changed', 'user_renamed', 'member_added', 'member_removed', 'member_role_changed'] },
  { value: 'projects', label: 'Projects', actions: ['project_created', 'project_connected', 'project_disconnected'] },
  { value: 'settings', label: 'Workspace settings', actions: ['project_creation_changed'] },
  { value: 'sync', label: 'Syncs', actions: ['synced'] },
  { value: 'sign_in', label: 'Sign-ins', actions: ['signed_in', 'signed_out'] },
];

const role = (r?: string) => (r ? (projectRoleLabels[r as ProjectRole] ?? r) : '');
const workspaceRole = (r?: string) => (r ? (workspaceRoleLabels[r as WorkspaceRole] ?? r) : '');

/** BR-AUDIT-01 (D128): what happened, in one sentence (who is shown next to it). */
export function auditSentence(e: AuditEvent, nameOf: (name: string | undefined, id?: ID) => string = (n) => n ?? ''): string {
  const who = nameOf(e.targetName, e.targetId);
  const project = e.projectName ?? 'a project';
  switch (e.action) {
    case 'user_added':
      return `Added ${who} to the workspace`;
    case 'user_removed':
      return `Removed ${who} from the workspace`;
    case 'user_renamed':
      return `Renamed ${e.targetName ?? ''} to ${e.toName ?? ''}`; // D131: the names then, not looked up
    case 'workspace_role_changed':
      return `Changed ${who}'s workspace role: ${workspaceRole(e.fromRole)} → ${workspaceRole(e.role)}`;
    case 'project_created':
      return `Created the cloud project ${project}`;
    case 'member_added':
      return `Added ${who} to ${project} as ${role(e.role)}`;
    case 'member_removed':
      return `Removed ${who} from ${project}`;
    case 'member_role_changed':
      return `Changed ${who}'s role in ${project}: ${role(e.fromRole)} → ${role(e.role)}`;
    case 'project_creation_changed':
      return `Set who can create cloud projects: ${e.setting === 'everyone' ? 'Members and Workspace admins' : 'Workspace admins only'}`;
    case 'project_connected':
      return e.got ? `Got ${project} from QAI Cloud on QAI Desktop` : `Connected a QAI Desktop project to ${project}`;
    case 'project_disconnected':
      return `Disconnected ${project} on QAI Desktop`;
    case 'synced':
      return `Synced ${project}${e.syncNumber ? ` (Sync #${e.syncNumber})` : ''}`;
    case 'signed_in':
      return 'Signed in on QAI Desktop';
    case 'signed_out':
      return 'Signed out on QAI Desktop';
  }
}

export interface AuditFilter {
  personId?: ID;
  cloudProjectId?: ID;
  category?: AuditCategory;
}

/** BR-AUDIT-02: newest first; a person filter matches who did it or whom it was about. */
export function filterAudit(events: AuditEvent[], f: AuditFilter = {}): AuditEvent[] {
  const actions = f.category ? new Set(auditCategories.find((c) => c.value === f.category)!.actions) : null;
  return events
    .filter((e) => (!f.personId || e.byId === f.personId || e.targetId === f.personId) && (!f.cloudProjectId || e.cloudProjectId === f.cloudProjectId) && (!actions || actions.has(e.action)))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
}

/** BR-AUDIT-03: the shown entries as CSV (When, Who, What, Project), for the company's own records. */
export function auditCsv(events: AuditEvent[], nameOf: (name: string | undefined, id?: ID) => string = (n) => n ?? ''): string {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = events.map((e) => [e.at, nameOf(e.by, e.byId), auditSentence(e, nameOf), e.projectName ?? ''].map(cell).join(','));
  return ['When,Who,What,Project', ...rows].join('\n') + '\n';
}
