import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUp, CircleCheck, Cloud, CloudAlert, CloudCheck, CloudDownload, CloudOff, Ellipsis, FolderKanban, LogIn, Plus, RefreshCw, RotateCw, Upload } from 'lucide-react';
import { CloudProjectPicker } from '@/components/CloudProjectPicker';
import { disconnectProject, restartToUpdate, importProject, InvalidFileError, listSyncStatuses, ProjectExistsError, type ExistingProjectChoice } from '@/data/api';
import { useConfirm } from '@/components/useConfirm';
import { useCloudSession } from '@/components/CloudSession';
import { errorText } from '@/components/StatusLine';
import { checkedText, hasSomethingToSync, projectSyncCounts, projectSyncText, runName } from '@/lib/syncRules';
import { formatStarted, plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { copyName } from '@/lib/projectRules';
import { ImportExistingDialog } from './ImportExistingDialog';
import type { Project, ProjectSyncStatus } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { RunStateChip } from '@/components/RunStateChip';
import { StatusCountsCompact } from '@/components/StatusCountChips';
import { Menu } from '@/components/ui/menu';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { ExportProjectDialog } from '@/components/ExportProjectDialog';
import { loadProjectRows, type ProjectRow } from './loadProjectRows';
import { DeleteProjectDialog, RenameProjectDialog } from '@/components/ProjectDialogs';

type Notice = { tone: 'ok' | 'error'; text: string } | null;

/**
 * 1.2 Projects (screens/01-global.md). 1.3 New project opens over it as a child route.
 * D95: QAs sync here. Each connected project shows its sync status (the cloud is checked when Projects opens, and on
 * Check again; no background polling) and a Sync button that opens the review; Connect, Sync history and Disconnect are
 * in its ⋯ menu.
 */
export function ProjectsScreen() {
  const rows = useAsync(loadProjectRows, []);
  const [checkTick, setCheckTick] = useState(0);
  const sync = useAsync(() => listSyncStatuses({ refresh: true }), [checkTick], { keepPrevious: true });
  const syncOf = (projectId: string) => (sync.status === 'ready' ? sync.data.find((x) => x.projectId === projectId) : undefined);
  const [connecting, setConnecting] = useState<Project | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  // After a Sync, the review comes back here with what it did (D95).
  const location = useLocation();
  useEffect(() => {
    const flash = (location.state as { flash?: string } | null)?.flash;
    if (flash) setNotice({ tone: 'ok', text: flash });
  }, [location.state]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);

  const [existing, setExisting] = useState<{ file: File; projectName: string } | null>(null);
  const allNames = rows.status === 'ready' ? rows.data.map((r) => r.project.name) : [];

  /** Import; if the project is already here, ask Replace / Import as a copy / Cancel (BR-PROJECT-02). */
  async function runImport(file: File, choice?: ExistingProjectChoice) {
    try {
      const project = await importProject(file, choice);
      setExisting(null);
      setNotice({
        tone: 'ok',
        text: choice === 'replace' ? `Replaced ${project.name} with the imported file.` : choice === 'copy' ? `Imported as ${project.name}.` : `Imported ${project.name}.`,
      });
      rows.retry();
    } catch (e) {
      if (e instanceof ProjectExistsError && !choice) {
        setExisting({ file, projectName: e.projectName });
        return;
      }
      setExisting(null);
      setNotice({
        tone: 'error',
        text: e instanceof InvalidFileError ? e.message : `Couldn't import the project: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }

  async function onImportFile(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = '';
    if (file) await runImport(file);
  }

  const [exporting, setExporting] = useState<Project | null>(null);

  /** Disconnect: the project stays on this computer and stops syncing (BR-SYNC-17). */
  async function disconnect(project: Project) {
    const ok = await confirm({
      title: `Disconnect ${project.name} from QAI Cloud?`,
      body: <p>The project stays on this computer as it is and stops syncing. Changes you haven't synced stay here only. You can connect it again only to an empty cloud project.</p>,
      confirmLabel: 'Disconnect',
      danger: true,
    });
    if (!ok) return;
    try {
      await disconnectProject(project.id);
      setNotice({ tone: 'ok', text: `${project.name} is no longer connected to QAI Cloud.` });
      rows.retry();
      setCheckTick((n) => n + 1);
    } catch (e) {
      setNotice({ tone: 'error', text: `Couldn't disconnect: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  // D91 (BR-SYNC-17): a new local project from a cloud project, already connected.
  const [gettingFromCloud, setGettingFromCloud] = useState(false);
  const navigate = useNavigate();
  // D119: cloud actions need a QAI Cloud sign-in; signing in carries on with the action and refreshes the statuses.
  const { session, requestSignIn } = useCloudSession();
  const signedOut = session !== null && session.state !== 'signed_in';
  // D122: QAI Cloud needs a newer QAI: local work goes on; Restart to update before syncing.
  const needsUpdate = !signedOut ? session?.needsUpdate : undefined;
  async function restart() {
    try {
      await restartToUpdate();
      window.location.reload(); // Mock: stands in for QAI closing and opening on the new version.
    } catch (e) {
      setNotice({ tone: 'error', text: errorText(e) });
    }
  }
  const withSignIn = (action: () => void) =>
    signedOut
      ? requestSignIn(() => {
          setCheckTick((n) => n + 1);
          action();
        })
      : needsUpdate
        ? setNotice({ tone: 'error', text: `Update QAI to use QAI Cloud: it needs QAI ${needsUpdate.minimum} or newer. Restart to update.` })
        : action();

  const actions = (
    <>
      <Button icon={CloudDownload} onClick={() => withSignIn(() => setGettingFromCloud(true))}>
        Get project from cloud
      </Button>
      <Button icon={Upload} onClick={() => fileInput.current?.click()}>
        Import project
      </Button>
      <Link to={to.newProject()} className={buttonClasses({ variant: 'primary' })}>
        <Plus aria-hidden="true" />
        New project
      </Link>
    </>
  );

  return (
    <div className="mx-auto max-w-[1100px] px-6 py-8">
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void onImportFile(e.target.files?.[0])}
      />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-h1">Projects</h1>
          <p className="text-text-muted">One project per client system. Connected projects sync their suites, environments and knowledge with QAI Cloud.</p>
        </div>
        {rows.status === 'ready' && rows.data.length > 0 && <div className="flex gap-2">{actions}</div>}
      </div>

      <div role="status" aria-live="polite" className="mt-4 empty:hidden">
        {notice && <p className={notice.tone === 'error' ? 'text-failed-text' : 'text-passed-text'}>{notice.text}</p>}
      </div>

      {signedOut && (
        // D119: not signed in: local work goes on; one clear way to sign in.
        <p className="mt-4 flex flex-wrap items-center gap-x-2 text-label font-normal text-text-muted" aria-live="polite">
          <CloudOff aria-hidden="true" className="size-3.5" />
          {session.state === 'expired' ? 'QAI Cloud · Your sign-in ended. Your projects keep working; syncing waits.' : 'QAI Cloud · Not signed in. Your projects keep working; syncing waits.'}
          <button type="button" onClick={() => requestSignIn(() => setCheckTick((n) => n + 1))} className="rounded-control font-medium text-accent underline-offset-2 hover:underline">
            {session.state === 'expired' ? 'Sign in again' : 'Sign in'}
          </button>
        </p>
      )}
      {needsUpdate && (
        // D122: one clear line, like signed out: what waits and how to fix it.
        <p className="mt-4 flex flex-wrap items-center gap-x-2 text-label font-normal text-text-muted" aria-live="polite">
          <CloudOff aria-hidden="true" className="size-3.5" />
          QAI Cloud · Update QAI to sync (QAI Cloud needs {needsUpdate.minimum} or newer). Your projects keep working.
          <button type="button" onClick={() => void restart()} className="rounded-control font-medium text-accent underline-offset-2 hover:underline">
            Restart to update
          </button>
        </p>
      )}
      {!signedOut && !needsUpdate && sync.status === 'ready' && sync.data.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-2 text-label font-normal text-text-muted" aria-live="polite">
          <Cloud aria-hidden="true" className="size-3.5" />
          QAI Cloud · {checkedText(sync.data[0]!.lastCheckedAt, sync.data[0]!.offline)}
          {!sync.data[0]!.offline && (
            <button type="button" onClick={() => setCheckTick((n) => n + 1)} className="rounded-control text-accent underline-offset-2 hover:underline">
              Check again
            </button>
          )}
        </p>
      )}
      {sync.status === 'error' && <p className="mt-4 text-label font-normal text-failed-text">Couldn't check QAI Cloud: {sync.error.message}</p>}

      <div className="mt-5">
        {rows.status === 'loading' && <LoadingState label="Loading projects…" />}
        {rows.status === 'error' && <ErrorState title="Couldn't load projects" message={rows.error.message} onRetry={rows.retry} />}
        {rows.status === 'ready' && rows.data.length === 0 && (
          <EmptyState icon={FolderKanban} title="No projects yet" actions={actions}>
            Create a project, or import one someone exported for you.
          </EmptyState>
        )}
        {rows.status === 'ready' && rows.data.length > 0 && (
          <Table dense>
            <thead>
              <tr>
                <Th>Project</Th>
                <Th>Platforms</Th>
                <Th>Suites</Th>
                <Th>Last run</Th>
                <Th>Needs attention</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.data.map((row) => (
                <ProjectTableRow
                  key={row.project.id}
                  row={row}
                  sync={syncOf(row.project.id)}
                  checking={sync.status === 'loading'}
                  onSync={() => navigate(to.syncReview(row.project.id))}
                  onHistory={() => navigate(to.syncHistory(row.project.id))}
                  onConnect={() => withSignIn(() => setConnecting(row.project))}
                  onSignIn={() => requestSignIn(() => setCheckTick((n) => n + 1))}
                  onUpdate={() => void restart()}
                  onDisconnect={() => void disconnect(row.project)}
                  onExport={() => setExporting(row.project)}
                  onRename={() => setRenaming(row.project)}
                  onDelete={() => setDeleting(row.project)}
                />
              ))}
            </tbody>
          </Table>
        )}
      </div>

      {renaming && (
        <RenameProjectDialog
          project={renaming}
          otherNames={allNames.filter((n) => n !== renaming.name)}
          onClose={() => setRenaming(null)}
          onDone={(p) => {
            setRenaming(null);
            setNotice({ tone: 'ok', text: `Renamed to ${p.name}.` });
            rows.retry();
          }}
        />
      )}
      {deleting && (
        <DeleteProjectDialog
          project={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setNotice({ tone: 'ok', text: `Deleted ${deleting.name}.` });
            setDeleting(null);
            rows.retry();
          }}
        />
      )}
      {exporting && (
        <ExportProjectDialog
          project={exporting}
          onClose={() => setExporting(null)}
          onDone={(text) => {
            setExporting(null);
            setNotice({ tone: 'ok', text });
          }}
        />
      )}
      {existing && (
        <ImportExistingDialog
          projectName={existing.projectName}
          copyAs={copyName(existing.projectName, allNames)}
          onChoose={(choice) => runImport(existing.file, choice)}
          onClose={() => setExisting(null)}
        />
      )}
      {gettingFromCloud && (
        <CloudProjectPicker
          mode="get"
          onClose={() => setGettingFromCloud(false)}
          onDone={(p) => {
            setGettingFromCloud(false);
            navigate(to.suites(p.id), { state: { flash: `${p.name} is on this computer now, connected to QAI Cloud, with its environments and knowledge.` } });
          }}
        />
      )}
      {connecting && (
        <CloudProjectPicker
          mode="connect"
          project={connecting}
          onClose={() => setConnecting(null)}
          onDone={(p) => {
            setConnecting(null);
            setNotice({ tone: 'ok', text: `${p.name} is connected to QAI Cloud. Everything in it went up as the first sync.` });
            rows.retry();
            setCheckTick((n) => n + 1);
          }}
        />
      )}
      {confirmDialog}
      {/* 1.3 New project opens over this screen. */}
      <Outlet />
    </div>
  );
}

function ProjectTableRow({
  row,
  sync,
  checking,
  onSync,
  onHistory,
  onConnect,
  onSignIn,
  onUpdate,
  onDisconnect,
  onExport,
  onRename,
  onDelete,
}: {
  row: ProjectRow;
  sync?: ProjectSyncStatus;
  checking: boolean;
  onSync: () => void;
  onHistory: () => void;
  onConnect: () => void;
  /** D119: signed out or the sign-in ended: the row offers Sign in instead of Sync. */
  onSignIn: () => void;
  /** D122: QAI is too old for QAI Cloud: the row offers Update to sync instead of Sync. */
  onUpdate: () => void;
  onDisconnect: () => void;
  onExport: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { project, suiteCount, lastRun, needsAttention: na } = row;
  return (
    <Tr>
      <Td>
        <Link to={to.overview(project.id)} className="group/p inline-flex items-center gap-2.5 font-semibold">
          {/* A letter tile gives each project a recognisable mark (D80); the name is the link text. */}
          <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-control bg-accent-soft text-label uppercase text-accent-soft-text">
            {project.name.trim().charAt(0) || '?'}
          </span>
          <span className="text-accent group-hover/p:underline">{project.name}</span>
        </Link>
        {/* D95: a connected project's sync status sits under its name; no line = this computer only. */}
        {project.cloud && <CloudLine sync={sync} checking={checking} />}
      </Td>
      <Td>{project.platforms.length > 0 ? project.platforms.map((a) => a.name).join(', ') : <span className="text-text-muted">No platforms yet</span>}</Td>
      <Td className="tabular-nums">{suiteCount}</Td>
      <Td>
        {lastRun ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{runName(lastRun)}</span>
            <RunStateChip run={lastRun} />
          </span>
        ) : (
          <span className="text-text-muted">No runs yet</span>
        )}
      </Td>
      <Td className="whitespace-nowrap">
        {na.kind === 'no_completed_run' && <span className="text-text-muted">No completed run</span>}
        {na.kind === 'all_passed' && (
          <Chip tone="passed" icon={CircleCheck}>
            All passed
          </Chip>
        )}
        {na.kind === 'issues' && <StatusCountsCompact counts={{ passed: 0, failed: na.failed, couldnt_complete: na.couldntComplete, not_run: 0 }} />}
      </Td>
      <Td className="whitespace-nowrap text-right">
        <div className="inline-flex gap-1.5">
          {project.cloud && sync?.session && !sync.noAccess && (
            <Button size="xs" icon={LogIn} onClick={onSignIn}>
              {sync.session === 'expired' ? 'Sign in again' : 'Sign in'}
              <span className="sr-only"> to sync {project.name}</span>
            </Button>
          )}
          {project.cloud && sync?.outdated && !sync.noAccess && (
            <Button size="xs" icon={RotateCw} onClick={onUpdate}>
              Update<span className="sr-only"> QAI to sync {project.name}</span>
            </Button>
          )}
          {project.cloud && sync?.canSync && !sync.session && !sync.outdated && (
            <Button
              size="xs"
              variant={hasSomethingToSync(sync) ? 'primary' : 'secondary'}
              icon={RefreshCw}
              onClick={onSync}
              disabled={sync.offline}
              title={sync.offline ? "You're offline. Sync works again when you're back online." : 'Review what changes, then sync'}
            >
              Sync<span className="sr-only"> {project.name}</span>
            </Button>
          )}
          <Link to={to.overview(project.id)} className={buttonClasses({ size: 'xs', variant: 'ghost' })}>
            Open<span className="sr-only"> {project.name}</span>
            <ArrowRight aria-hidden="true" />
          </Link>
          <Menu
            variant="ghost"
            size="xs"
            iconOnly
            label={<Ellipsis aria-hidden="true" />}
            accessibleLabel={`More actions for ${project.name}`}
            items={[
              { label: 'Export', onSelect: onExport },
              ...(project.cloud
                ? [
                    { label: 'Sync history', onSelect: onHistory },
                    { label: 'Disconnect from cloud…', onSelect: onDisconnect },
                  ]
                : [{ label: 'Connect to cloud…', onSelect: onConnect }]),
              { label: 'Rename', onSelect: onRename },
              { label: 'Delete', onSelect: onDelete, danger: true },
            ]}
          />
        </div>
      </Td>
    </Tr>
  );
}

/**
 * D95: a connected project's sync line under its name: what a Sync would do ("3 to send · 2 to get · 1 conflict", icon +
 * text) and when it last synced. Viewers only view in QAI Cloud.
 */
/** D114: "↑ 2 to send · ↓ 1 to get · 1 conflict": the arrow gives the direction at a glance; the words say it. */
function SyncDirections({ counts }: { counts: { send: number; get: number; conflicts: number } }) {
  const parts = [
    counts.send > 0 && (
      <span key="send" className="inline-flex items-center gap-0.5">
        <ArrowUp aria-hidden="true" className="size-3.5" />
        {counts.send} to send
      </span>
    ),
    counts.get > 0 && (
      <span key="get" className="inline-flex items-center gap-0.5">
        <ArrowDown aria-hidden="true" className="size-3.5" />
        {counts.get} to get
      </span>
    ),
    counts.conflicts > 0 && <span key="conflicts">{plural(counts.conflicts, 'conflict')}</span>,
  ].filter(Boolean);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} className="inline-flex items-center whitespace-nowrap">
          {i > 0 && <span aria-hidden="true" className="mx-1">·</span>}
          {p}
        </span>
      ))}
    </>
  );
}

function CloudLine({ sync, checking }: { sync?: ProjectSyncStatus; checking: boolean }) {
  const line = 'ml-[2.375rem] mt-0.5 flex flex-wrap items-center gap-x-1.5 text-label font-normal';
  if (!sync) return <span className={cn(line, 'text-text-muted')}>{checking ? 'Checking QAI Cloud…' : 'Not checked'}</span>;
  const conflicts = sync.items.some((i) => i.direction === 'conflict');
  const something = hasSomethingToSync(sync);
  const Icon = sync.offline ? CloudOff : conflicts ? CloudAlert : something ? Cloud : CloudCheck;
  // D119: removed from the cloud project: sync has stopped for good; the local copy stays (Disconnect makes it local).
  if (sync.noAccess) {
    return (
      <span className={cn(line, 'text-cc-text')}>
        <CloudAlert aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="font-medium">No access to this cloud project</span>
        <span className="text-text-muted">· it stays on this computer; ⋯ › Disconnect from cloud keeps it as a local project</span>
      </span>
    );
  }
  // D122: QAI too old for QAI Cloud: what waits, in the same quiet line.
  if (sync.outdated) {
    return (
      <span className={cn(line, 'flex-nowrap whitespace-nowrap text-text-muted')}>
        <CloudOff aria-hidden="true" className="size-3.5 shrink-0" />
        Update QAI to sync
        {sync.lastSyncedAt && <span>· synced {formatStarted(sync.lastSyncedAt)}</span>}
      </span>
    );
  }
  // D119: not signed in: what waits, said once, in the same quiet line.
  if (sync.session) {
    return (
      <span className={cn(line, 'flex-nowrap whitespace-nowrap text-text-muted')}>
        <CloudOff aria-hidden="true" className="size-3.5 shrink-0" />
        {sync.session === 'expired' ? 'Sign in again to sync' : 'Sign in to sync'}
        {sync.lastSyncedAt && <span>· synced {formatStarted(sync.lastSyncedAt)}</span>}
      </span>
    );
  }
  return (
    // D121: one line: the state and "synced <when>" read together (the column makes room).
    <span className={cn(line, 'flex-nowrap whitespace-nowrap')}>
      <span className={cn('inline-flex items-center gap-1 font-medium', conflicts ? 'text-cc-text' : something ? 'text-text' : 'text-passed-text')}>
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        {something ? <SyncDirections counts={projectSyncCounts(sync)} /> : projectSyncText(sync)}
      </span>
      <span className="text-text-muted">
        · {sync.canSync ? (sync.offline ? 'offline, last known' : sync.lastSyncedAt ? `synced ${formatStarted(sync.lastSyncedAt)}` : 'not synced yet') : 'Viewer: view in QAI Cloud'}
      </span>
    </span>
  );
}
