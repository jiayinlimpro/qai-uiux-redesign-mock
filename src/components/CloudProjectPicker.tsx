import { useState } from 'react';
import { CloudCheck, CloudDownload, CloudUpload, TriangleAlert, UserPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { connectProjectToCloud, createCloudProjectFrom, getProjectCreation, getProjectFromCloud, listConnectableCloudProjects } from '@/data/api';
import { to } from '@/app/routes';
import type { ID, Project } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { errorText } from '@/components/StatusLine';
import { useAsync } from '@/app/hooks/useAsync';
import { projectRoleLabels } from '@/lib/accessRules';
import { cn } from '@/lib/utils';


/** D110: the "create a new cloud project" choice. */
const NEW = '__new__';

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
  const list = useAsync(async () => ({ options: await listConnectableCloudProjects(), creation: await getProjectCreation() }), []);
  const [chosen, setChosen] = useState<ID | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // D110: after "Create a cloud project from this one" the dialog offers Invite teammates (QAI Cloud › Members) before closing.
  const [created, setCreated] = useState<{ project: Project; cloudProjectId: ID } | null>(null);
  const options = list.status === 'ready' ? list.data.options : [];
  const canCreate = mode === 'connect' && list.status === 'ready' && list.data.creation.youCan;
  const creating = chosen === NEW;
  const pick = options.find((o) => o.id === chosen);
  // BR-SYNC-17: connect only to an empty cloud project, as its Admin or Editor (a Tester gets the project instead, D106).
  const notEmpty = mode === 'connect' && pick && !pick.empty;
  const testerOnly = mode === 'connect' && pick && pick.empty && pick.role === 'tester';
  const blocked = notEmpty || testerOnly;

  async function go() {
    if ((!pick && !creating) || blocked) return;
    setBusy(true);
    setError(null);
    try {
      if (creating) {
        setCreated(await createCloudProjectFrom(project!.id));
        setBusy(false);
        return;
      }
      onDone(mode === 'connect' ? await connectProjectToCloud(project!.id, pick!.id) : await getProjectFromCloud(pick!.id));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Dialog
        title={`${created.project.name} is in QAI Cloud`}
        onClose={() => onDone(created.project)}
        footer={
          <>
            <Link to={to.cloudMembers(created.cloudProjectId)} className={buttonClasses()}>
              <UserPlus aria-hidden="true" />
              Invite teammates
            </Link>
            <Button variant="primary" onClick={() => onDone(created.project)}>
              Done
            </Button>
          </>
        }
      >
        <p className="flex items-start gap-2">
          <CloudCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-passed-dot" />
          <span>
            You're its Admin and everything went up as Sync #1. Invite teammates in QAI Cloud › Members; they get the project with{' '}
            <span className="font-medium">Get project from cloud</span>.
          </span>
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={mode === 'connect' ? `Connect ${project?.name ?? 'project'} to QAI Cloud` : 'Get project from cloud'}
      onClose={onClose}
      onSubmit={() => void go()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          {(options.length > 0 || canCreate) && (
            <Button type="submit" variant="primary" icon={mode === 'connect' ? CloudUpload : CloudDownload} disabled={(!pick && !creating) || Boolean(blocked) || busy}>
              {busy ? (creating ? 'Creating…' : mode === 'connect' ? 'Connecting…' : 'Getting…') : creating ? 'Create and sync' : mode === 'connect' ? 'Connect and sync' : 'Get project'}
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
          {mode === 'connect' && (
            canCreate ? (
              <label className={cn('flex cursor-pointer items-center gap-3 rounded-card border px-3 py-2.5 hover:bg-hover', creating ? 'border-accent bg-accent-soft' : 'border-border')}>
                <input type="radio" name="cloud-project" className="h-4 w-4 accent-accent" checked={creating} onChange={() => setChosen(NEW)} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">Create a cloud project from {project?.name}</span>
                  <span className="block text-label font-normal text-text-muted">You become its Admin; then invite your team.</span>
                </span>
              </label>
            ) : (
              <p className="text-label font-normal text-text-muted">Only Workspace admins can create cloud projects in this workspace. Ask one to create it, then connect to it here.</p>
            )
          )}
          {options.length === 0 ? (
            mode === 'get' || !canCreate ? (
              <p className="rounded-card border border-dashed border-border p-4 text-text-muted">You're not a member of any cloud project you can sync with. Ask a project Admin to add you as an Editor.</p>
            ) : null
          ) : (
            <fieldset>
              <legend className="mb-1.5 text-label text-text-muted">{mode === 'connect' ? 'Or connect to a cloud project you can sync with' : 'Cloud projects you can sync with'}</legend>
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
                            Your role: {projectRoleLabels[o.role]} · {o.empty ? 'Empty' : 'Has content'}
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
          {testerOnly && (
            <p role="alert" className="flex items-start gap-2 text-cc-text">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              You're a Tester in this cloud project, so you can't send a project's library to it. Ask an Admin or Editor to connect one, then use 'Get project from cloud'.
            </p>
          )}
          {notEmpty && (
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
