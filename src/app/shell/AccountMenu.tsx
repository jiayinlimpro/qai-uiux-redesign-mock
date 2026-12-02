import { useEffect, useId, useRef, useState } from 'react';
import { Cloud, LogIn, LogOut, RotateCw, Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useCloudSession } from '@/components/CloudSession';
import { getAppVersion, restartToUpdate } from '@/data/api';
import { useAsync } from '@/app/hooks/useAsync';
import { useGlobalSettings } from '@/app/settings';
import { to } from '@/app/routes';
import { cn } from '@/lib/utils';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/**
 * D119: the account in the top bar, on every desktop screen: your initials, and a menu with who you are, QAI Cloud
 * sign-in state, Account settings, Open QAI Cloud and Sign out (or Sign in).
 */
export function AccountMenu() {
  const { session, requestSignIn, requestSignOut } = useCloudSession();
  const { settings } = useGlobalSettings();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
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

  // D122: an update downloaded in the background: Restart to update here too (Global settings › About QAI has it as well).
  const app = useAsync(getAppVersion, []);
  const updateReady = app.status === 'ready' ? app.data.updateReady : undefined;
  const [updateError, setUpdateError] = useState<string | null>(null);
  const name = settings.profile?.name ?? '';
  const signedIn = session?.state === 'signed_in';
  const item = 'flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-hover';
  return (
    <div
      ref={root}
      className="relative shrink-0"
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
        aria-label={`Account: ${name}${session ? (signedIn ? ', signed in to QAI Cloud' : ', not signed in to QAI Cloud') : ''}`}
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex size-8 items-center justify-center rounded-full bg-accent-soft text-label font-semibold text-accent-soft-text hover:ring-2 hover:ring-border-control"
      >
        {initials(name) || '?'}
        {session && !signedIn && (
          // Not signed in: a small hollow dot, with the state in the accessible name (colour is never the only signal).
          <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-text-muted" />
        )}
      </button>
      <div id={id} hidden={!open} className="absolute right-0 top-full z-30 mt-1 w-72 rounded-card border border-border bg-surface-raised p-2 text-text shadow-popover">
        <div className="px-2 pb-2 pt-1">
          <p className="font-semibold">{name}</p>
          <p className="text-label font-normal text-text-muted">
            {!session ? 'Checking QAI Cloud…' : signedIn ? `${session.user.email} · ${session.workspace}` : session.state === 'expired' ? 'Your QAI Cloud sign-in ended' : 'Not signed in to QAI Cloud'}
          </p>
        </div>
        <div className="flex flex-col gap-0.5 border-t border-border pt-1.5">
          {session && !signedIn && (
            <button type="button" data-menu-first="" className={cn(item, 'font-medium text-accent')} onClick={() => (setOpen(false), requestSignIn())}>
              <LogIn aria-hidden="true" className="size-4" />
              {session.state === 'expired' ? 'Sign in again' : 'Sign in to QAI Cloud'}
            </button>
          )}
          <Link to={to.globalSettings()} state={{ from: pathname }} data-menu-first={signedIn ? '' : undefined} className={item} onClick={() => setOpen(false)}>
            <Settings aria-hidden="true" className="size-4 text-text-muted" />
            Account settings
          </Link>
          {signedIn && (
            <Link to={to.cloud()} className={item} onClick={() => setOpen(false)}>
              <Cloud aria-hidden="true" className="size-4 text-text-muted" />
              Open QAI Cloud
            </Link>
          )}
          {updateReady && (
            <button
              type="button"
              className={item}
              onClick={() =>
                void restartToUpdate().then(
                  () => window.location.reload(),
                  (e: unknown) => setUpdateError(e instanceof Error ? e.message : String(e)),
                )
              }
            >
              <RotateCw aria-hidden="true" className="size-4 text-text-muted" />
              Restart to update <span className="text-label font-normal text-text-muted">QAI {updateReady}</span>
            </button>
          )}
          {updateError && (
            <p role="alert" className="px-2 py-1 text-label text-failed-text">
              {updateError}
            </p>
          )}
          {signedIn && (
            <button type="button" className={item} onClick={() => (setOpen(false), requestSignOut())}>
              <LogOut aria-hidden="true" className="size-4 text-text-muted" />
              Sign out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
