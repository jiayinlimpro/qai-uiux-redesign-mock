import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FolderKanban, ListFilter, ScrollText, UserRound, X } from 'lucide-react';
import { getCurrentUser, listAuditEvents, listCloudProjects, listWorkspaceUsers } from '@/data/api';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/field';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useAsync } from '@/app/hooks/useAsync';
import { useNameOf } from '@/app/people';
import { downloadBlob } from '@/app/download';
import { to } from '@/app/routes';
import { managesWorkspace } from '@/lib/accessRules';
import { auditCategories, auditCsv, auditSentence, filterAudit, type AuditCategory } from '@/lib/auditRules';
import { formatStarted, plural } from '@/lib/format';

/**
 * C.10 QAI Cloud › Audit log (D128, BR-AUDIT, 16-cloud.md): for Workspace admins, who did what in the workspace: people and
 * roles, projects, workspace settings, syncs and sign-ins. Read-only; entries are never changed. What changed inside tests,
 * environments and knowledge is in each project's Sync history.
 */
export function AuditLogScreen() {
  const data = useAsync(async () => {
    const me = await getCurrentUser();
    if (!managesWorkspace(me.workspaceRole)) return { me, events: [], users: [], projects: [] };
    const [events, users, projects] = await Promise.all([listAuditEvents(), listWorkspaceUsers(), listCloudProjects()]);
    return { me, events, users, projects };
  }, []);
  const nameOf = useNameOf();
  const [personId, setPersonId] = useState('');
  const [cloudProjectId, setCloudProjectId] = useState('');
  const [category, setCategory] = useState<AuditCategory | ''>('');
  const shown = useMemo(
    () =>
      data.status === 'ready'
        ? filterAudit(data.data.events, { ...(personId ? { personId } : {}), ...(cloudProjectId ? { cloudProjectId } : {}), ...(category ? { category } : {}) })
        : [],
    [data, personId, cloudProjectId, category],
  );

  if (data.status === 'loading') return <LoadingState label="Loading the audit log…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load the audit log" message={data.error.message} onRetry={data.retry} />;
  const { me, events, users, projects } = data.data;
  if (!managesWorkspace(me.workspaceRole)) {
    return (
      <div className="p-10">
        <EmptyState icon={ScrollText} title="Audit log" headingLevel={1}>
          Only Workspace admins see the audit log.
        </EmptyState>
      </div>
    );
  }
  const filtered = Boolean(personId || cloudProjectId || category);
  const clear = () => (setPersonId(''), setCloudProjectId(''), setCategory(''));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-8 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h1">Audit log</h1>
          <p className="text-text-muted">Who did what in this workspace. What changed in tests, environments and knowledge is in each project's Sync history.</p>
        </div>
        <Button
          icon={Download}
          disabled={shown.length === 0}
          onClick={() => downloadBlob(new Blob([auditCsv(shown, nameOf)], { type: 'text/csv' }), `qai-audit-log-${new Date().toISOString().slice(0, 10)}.csv`)}
        >
          Export CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Person" icon={UserRound} active={Boolean(personId)} value={personId} onChange={(e) => setPersonId(e.target.value)}>
          <option value="">Everyone</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Project" icon={FolderKanban} active={Boolean(cloudProjectId)} value={cloudProjectId} onChange={(e) => setCloudProjectId(e.target.value)}>
          <option value="">All projects</option>
          {projects.map(({ project: p }) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="What" icon={ListFilter} active={Boolean(category)} value={category} onChange={(e) => setCategory(e.target.value as AuditCategory | '')}>
          <option value="">Everything</option>
          {auditCategories.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </FilterSelect>
        {filtered && (
          <Button size="sm" variant="ghost" icon={X} onClick={clear}>
            Clear filters
          </Button>
        )}
        <p className="ml-auto text-label font-normal text-text-muted" aria-live="polite">
          {filtered ? `${shown.length} of ${plural(events.length, 'entry', 'entries')}` : plural(events.length, 'entry', 'entries')}
        </p>
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={ScrollText} title={filtered ? 'No entries match these filters' : 'Nothing recorded yet'}>
          {filtered ? (
            <Button size="sm" onClick={clear}>
              Clear filters
            </Button>
          ) : (
            'Changes to people, roles, projects and workspace settings, syncs and sign-ins appear here as they happen.'
          )}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface">
          <Table dense>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>What</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <Tr key={e.id}>
                  <Td className="whitespace-nowrap text-text-muted" title={new Date(e.at).toLocaleString()}>
                    {formatStarted(e.at)}
                  </Td>
                  <Td className="whitespace-nowrap">{nameOf(e.by, e.byId)}</Td>
                  <Td>
                    {e.action === 'synced' && e.cloudProjectId && e.syncNumber ? (
                      // The sync's changes are in Sync history (BR-AUDIT-01: content changes live there).
                      <Link to={to.cloudHistory(e.cloudProjectId, e.syncNumber)} className="rounded-control text-accent underline-offset-2 hover:underline">
                        {auditSentence(e, nameOf)}
                      </Link>
                    ) : (
                      auditSentence(e, nameOf)
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  );
}
