import { Link, useLocation } from 'react-router-dom';
import { CloudUpload } from 'lucide-react';
import { getSyncStatus } from '@/data/api';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { libraryToSend } from '@/lib/syncRules';
import { cn } from '@/lib/utils';

/**
 * D101: a small reminder in a connected project's top bar, "3 to send", when library changes made here (tests, suites,
 * environments, knowledge, shared settings) are not synced yet. It opens the Sync review. Results and result decisions
 * upload by themselves, so they never count here. Not shown when there is nothing to send or the project isn't connected.
 */
export function ToSendChip({ projectId, connected }: { projectId: string; connected: boolean }) {
  const { pathname } = useLocation();
  const status = useAsync(() => (connected ? getSyncStatus(projectId) : Promise.resolve(null)), [projectId, connected, pathname]);
  const n = status.status === 'ready' && status.data ? libraryToSend(status.data) : 0;
  if (n === 0) return null;
  return (
    <Link
      to={to.syncReview(projectId)}
      className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-pill border border-border bg-surface px-3 text-label font-medium text-text hover:bg-hover')}
      title="Changes on this computer that your team doesn't have yet. Open the Sync review."
    >
      <CloudUpload aria-hidden="true" className="size-4 text-accent" />
      {n} to send
    </Link>
  );
}
