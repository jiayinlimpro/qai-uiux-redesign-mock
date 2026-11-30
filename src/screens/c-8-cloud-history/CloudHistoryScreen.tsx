import { useSearchParams } from 'react-router-dom';
import { Chip } from '@/components/ui/chip';
import { SyncHistoryView } from '@/components/SyncHistoryView';
import { useCloudProject } from '../c-2-cloud-suites/cloudContext';

/**
 * C.8 QAI Cloud › project › History (D95, BR-SYNC-16): the project's Sync history, read-only. Bringing an earlier version
 * back is a QAI Desktop action (Projects › ⋯ › Sync history).
 */
export function CloudHistoryScreen() {
  const { view } = useCloudProject();
  const focus = Number(useSearchParams()[0].get('sync')) || undefined;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-h2">Sync history</h2>
          <Chip>Read-only</Chip>
        </div>
        <p className="text-text-muted">Every sync that sent changes or results, newest first. To bring an earlier version back, use Sync history in QAI Desktop.</p>
      </div>
      <SyncHistoryView cloudProjectId={view.project.id} focus={focus} />
    </div>
  );
}
