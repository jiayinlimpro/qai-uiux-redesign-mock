import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { bringBackVersion, getProject, getSyncStatus, type SyncHistoryEntry } from '@/data/api';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { SyncHistoryView } from '@/components/SyncHistoryView';
import { useConfirm } from '@/components/useConfirm';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { kindLabels } from '@/lib/syncRules';
import { canChangeLibrary } from '@/lib/accessRules';

/**
 * 1.6 Sync history (D95, BR-SYNC-16): every sync of a connected project, newest first, from Projects › ⋯ › Sync history.
 * "Bring this version back" makes an item as it was in that sync, as a change on this computer; the next Sync sends it.
 */
export function SyncHistoryScreen() {
  const { projectId = '' } = useParams();
  const [search] = useSearchParams();
  const focus = Number(search.get('sync')) || undefined;
  const status = useAsync(() => getSyncStatus(projectId), [projectId]);
  const project = useAsync(() => getProject(projectId), [projectId]);
  const [confirm, confirmDialog] = useConfirm();
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  if (status.status === 'loading') return <LoadingState label="Loading Sync history…" />;
  if (status.status === 'error' || !status.data) {
    return (
      <div className="mx-auto max-w-[1100px] px-6 py-8">
        <ErrorState title="No Sync history" message={status.status === 'error' ? status.error.message : 'This project is not connected to QAI Cloud.'} />
      </div>
    );
  }
  const s = status.data;

  async function bringBack(entry: SyncHistoryEntry, change: SyncHistoryEntry['changes'][number]) {
    const ok = await confirm({
      title: `Bring back ${change.name} from Sync #${entry.number}?`,
      body: (
        <p>
          The {kindLabels[change.kind].toLowerCase()} on this computer becomes as it was after Sync #{entry.number} ({entry.by}). It is a change on this
          computer until you sync: the sync review shows it, and syncing sends it to your team.
        </p>
      ),
      confirmLabel: 'Bring this version back',
    });
    if (!ok) return;
    try {
      const { changed } = await bringBackVersion(projectId, entry.number, change.key);
      setNotice({
        tone: 'ok',
        // D131: already identical: nothing to send.
        text: changed ? `${change.name} is back as it was in Sync #${entry.number}. Sync to send it to your team.` : `${change.name} is already as it was in Sync #${entry.number}.`,
      });
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-5 px-6 py-8">
      <div>
        <Link to={to.projects()} className="inline-flex items-center gap-1 rounded-control text-label text-accent hover:underline">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Projects
        </Link>
        <h1 className="mt-2 text-h1">Sync history · {s.cloudProjectName}</h1>
        <p className="text-text-muted">Every Sync that sent library changes, newest first. Open a sync to compare what it changed.</p>
      </div>
      <div role="status" aria-live="polite" className="empty:hidden">
        {notice && (
          <p className={notice.tone === 'ok' ? 'text-passed-text' : 'text-failed-text'}>
            {notice.text}{' '}
            {notice.tone === 'ok' && (
              <Link to={to.syncReview(projectId)} className="text-accent underline underline-offset-2">
                Review and sync
              </Link>
            )}
          </p>
        )}
      </div>
      <SyncHistoryView cloudProjectId={s.cloudProjectId} focus={focus} onBringBack={s.canSync && project.status === 'ready' && canChangeLibrary(project.data.cloud?.role) ? (e, c) => void bringBack(e, c) : undefined} />
      {confirmDialog}
    </div>
  );
}
