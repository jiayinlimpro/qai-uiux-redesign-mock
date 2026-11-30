import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, History, Undo2 } from 'lucide-react';
import { getSyncChange, getSyncHistory, type SyncHistoryEntry } from '@/data/api';
import type { ID, SyncChange } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useAsync } from '@/app/hooks/useAsync';
import { formatStarted, plural } from '@/lib/format';
import { decisionsText, itemsText, kindLabels, moduleLabels, moduleOf } from '@/lib/syncRules';
import { ItemDiffView } from './ItemDiffView';

const changeLabels: Record<SyncChange['change'], string> = { added: 'Added', changed: 'Changed', removed: 'Removed' };

/** "1 suite, Environments · 29 results · 2 result decisions" (what one sync sent). */
const entrySummary = (e: SyncHistoryEntry) => [itemsText(e.changes), e.results && plural(e.results, 'result'), e.decisions && decisionsText(e.decisions)].filter(Boolean).join(' · ') || 'Nothing';
/** A sync that sent no item changes: only results and result decisions (D99). */
const onlyText = (e: SyncHistoryEntry) =>
  [e.results && `${plural(e.results, 'result')} from runs that ended`, e.decisions && `${decisionsText(e.decisions)} (overrides, Looks fine)`].filter(Boolean).join(' · ');

/**
 * D95 Sync history (BR-SYNC-16), newest first: one entry per sync that sent something, with who, when, the note and
 * what it changed. Each change opens its comparison (before / after that sync). `onBringBack` (QAI Desktop only)
 * offers "Bring this version back"; QAI Cloud shows the history read-only. `focus` opens one sync.
 */
export function SyncHistoryView({ cloudProjectId, focus, onBringBack }: { cloudProjectId: ID; focus?: number; onBringBack?: (entry: SyncHistoryEntry, change: SyncHistoryEntry['changes'][number]) => void }) {
  const data = useAsync(() => getSyncHistory(cloudProjectId), [cloudProjectId]);
  const [open, setOpen] = useState<Set<number>>(new Set(focus ? [focus] : []));
  useEffect(() => {
    if (!focus || data.status !== 'ready') return;
    setOpen((prev) => new Set([...prev, focus]));
    document.getElementById(`sync-${focus}`)?.scrollIntoView({ block: 'start' });
  }, [focus, data.status]);

  if (data.status === 'loading') return <LoadingState label="Loading Sync history…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load Sync history" message={data.error.message} onRetry={data.retry} />;
  if (data.data.length === 0) return <EmptyState icon={History} title="Nothing synced yet">Every sync that sends changes or results is listed here.</EmptyState>;

  return (
    <ol className="flex flex-col gap-3">
      {data.data.map((e) => {
        const isOpen = open.has(e.number);
        const panel = `sync-panel-${e.number}`;
        return (
          <li key={e.number} id={`sync-${e.number}`} className="scroll-mt-4 rounded-card border border-border bg-surface">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panel}
              onClick={() =>
                setOpen((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(e.number)) next.add(e.number);
                  return next;
                })
              }
              className="flex w-full items-start gap-3 rounded-card px-4 py-3 text-left hover:bg-hover"
            >
              {isOpen ? <ChevronDown aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-muted" /> : <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block">
                  <span className="font-semibold">Sync #{e.number}</span> · {e.by} · {formatStarted(e.at)}
                </span>
                {e.note && <span className="block text-text-muted">“{e.note}”</span>}
                <span className="block text-label font-normal text-text-muted">{entrySummary(e)}</span>
              </span>
            </button>
            {isOpen && (
              <div id={panel} className="flex flex-col gap-2 border-t border-border px-4 py-3">
                {e.changes.length === 0 ? (
                  <p className="text-text-muted">{e.results ? 'Only results' : 'Only result decisions'}: {onlyText(e)}.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border">
                    {e.changes.map((c) => (
                      <ChangeRow key={c.key} cloudProjectId={cloudProjectId} entry={e} change={c} onBringBack={onBringBack} />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ChangeRow({
  cloudProjectId,
  entry,
  change,
  onBringBack,
}: {
  cloudProjectId: ID;
  entry: SyncHistoryEntry;
  change: SyncHistoryEntry['changes'][number];
  onBringBack?: (entry: SyncHistoryEntry, change: SyncHistoryEntry['changes'][number]) => void;
}) {
  const [show, setShow] = useState(false);
  const diff = useAsync(() => (show ? getSyncChange(cloudProjectId, entry.number, change.key) : Promise.resolve(null)), [show, cloudProjectId, entry.number, change.key]);
  return (
    <li className="flex flex-col gap-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="outline">{moduleLabels[moduleOf[change.kind]]}</Chip>
        <span className="min-w-0 flex-1">
          <span className="font-medium">{change.name}</span>
          <span className="text-text-muted">
            {' '}
            · {kindLabels[change.kind]} · {changeLabels[change.change]}
          </span>
        </span>
        <Button size="xs" variant="ghost" onClick={() => setShow((v) => !v)} aria-expanded={show}>
          {show ? 'Hide changes' : 'View changes'}
          <span className="sr-only"> of {change.name}</span>
        </Button>
        {onBringBack && change.change !== 'removed' && (
          <Button size="xs" icon={Undo2} onClick={() => onBringBack(entry, change)}>
            Bring this version back<span className="sr-only"> ({change.name}, Sync #{entry.number})</span>
          </Button>
        )}
      </div>
      {show && (diff.status === 'loading' ? <LoadingState label="Loading changes…" /> : diff.status === 'error' ? <p className="text-failed-text">{diff.error.message}</p> : diff.data && <ItemDiffView diff={diff.data} />)}
    </li>
  );
}
