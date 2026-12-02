import { useEffect } from 'react';
import { Link, Outlet, matchPath, useLocation } from 'react-router-dom';
import { getCurrentUser } from '@/data/api';
import { QaiMark } from '@/components/QaiMark';
import { useAsync } from '@/app/hooks/useAsync';
import { paths, to } from '@/app/routes';
import { cn } from '@/lib/utils';
import { PrototypeMenu } from './PrototypeMenu';
import { SkipLink } from './SkipLink';
import { managesWorkspace, workspaceRoleLabels } from '@/lib/accessRules';

/** "Sam Tan" → "ST". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/**
 * QAI Cloud shell (D91, D92: looks like a website, never like the desktop app). Like Office for the web, Power BI service,
 * Tableau Cloud and Axure Cloud next to their desktop apps:
 * - a full-width deep violet top bar (the desktop has a neutral masthead and a left sidebar);
 * - the brand as an app tile with "QAI Cloud", the sections as top tabs (Projects · Users · Audit log), the signed-in person as an avatar;
 * - no sidebar: pages are centred web pages; inside a project, a project header with tabs and Open in QAI Desktop.
 */
export function CloudShell() {
  const { pathname } = useLocation();
  const user = useAsync(getCurrentUser, []);
  const me = user.status === 'ready' ? user.data : null;
  const onUsers = Boolean(matchPath(paths.cloudUsers, pathname));
  const onAudit = Boolean(matchPath(paths.cloudAudit, pathname));
  const onProjects = !onUsers && !onAudit; // Projects, and everything inside a project

  // The browser tab says where you are, as websites do.
  useEffect(() => {
    const before = document.title;
    document.title = 'QAI Cloud';
    return () => {
      document.title = before;
    };
  }, []);

  const tab = (active: boolean) =>
    cn(
      'relative inline-flex h-full items-center px-3 text-cloud-bar-text hover:bg-cloud-bar-hover',
      active ? 'font-semibold after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-cloud-bar-text' : 'font-normal',
    );

  return (
    <div className="flex h-full flex-col">
      <SkipLink />
      <header className="flex h-14 shrink-0 items-center gap-2 bg-cloud-bar px-4 text-cloud-bar-text">
        <Link to={to.cloud()} className="mr-3 flex items-center gap-2.5 rounded-control px-1 py-1 hover:bg-cloud-bar-hover" aria-label="QAI Cloud, all projects">
          <span className="inline-flex size-8 items-center justify-center rounded-control bg-surface">
            <QaiMark />
          </span>
          <span className="hidden whitespace-nowrap text-h3 text-cloud-bar-text sm:inline">
            QAI <span className="font-normal">Cloud</span>
          </span>
        </Link>
        <nav aria-label="QAI Cloud" className="flex h-full min-w-0 items-stretch overflow-x-auto [scrollbar-width:none]">
          <Link to={to.cloud()} aria-current={onProjects ? 'page' : undefined} className={tab(onProjects)}>
            Projects
          </Link>
          {me && managesWorkspace(me.workspaceRole) && (
            <Link to={to.cloudUsers()} aria-current={onUsers ? 'page' : undefined} className={tab(onUsers)}>
              Users
            </Link>
          )}
          {me && managesWorkspace(me.workspaceRole) && (
            // D128: who did what in the workspace (Workspace admins).
            <Link to={to.cloudAudit()} aria-current={onAudit ? 'page' : undefined} className={tab(onAudit)}>
              Audit log
            </Link>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <PrototypeMenu tone="bar" />
          {me && (
            <span className="flex items-center gap-2" title={`Signed in as ${me.name} (${me.email})`}>
              <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-pill bg-surface text-label text-accent-soft-text">
                {initials(me.name)}
              </span>
              <span className="hidden flex-col leading-tight md:flex">
                <span className="text-label text-cloud-bar-text">{me.name}</span>
                <span className="text-[11px] font-normal text-cloud-bar-text">{me.workspaceRole !== 'member' ? workspaceRoleLabels[me.workspaceRole] : me.email}</span>
              </span>
              <span className="sr-only">Signed in as {me.name}</span>
            </span>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col overflow-auto bg-bg focus:outline-none">
        <Outlet />
      </main>
    </div>
  );
}
