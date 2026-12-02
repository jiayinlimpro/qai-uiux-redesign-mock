import { BookOpen, FileText } from 'lucide-react';
import { getCloudKnowledge } from '@/data/api';
import { Chip } from '@/components/ui/chip';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useAsync } from '@/app/hooks/useAsync';
import { formatStarted, plural } from '@/lib/format';
import { useCloudProject } from '../c-2-cloud-suites/cloudContext';

/**
 * C.7 QAI Cloud › project › Knowledge (D95): every document and skill the team synced, read-only: type, what it applies
 * to, what uses it, and the sync that last changed it. QAs add and change knowledge in QAI Desktop and sync.
 */
export function CloudKnowledgeScreen() {
  const { view } = useCloudProject();
  const data = useAsync(() => getCloudKnowledge(view.project.id), [view.project.id]);
  if (data.status === 'loading') return <LoadingState label="Loading knowledge…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load knowledge" message={data.error.message} onRetry={data.retry} />;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-h2">Knowledge</h2>
          <Chip>Read-only</Chip>
        </div>
        <p className="text-text-muted">
          {plural(data.data.length, 'item')} the team synced. Add and change knowledge in QAI Desktop and sync.
        </p>
      </div>
      {data.data.length === 0 ? (
        <EmptyState icon={BookOpen} title="No knowledge synced yet">
          Documents and skills appear once an Admin or Editor adds them in QAI Desktop and syncs.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.data.map((k) => (
            <li key={k.id} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
              <p className="flex items-center gap-2 font-semibold">
                <FileText aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                <span className="min-w-0 break-words">{k.name}</span>
              </p>
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-dense">
                {k.fields
                  .filter((f) => f.value)
                  .map((f) => (
                    <div key={f.label} className="contents">
                      <dt className="text-label text-text-muted">{f.label}</dt>
                      <dd>{f.value}</dd>
                    </div>
                  ))}
              </dl>
              <p className="text-label font-normal text-text-muted">
                Changed in Sync #{k.changed.sync} · {k.changed.by} · {formatStarted(k.changed.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
