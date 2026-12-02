import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Cloud, FlaskConical, Monitor } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { applyDemoScenario, expireSession, getPrototypeState, setDesktopOutdated, setOffline, switchUser, type ScenarioOpen } from '@/data/api';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { cn } from '@/lib/utils';

/** Where a demo scenario opens (16-cloud.md § Prototype controls). */
function scenarioPath(open: ScenarioOpen): string {
  if (open.screen === 'cloud') return to.cloud();
  if (open.screen === 'cloud-project') return open.cloudProjectId ? to.cloudProject(open.cloudProjectId) : to.cloud();
  return to.projects();
}

/** Open a route after a full reload, so every screen reads the new desktop (each demo user is a separate machine). */
function reloadAt(path?: string) {
  if (path !== undefined) window.location.hash = `#${path}`;
  window.location.reload();
}

/**
 * Prototype menu (16-cloud.md § Prototype controls, D91): demo controls, not part of QAI. Dashed outline so it never
 * reads as a product feature. Acting as (switch user) · Simulate offline · Demo scenarios.
 */
/** `tone="bar"`: on QAI Cloud's violet top bar (D92). */
export function PrototypeMenu({ className, tone = 'masthead' }: { className?: string; tone?: 'masthead' | 'bar' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const state = useAsync(getPrototypeState, []);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    root.current?.querySelector<HTMLElement>('[data-menu-first]')?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const data = state.status === 'ready' ? state.data : null;
  const me = data?.users.find((u) => u.id === data.currentUserId);
  const inCloud = useLocation().pathname.startsWith('/cloud');

  async function actAs(userId: string) {
    if (!data || userId === data.currentUserId) return setOpen(false);
    setBusy(true);
    const { projectIds } = await switchUser(userId);
    // QAI Cloud stays where it is; on the desktop, stay on the same project when the new desktop has it too.
    const current = /^#\/p\/([^/?]+)/.exec(window.location.hash)?.[1];
    reloadAt(window.location.hash.startsWith('#/cloud') ? to.cloud() : current && projectIds.includes(decodeURIComponent(current)) ? undefined : to.projects());
  }

  async function toggleOffline(offline: boolean) {
    setBusy(true);
    await setOffline(offline);
    reloadAt();
  }

  async function scenario(n: number) {
    setBusy(true);
    reloadAt(scenarioPath(await applyDemoScenario(n)));
  }

  const heading = 'px-1 pb-1 pt-3 text-label text-text-muted first:pt-0';
  return (
    <div
      ref={root}
      className={cn('relative shrink-0', className)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex h-8 items-center gap-1.5 rounded-control border border-dashed px-2.5 text-label',
          tone === 'bar' ? 'border-cloud-bar-text text-cloud-bar-text hover:bg-cloud-bar-hover' : 'border-border-control text-text-muted hover:bg-hover',
        )}
      >
        <FlaskConical aria-hidden="true" className="size-4 shrink-0" />
        Prototype
        {me && <span className="hidden font-normal sm:inline">· {me.name}</span>}
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
      </button>
      <div id={id} hidden={!open} className="absolute right-0 top-full z-30 mt-1 max-h-[80vh] w-[22rem] overflow-auto rounded-card border border-border bg-surface-raised p-3 text-text shadow-popover">
        <p className="text-label font-normal text-text-muted">Demo controls. Not part of QAI.</p>
        <Link
          to={inCloud ? to.projects() : to.cloud()}
          onClick={() => setOpen(false)}
          data-menu-first=""
          className="mt-2 flex items-center gap-2 rounded-control border border-border px-2 py-1.5 hover:bg-hover"
        >
          {inCloud ? <Monitor aria-hidden="true" className="size-4 text-text-muted" /> : <Cloud aria-hidden="true" className="size-4 text-text-muted" />}
          <span className="flex-1">{inCloud ? 'Open QAI Desktop' : 'Open QAI Cloud'}</span>
          <span className="text-label font-normal text-text-muted">{inCloud ? 'the installed app' : 'the website'}</span>
        </Link>
        {data && (
          <>
            <h2 className={cn(heading, 'pt-3')}>Acting as</h2>
            <p className="px-1 pb-1.5 text-label font-normal text-text-muted">Each person has their own desktop, as if on their own computer.</p>
            <ul className="flex flex-col gap-0.5">
              {data.users.map((u) => (
                <li key={u.id}>
                  <button
                    type="button"
                    aria-pressed={u.id === data.currentUserId}
                    disabled={busy}
                    onClick={() => void actAs(u.id)}
                    className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-hover"
                  >
                    <Check aria-hidden="true" className={cn('size-4 shrink-0 text-accent', u.id !== data.currentUserId && 'invisible')} />
                    <span className="min-w-0 flex-1 truncate">{u.name}</span>
                    <span className="shrink-0 text-label font-normal text-text-muted">{u.roleLabel}</span>
                  </button>
                </li>
              ))}
            </ul>

            <h2 className={heading}>Connection</h2>
            <label className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 hover:bg-hover">
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={data.offline} disabled={busy} onChange={(e) => void toggleOffline(e.target.checked)} />
              Simulate offline <span className="text-label font-normal text-text-muted">(this desktop)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 hover:bg-hover">
              {/* D122: QAI Cloud needs a newer QAI; this desktop must restart to update before it syncs again. */}
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent"
                checked={data.outdated}
                disabled={busy}
                onChange={(e) => (setBusy(true), void setDesktopOutdated(e.target.checked).then(() => reloadAt()))}
              />
              This desktop is out of date <span className="text-label font-normal text-text-muted">(QAI Cloud needs a newer QAI)</span>
            </label>
            {/* D119: the company's login system ends the session (time limit, password change, IT); QAI asks to sign in again. */}
            <button
              type="button"
              disabled={busy || data.session === 'expired'}
              onClick={() => (setBusy(true), void expireSession().then(() => reloadAt()))}
              className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-hover disabled:text-text-muted"
            >
              End this person's sign-in <span className="text-label font-normal text-text-muted">(as the company would)</span>
            </button>

            <h2 className={heading}>Demo scenarios</h2>
            <p className="px-1 pb-1.5 text-label font-normal text-text-muted">Resets every desktop and the cloud, then opens the right screen as the right person.</p>
            <ul className="flex flex-col gap-0.5">
              {data.scenarios.map((sc) => (
                <li key={sc.id}>
                  <button type="button" disabled={busy} onClick={() => void scenario(sc.id)} className="flex w-full gap-2 rounded-control px-2 py-1.5 text-left hover:bg-hover">
                    <span className="w-5 shrink-0 text-right font-mono text-label font-normal text-text-muted">{sc.id}</span>
                    <span className="min-w-0">
                      <span className="block font-medium">{sc.title}</span>
                      <span className="block text-label font-normal text-text-muted">{sc.description}</span>
                      <span className="block text-label font-normal text-text-muted">Opens as {data.users.find((u) => u.id === sc.open.userId)?.name}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
