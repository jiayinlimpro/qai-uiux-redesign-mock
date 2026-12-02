import { useState } from 'react';
import { Download, RotateCw } from 'lucide-react';
import { getAppVersion, restartToUpdate, simulateUpdateReady } from '@/data/api';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { StatusLine, errorText, type SaveStatus } from '@/components/StatusLine';
import { useAsync } from '@/app/hooks/useAsync';

/**
 * Global settings › About QAI (D122): this computer's version. Updates download in the background; when one is ready,
 * Restart to update installs it whenever the person chooses, never during an AI run (BR-UPDATE-03).
 */
export function AboutSection({ developerMode }: { developerMode: boolean }) {
  const app = useAsync(getAppVersion, []);
  const [status, setStatus] = useState<SaveStatus>(null);
  const [busy, setBusy] = useState(false);

  async function restart() {
    setBusy(true);
    setStatus(null);
    try {
      await restartToUpdate();
      // Mock: stands in for QAI closing and opening again on the new version.
      window.location.reload();
    } catch (e) {
      setStatus({ tone: 'error', text: errorText(e) });
      setBusy(false);
    }
  }

  if (app.status === 'loading') return <p className="text-text-muted">Checking the version…</p>;
  if (app.status === 'error')
    return (
      <p role="alert" className="text-failed-text">
        Couldn't read the version: {app.error.message}{' '}
        <Button size="xs" onClick={app.retry}>
          Retry
        </Button>
      </p>
    );
  const { version, updateReady } = app.data;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1">
          <span className="text-label text-text-muted">Version</span>
          <span className="block">
            QAI {version}
            <span className="text-text-muted"> · {updateReady ? `QAI ${updateReady} is ready to install` : 'Up to date'}</span>
          </span>
        </p>
        {updateReady && (
          <Button size="sm" variant="primary" icon={RotateCw} disabled={busy} onClick={() => void restart()}>
            {busy ? 'Restarting…' : 'Restart to update'}
          </Button>
        )}
      </div>
      <p className="text-label font-normal text-text-muted">
        {updateReady
          ? 'QAI closes and opens again on the new version; your work is saved. It waits while an AI run is running.'
          : 'Updates download in the background. You choose when to restart.'}
      </p>
      <StatusLine status={status} />
      {developerMode && (
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-dashed border-border p-3">
          <Chip tone="cc">Prototype only</Chip>
          <Button
            size="sm"
            icon={Download}
            onClick={() =>
              void simulateUpdateReady().then(() => window.location.reload(), (e: unknown) => setStatus({ tone: 'error', text: errorText(e) }))
            }
          >
            Simulate an update ready
          </Button>
        </div>
      )}
    </div>
  );
}
