import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Folder, History, Library } from 'lucide-react';
import type { ID, Status } from '@/data/types';
import { Chip } from '@/components/ui/chip';
import { SearchInput } from '@/components/ui/field';
import { SplitPane } from '@/components/ui/split-pane';
import { EmptyState } from '@/components/StateViews';
import { StatusIcon } from '@/components/StatusIcon';
import { to, type TestTab } from '@/app/routes';
import { formatStarted, plural } from '@/lib/format';
import { statusLabels } from '@/lib/labels';
import { countByStatus } from '@/lib/status';
import { resultKnownIssue } from '@/lib/resultRules';
import { cn } from '@/lib/utils';
import { useCloudProject } from './cloudContext';

const BAR: Status[] = ['passed', 'failed', 'couldnt_complete', 'not_run'];
const barTone: Record<Status, string> = { passed: 'bg-passed-dot', failed: 'bg-failed-dot', couldnt_complete: 'bg-cc-dot', not_run: 'bg-notrun' };

/**
 * C.2 QAI Cloud › Suites (16-cloud.md): the whole library at its latest revisions, read-only. Same tree as QAI Desktop
 * (pass/fail bars, status icons) plus the sync that last changed each suite; no checkboxes, no run, no add / edit / delete / clone
 * (hidden, not disabled). Statuses are the newest result across the team (BR-SYNC-10).
 */
export function CloudSuitesScreen() {
  const { view } = useCloudProject();
  const { testId: selectedId } = useParams();
  const tab = (useSearchParams()[0].get('tab') as TestTab | null) ?? undefined;
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Set<ID>>(new Set());
  const statusOf = (id: ID): Status => view.latest[id]?.status ?? 'not_run';
  const q = search.trim().toLowerCase();
  const groups = useMemo(
    () =>
      view.suites.map((s) => ({
        suite: s,
        all: view.tests.filter((t) => t.suiteId === s.suiteId).sort((a, b) => a.testId.localeCompare(b.testId, undefined, { numeric: true })),
      })),
    [view],
  );
  const shown = (g: (typeof groups)[number]) => (q ? g.all.filter((t) => t.testId.toLowerCase().includes(q) || t.title.toLowerCase().includes(q)) : g.all);

  // Open the selected test's suite.
  useEffect(() => {
    const t = view.tests.find((x) => x.id === selectedId);
    if (t) setOpen((prev) => new Set([...prev, t.suiteId]));
  }, [selectedId, view.tests]);

  if (view.suites.length === 0) {
    return (
      <div className="p-10">
        <EmptyState icon={Library} title="No suites yet">
          This cloud project is empty. An Admin or Editor connects a local project to it in QAI Desktop (Projects › ⋯ › Connect to cloud); the first sync sends everything.
        </EmptyState>
      </div>
    );
  }

  const list = (
    <div className="flex h-full flex-col bg-surface">
      <div className="border-b border-border p-4">
        <div className="flex items-center gap-2">
          <h2 className="text-h2">Suites</h2>
          <Chip>Read-only</Chip>
        </div>
        <p className="mt-1 text-label font-normal text-text-muted">Write, edit and run tests in QAI Desktop.</p>
        <SearchInput className="mt-3" placeholder="Search by ID or title" value={search} onChange={(e) => setSearch(e.target.value)} />
        <p className="mt-2 text-label font-normal text-text-muted" aria-live="polite">
          {plural(view.tests.length, 'test')} in {plural(view.suites.length, 'suite')}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {/* D131: a search that finds nothing says so. */}
        {q && groups.every((g) => shown(g).length === 0) && <p className="px-2 py-4 text-text-muted">No tests match "{search.trim()}".</p>}
        <ul aria-label="Suites and tests">
          {groups.map((g) => {
            const tests = shown(g);
            if (q && tests.length === 0) return null;
            const isOpen = Boolean(q) || open.has(g.suite.suiteId);
            const counts = countByStatus(g.all.map((t) => ({ status: statusOf(t.id) })));
            const total = BAR.reduce((n, st) => n + counts[st], 0);
            const barLabel = BAR.filter((st) => counts[st] > 0).map((st) => `${counts[st]} ${statusLabels[st].toLowerCase()}`).join(', ');
            const listId = `cloud-suite-${g.suite.suiteId}`;
            return (
              <li key={g.suite.suiteId}>
                <div className="flex h-9 items-center gap-2 rounded-control px-2 hover:bg-hover">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={listId}
                    onClick={() =>
                      setOpen((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(g.suite.suiteId)) next.add(g.suite.suiteId);
                        return next;
                      })
                    }
                    className="flex min-w-0 flex-1 items-center gap-1 rounded-control text-left"
                  >
                    {isOpen ? <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-muted" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />}
                    <Folder aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                    <span className="truncate font-semibold">{g.suite.name}</span>
                  </button>
                  {total > 0 && (
                    <span role="img" aria-label={barLabel} title={barLabel} className="flex h-1 w-12 shrink-0 gap-px overflow-hidden rounded-pill">
                      {BAR.filter((st) => counts[st] > 0).map((st) => (
                        <span key={st} className={barTone[st]} style={{ flexGrow: counts[st] }} />
                      ))}
                    </span>
                  )}
                  <span className="w-14 shrink-0 text-right text-label font-normal tabular-nums text-text-muted">{plural(g.all.length, 'test')}</span>
                  <Link
                    to={to.cloudHistory(view.project.id, g.suite.sync)}
                    aria-label={`Sync #${g.suite.sync}, which last changed ${g.suite.name}`}
                    title="Open in Sync history"
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-control text-text-muted hover:bg-hover hover:text-text"
                  >
                    <History aria-hidden="true" className="size-4" />
                  </Link>
                </div>
                <p className="-mt-1 pb-1.5 pl-[2.75rem] text-label font-normal text-text-muted">
                  Changed in Sync #{g.suite.sync} · {g.suite.by} · {formatStarted(g.suite.at)}
                </p>
                {isOpen && (
                  <ul id={listId} aria-label={g.suite.name} className="ml-6">
                    {tests.map((t) => {
                      const current = t.id === selectedId;
                      return (
                        <li key={t.id} className={cn('flex h-8 items-center gap-2 rounded-control px-2 text-dense', current ? 'bg-accent-soft' : 'hover:bg-hover')}>
                          <Link to={to.cloudTest(view.project.id, t.id, tab)} aria-current={current ? 'page' : undefined} className={cn('flex min-w-0 flex-1 items-baseline gap-2 rounded-control', current && 'font-semibold text-accent-soft-text')}>
                            <span className={cn('shrink-0 font-mono text-label font-normal', current ? 'text-accent-soft-text' : 'text-text-muted')}>{t.testId}</span>
                            <span className="truncate">{t.title}</span>
                          </Link>
                          {resultKnownIssue(view.latest[t.id]) && <Chip tone="cc">Known issue</Chip>}
                          <StatusIcon status={statusOf(t.id)} className="[&_svg]:size-3.5" />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );

  return <SplitPane label="Resize test list" left={list} right={<div className="relative h-full overflow-auto">{<Outlet />}</div>} />;
}

export function CloudNoTestSelected() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-text-muted">
      <p>Select a test to see its details.</p>
    </div>
  );
}
