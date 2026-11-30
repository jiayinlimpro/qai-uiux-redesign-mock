import { useState } from 'react';
import { CloudDownload, CloudUpload, TriangleAlert } from 'lucide-react';
import { connectProjectToCloud, getProjectFromCloud, listConnectableCloudProjects } from '@/data/api';
import type { ID, Project } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { errorText } from '@/components/StatusLine';
import { useAsync } from '@/app/hooks/useAsync';
import { cn } from '@/lib/utils';

const roleText = { admin: 'Admin', qa: 'QA', viewer: 'Viewer' } as const;

/**
 * BR-SYNC-17 (16-cloud.md § Connecting projects): pick a cloud project you can sync with.
 * - `connect`: Projects › ⋯ › Connect to cloud: only an empty cloud project; everything goes up as the first sync.
 *   A cloud project with content is refused with the reason and the way forward.
 * - `get`: Projects › Get project from cloud: a new local project, connected, with suites, environments and knowledge.
 * Cloud projects already connected to a project on this computer can't be picked again.
 */
export function CloudProjectPicker({
  mode,
  project,
  onClose,
  onDone,
}: {
  mode: 'connect' | 'get';
  /** connect: the local project being connected. */
  project?: Pick<Project, 'id' | 'name'>;
  onClose: () => void;
  onDone: (project: Project) => void;
}) {
  const list = useAsync(listConnectableCloudProjects, []);
  const [chosen, setChosen] = useState<ID | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = list.status === 'ready' ? list.data : [];
  const pick = options.find((o) => o.id === chosen);
  const blocked = mode === 'connect' && pick && !pick.empty;

  async function go() {
    if (!pick || blocked) return;
    setBusy(true);
    setError(null);
    try {
      onDone(mode === 'connect' ? await connectProjectToCloud(project!.id, pick.id) : await getProjectFromCloud(pick.id));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={mode === 'connect' ? `Connect ${project?.name ?? 'project'} to QAI Cloud` : 'Get project from cloud'}
      onClose={onClose}
      onSubmit={() => void go()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          {options.length > 0 && (
            <Button type="submit" variant="primary" icon={mode === 'connect' ? CloudUpload : CloudDownload} disabled={!pick || Boolean(blocked) || busy}>
              {busy ? (mode === 'connect' ? 'Connecting…' : 'Getting…') : mode === 'connect' ? 'Connect and sync' : 'Get project'}
            </Button>
          )}
        </>
      }
    >
      {list.status === 'loading' && <LoadingState label="Loading cloud projects…" />}
      {list.status === 'error' && <ErrorState title="Couldn't load cloud projects" message={list.error.message} onRetry={list.retry} />}
      {list.status === 'ready' && (
        <div className="flex flex-col gap-4">
          <p className="text-text-muted">
            {mode === 'connect'
              ? `Everything in ${project?.name} goes up as the first sync: suites, environments (with accounts) and knowledge, with the results of runs that have ended. Your team can then get it from the cloud.`
              : 'A new project is made on this computer with the suites, environments (with accounts) and knowledge your team synced, and their results.'}
          </p>
          {options.length === 0 ? (
            <p className="rounded-card border border-dashed border-border p-4 text-text-muted">You're not a member of any cloud project you can sync with. Ask an admin to add you as QA.</p>
          ) : (
            <fieldset>
              <legend className="mb-1.5 text-label text-text-muted">Cloud projects you can sync with</legend>
              <ul className="divide-y divide-border rounded-card border border-border">
                {options.map((o) => {
                  const taken = Boolean(o.connectedHere);
                  return (
                    <li key={o.id}>
                      <label className={cn('flex items-center gap-3 px-3 py-2.5', taken ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-hover')}>
                        <input type="radio" name="cloud-project" className="h-4 w-4 accent-accent" disabled={taken} checked={chosen === o.id} onChange={() => setChosen(o.id)} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{o.name}</span>
                          <span className="block text-label font-normal text-text-muted">
                            Your role: {roleText[o.role]} · {o.empty ? 'Empty' : 'Has content'}
                            {taken && ` · On this computer as ${o.connectedHere}`}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}
          {blocked && (
            <p role="alert" className="flex items-start gap-2 text-cc-text">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              This cloud project already has content. Use 'Get project from cloud' on the Projects page.
            </p>
          )}
          {error && (
            <p role="alert" className="text-failed-text">
              {error}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
