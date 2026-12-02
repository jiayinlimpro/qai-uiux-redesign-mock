import { describe, expect, it } from 'vitest';
import type { AuditEvent } from '@/data/types';
import { auditCsv, auditSentence, filterAudit } from './auditRules';

const e = (x: Partial<AuditEvent> & Pick<AuditEvent, 'action'>): AuditEvent => ({ id: x.id ?? 'a', at: x.at ?? '2026-12-01T09:00:00Z', byId: x.byId ?? 'u-nadia', by: x.by ?? 'Nadia Lee', ...x });

describe('BR-AUDIT-01 auditSentence', () => {
  it('says what happened in one sentence', () => {
    expect(auditSentence(e({ action: 'member_added', targetId: 'u-ali', targetName: 'Ali Rahman', projectName: 'qcfixer.com', role: 'editor' }))).toBe('Added Ali Rahman to qcfixer.com as Editor');
    expect(auditSentence(e({ action: 'member_role_changed', targetName: 'Ali Rahman', projectName: 'qcfixer.com', fromRole: 'editor', role: 'tester' }))).toBe("Changed Ali Rahman's role in qcfixer.com: Editor → Tester");
    expect(auditSentence(e({ action: 'synced', projectName: 'qcfixer.com', syncNumber: 7 }))).toBe('Synced qcfixer.com (Sync #7)');
    expect(auditSentence(e({ action: 'project_creation_changed', setting: 'everyone' }))).toBe('Set who can create cloud projects: Members and Workspace admins');
  });
  it('shows the current name of the person it was about', () => {
    expect(auditSentence(e({ action: 'user_added', targetId: 'u-ali', targetName: 'Ali' }), (n, id) => (id === 'u-ali' ? 'Ali Rahman' : (n ?? '')))).toBe('Added Ali Rahman to the workspace');
  });
});

describe('BR-AUDIT-02 filterAudit', () => {
  const list = [
    e({ id: '1', at: '2026-12-01T09:00:00Z', action: 'project_created', cloudProjectId: 'cp-qc', projectName: 'qcfixer.com' }),
    e({ id: '2', at: '2026-12-02T09:00:00Z', action: 'member_added', cloudProjectId: 'cp-qc', targetId: 'u-ali', targetName: 'Ali Rahman', role: 'editor' }),
    e({ id: '3', at: '2026-12-03T09:00:00Z', action: 'signed_in', byId: 'u-sam', by: 'Sam Tan' }),
  ];
  it('newest first; by person (who did it or whom it was about), project and group', () => {
    expect(filterAudit(list).map((x) => x.id)).toEqual(['3', '2', '1']);
    expect(filterAudit(list, { personId: 'u-ali' }).map((x) => x.id)).toEqual(['2']);
    expect(filterAudit(list, { cloudProjectId: 'cp-qc' }).map((x) => x.id)).toEqual(['2', '1']);
    expect(filterAudit(list, { category: 'sign_in' }).map((x) => x.id)).toEqual(['3']);
  });
});

describe('BR-AUDIT-03 auditCsv', () => {
  it('writes When, Who, What, Project and quotes cells that need it', () => {
    const csv = auditCsv([e({ action: 'member_role_changed', targetName: 'Ali Rahman', projectName: 'Shop, EU', fromRole: 'editor', role: 'viewer' })]);
    expect(csv).toBe('When,Who,What,Project\n2026-12-01T09:00:00Z,Nadia Lee,"Changed Ali Rahman\'s role in Shop, EU: Editor → Viewer","Shop, EU"\n');
  });
});
