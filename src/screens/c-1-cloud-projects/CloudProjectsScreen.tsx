import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Cloud, Plus } from 'lucide-react';
import { CLOUD_PROJECT_NAME_MAX, createCloudProject, getProjectCreation, listCloudProjects, type CloudProjectSummary } from '@/data/api';
import { Chip } from '@/components/ui/chip';
import { formatPassRate } from '@/lib/format';
import { passRate } from '@/lib/status';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { errorText } from '@/components/StatusLine';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { formatStarted, plural } from '@/lib/format';


/**
 * C.1 QAI Cloud › Projects (16-cloud.md): the cloud projects you are a member of (Workspace admins and Workspace viewers see all, D97). A Workspace
 * admin creates new ones; they start empty until someone connects a local project in QAI Desktop.
 */
export function CloudProjectsScreen() {
  const data = useAsync(async () => {
    const [projects, creation] = await Promise.all([listCloudProjects(), getProjectCreation()]);
    return { projects, creation };
  }, []);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  if (data.status === 'loading') return <LoadingState label="Loading cloud projects…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load cloud projects" message={data.error.message} onRetry={data.retry} />;
  const { projects } = data.data;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h1">Projects</h1>
          <p className="text-text-muted">What your team syncs from QAI Desktop: suites, environments and knowledge. Read-only here.</p>
        </div>
        {data.data.creation.youCan && (
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            New cloud project
          </Button>
        )}
      </div>

      {projects.length === 0 ? (
        <EmptyState icon={Cloud} title="No cloud projects yet">
          {data.data.creation.youCan ? 'Create one, add your team, then connect a local project to it in QAI Desktop.' : 'Ask a Workspace admin to add you to a cloud project.'}
        </EmptyState>
      ) : (
        // D92: a browse grid of project cards (Tableau Cloud, Axure Cloud, Power BI workspaces), not the desktop's table.
        <ul aria-label="Cloud projects" className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(20rem,1fr))]">
          {projects.map((p) => (
            <li key={p.project.id}>
              <ProjectCard p={p} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-label font-normal text-text-muted">{plural(projects.length, 'project')}</p>

      {creating && (
        <NewCloudProjectDialog
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            navigate(to.cloudMembers(id));
          }}
        />
      )}
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

const barTone = { passed: 'bg-chart-passed', failed: 'bg-chart-failed', couldnt_complete: 'bg-chart-cc', not_run: 'bg-border' } as const;

/**
 * A project card (C.1): the name and your role; how big it is; its health as a pass rate with a status bar of every test's
 * latest status (Not run in grey, so a half-tested project looks half-filled); who is in it; when it last synced.
 * The whole card opens the project's Dashboard.
 */
function ProjectCard({ p }: { p: CloudProjectSummary }) {
  const c = p.counts;
  const rate = passRate(c);
  const empty = p.tests === 0;
  const parts = (['passed', 'failed', 'couldnt_complete', 'not_run'] as const).filter((k) => c[k] > 0);
  const summary = parts.map((k) => `${c[k]} ${{ passed: 'passed', failed: 'failed', couldnt_complete: "couldn't complete", not_run: 'not run' }[k]}`).join(' · ');
  return (
    <Link
      to={to.cloudProject(p.project.id)}
      className="group flex h-full flex-col rounded-card border border-border bg-surface shadow-lift transition duration-150 hover:-translate-y-0.5 hover:border-accent hover:shadow-[0_6px_20px_rgba(0,0,0,0.08)]"
    >
      <div className="flex items-start gap-3 px-5 pt-5">
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-card bg-accent-soft text-h3 text-accent-soft-text">
          {p.project.name.trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-h3 group-hover:text-accent">{p.project.name}</span>
          <span className="block text-label font-normal text-text-muted">
            {plural(p.suites, 'suite')} · {plural(p.tests, 'test case')}
          </span>
        </span>
        {p.role && <Chip>{p.access}</Chip>}
      </div>

      <div className="flex-1 px-5 py-4">
        {empty ? (
          <p className="rounded-control border border-dashed border-border px-3 py-3 text-label font-normal text-text-muted">Nothing synced yet. An Admin or Editor connects a local project in QAI Desktop.</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-label text-text-muted">Pass rate</span>
              <span className="text-h2 tabular-nums">{formatPassRate(rate)}</span>
            </div>
            <span role="img" aria-label={summary} title={summary} className="mt-2 flex h-2 gap-[2px] overflow-hidden rounded-pill">
              {parts.map((k) => (
                <span key={k} className={barTone[k]} style={{ flexGrow: c[k] }} />
              ))}
            </span>
            <p className={cn('mt-2 text-label font-normal text-text-muted')}>{summary}</p>
          </>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-border px-5 py-3">
        <span className="flex -space-x-1.5" title={p.memberNames.join(', ')}>
          {p.memberNames.slice(0, 4).map((n) => (
            <span key={n} aria-hidden="true" className="inline-flex size-7 items-center justify-center rounded-pill border-2 border-surface bg-accent-soft text-[10px] font-semibold text-accent-soft-text">
              {initials(n)}
            </span>
          ))}
          {p.memberNames.length > 4 && (
            <span aria-hidden="true" className="inline-flex size-7 items-center justify-center rounded-pill border-2 border-surface bg-accent-soft text-[10px] font-semibold text-accent-soft-text">
              +{p.memberNames.length - 4}
            </span>
          )}
          <span className="sr-only">{plural(p.members, 'member')}</span>
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-label font-normal text-text-muted">
          {p.lastSync ? `Synced ${formatStarted(p.lastSync.at)} · ${p.lastSync.by}` : 'Not synced yet'}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
      </div>
    </Link>
  );
}

function NewCloudProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const tooLong = name.trim().length > CLOUD_PROJECT_NAME_MAX; // D131
  async function create() {
    setSaving(true);
    try {
      onCreated((await createCloudProject(name)).id);
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }
  return (
    <Dialog
      title="New cloud project"
      size="sm"
      onClose={onClose}
      onSubmit={() => void create()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || tooLong || saving}>
            Create project
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Name" required error={tooLong ? 'Use 100 characters or fewer.' : (error ?? undefined)}>
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Client HRMS" data-autofocus />}
        </Field>
        <p className="text-label font-normal text-text-muted">It starts empty. You become its Admin; add your team next. An Admin or Editor then connects a local project to it in QAI Desktop.</p>
      </div>
    </Dialog>
  );
}
