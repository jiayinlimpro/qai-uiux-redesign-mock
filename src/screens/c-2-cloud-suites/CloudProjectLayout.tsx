import { useMemo } from 'react';
import { Link, Outlet, matchPath, useLocation, useParams } from 'react-router-dom';
import { ChevronRight, MonitorDown, MonitorUp } from 'lucide-react';
import { findLocalProject, getCloudProjectView } from '@/data/api';
import { buttonClasses } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { useAsync } from '@/app/hooks/useAsync';
import { paths, to } from '@/app/routes';
import { canSyncAs } from '@/lib/accessRules';
import { cn } from '@/lib/utils';
import { CloudProjectContext } from './cloudContext';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/**
 * A cloud project (C.2 / C.3): loads it once and shows the website-style project header (D92) instead of a sidebar:
 * a "Projects ›" trail, the project name with your role, who is in it (avatars), **Open in QAI Desktop**, and the tabs
 * Dashboard · Suites · Runs · Environments · Knowledge · History · Members (D93, D95, D98). Like a repository page on GitHub or a workspace in Power BI service.
 */
export function CloudProjectLayout() {
  const { cloudProjectId = '' } = useParams();
  const { pathname } = useLocation();
  const data = useAsync(async () => {
    const [view, local] = await Promise.all([getCloudProjectView(cloudProjectId), findLocalProject(cloudProjectId)]);
    return { view, local };
  }, [cloudProjectId], { keepPrevious: true });
  const value = useMemo(() => (data.status === 'ready' ? { view: data.data.view, reload: data.retry } : null), [data]);
  if (data.status === 'loading') return <LoadingState label="Loading the cloud project…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't open this cloud project" message={data.error.message} onRetry={data.retry} />;
  const { view, local } = data.data;
  const onMembers = Boolean(matchPath(paths.cloudMembers, pathname));
  const onDashboard = Boolean(matchPath(paths.cloudProject, pathname));
  const onEnvironments = Boolean(matchPath(paths.cloudEnvironments, pathname));
  const onKnowledge = Boolean(matchPath(paths.cloudKnowledge, pathname));
  const onHistory = Boolean(matchPath(paths.cloudHistory, pathname));
  const onRuns = Boolean(matchPath(paths.cloudRuns, pathname) || matchPath(paths.cloudRun, pathname));
  const onSuites = !onMembers && !onDashboard && !onEnvironments && !onKnowledge && !onHistory && !onRuns; // Suites and a test
  const canSyncHere = canSyncAs(view.role);
  const tab = (active: boolean) =>
    cn(
      'relative inline-flex h-11 items-center px-1 text-dense',
      active ? 'font-semibold text-text after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t after:bg-accent-fill' : 'text-text-muted hover:text-text',
    );

  return (
    <CloudProjectContext.Provider value={value}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-border bg-surface px-6 pt-4">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-label font-normal text-text-muted">
            <Link to={to.cloud()} className="rounded-control hover:text-text hover:underline">
              Projects
            </Link>
            <ChevronRight aria-hidden="true" className="size-3.5" />
            <span aria-current="page">{view.project.name}</span>
          </nav>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-h1">{view.project.name}</h1>
            <Chip>{view.access}</Chip>
            <div className="ml-auto flex items-center gap-3">
              <span className="flex -space-x-1.5" title={view.members.map((m) => m.user.name).join(', ')}>
                {view.members.slice(0, 5).map((m) => (
                  <span key={m.user.id} aria-hidden="true" className="inline-flex size-7 items-center justify-center rounded-pill border-2 border-surface bg-accent-soft text-[11px] font-semibold text-accent-soft-text">
                    {initials(m.user.name)}
                  </span>
                ))}
                <span className="sr-only">{view.members.length} members</span>
              </span>
              {/* Edit and run happen on the desktop: the website hands over to it (Power BI, Tableau, Axure). */}
              {canSyncHere &&
                (local ? (
                  <Link to={to.suites(local.projectId)} className={buttonClasses({ variant: 'primary', size: 'sm' })} title="Open this project's Suites in QAI Desktop">
                    <MonitorUp aria-hidden="true" />
                    Open in QAI Desktop
                  </Link>
                ) : (
                  <Link to={to.projects()} className={buttonClasses({ size: 'sm' })} title="Not on your computer yet: Projects › Get project from cloud">
                    <MonitorDown aria-hidden="true" />
                    Get it in QAI Desktop
                  </Link>
                ))}
            </div>
          </div>
          <nav aria-label={`${view.project.name} sections`} className="mt-2 flex gap-5 overflow-x-auto [scrollbar-width:none]">
            <Link to={to.cloudProject(view.project.id)} aria-current={onDashboard ? 'page' : undefined} className={tab(onDashboard)}>
              Dashboard
            </Link>
            <Link to={to.cloudSuites(view.project.id)} aria-current={onSuites ? 'page' : undefined} className={tab(onSuites)}>
              Suites
            </Link>
            <Link to={to.cloudRuns(view.project.id)} aria-current={onRuns ? 'page' : undefined} className={tab(onRuns)}>
              Runs
            </Link>
            <Link to={to.cloudEnvironments(view.project.id)} aria-current={onEnvironments ? 'page' : undefined} className={tab(onEnvironments)}>
              Environments
            </Link>
            <Link to={to.cloudKnowledge(view.project.id)} aria-current={onKnowledge ? 'page' : undefined} className={tab(onKnowledge)}>
              Knowledge
            </Link>
            <Link to={to.cloudHistory(view.project.id)} aria-current={onHistory ? 'page' : undefined} className={tab(onHistory)}>
              History
            </Link>
            <Link to={to.cloudMembers(view.project.id)} aria-current={onMembers ? 'page' : undefined} className={tab(onMembers)}>
              Members <span className="ml-1 font-normal text-text-muted">{view.members.length}</span>
            </Link>
          </nav>
        </div>
        <div className="relative min-h-0 flex-1 overflow-auto">
          <Outlet />
        </div>
      </div>
    </CloudProjectContext.Provider>
  );
}
