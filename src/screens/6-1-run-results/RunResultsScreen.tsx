import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, CircleStop, Coins, Globe, Hand, Info, Layers, Server, UserRound, type LucideIcon } from 'lucide-react';
import { fetchRunScreenshots, listKnowledge, listLatestResults, listResults, listRunUploads, listRuns, listSuites, listLibraryTests, removeKnownIssue } from '@/data/api';
import { RunUploadState } from '@/components/RunUploadState';
import type { Browser, ID, Run } from '@/data/types';
import { SplitPane } from '@/components/ui/split-pane';
import { Toast, type ToastMessage } from '@/components/ui/toast';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { RunDialog } from '@/components/RunDialog';
import { StatusTiles } from '@/components/StatusTiles';
import { BugReportDialog, type BugReportItem } from '@/components/BugReportDialog';
import { VisualCompare } from '@/components/VisualCompare';
import { modelOptions } from '@/components/ProjectModelSelect';
import { useAsync } from '@/app/hooks/useAsync';
import { useProject } from '@/app/projectContext';
import { useGlobalSettings } from '@/app/settings';
import { to } from '@/app/routes';
import { formatCost, formatStarted, plural } from '@/lib/format';
import { browserLabels, statusLabels } from '@/lib/labels';
import { browserEvidence, buildResultRows, canCarryKnownIssue, hasBugReport, newerResultThan, NO_RESULT_FILTERS, shownRows, withStatus, type ResultFilterState, type ResultRow } from '@/lib/resultRules';
import { countByStatus } from '@/lib/status';
import { isPulledRun, renamedRunNote, runName } from '@/lib/syncRules';
import { ResultsList } from './ResultsList';
import { ResultDetail } from './ResultDetail';
import { KnownIssueDialog, OverrideDialog } from './ResultDialogs';

const RAW_ACTIONS_KEY = 'qai.results.showRawActions';
function readFlag(key: string): boolean {
  try {
    return globalThis.localStorage?.getItem(key) === 'true';
  } catch {
    return false;
  }
}

type Dialogs =
  | { kind: 'rerun'; testIds: ID[]; model?: string }
  | { kind: 'bugReport'; items: BugReportItem[] }
  | { kind: 'knownIssue'; rows: ResultRow[] }
  | { kind: 'override'; row: ResultRow }
  | { kind: 'visual'; row: ResultRow; stepIndex: number; browser?: Browser }
  | null;

/**
 * 6.1 Run results + result detail (screens/07-results.md): the run route when Completed; `?result=` selects a result.
 * Summary buttons are the status filter; master–detail with a draggable split (BR-LIST-05). Counts are computed (rule 5).
 */
export function RunResultsScreen({ run }: { run: Run }) {
  const project = useProject();
  const { settings } = useGlobalSettings();
  const [params, setParams] = useSearchParams();
  const data = useAsync(
    async () => {
      const [results, tests, suites, knowledge, runs, models, latest] = await Promise.all([
        listResults(run.id),
        listLibraryTests(project.id),
        listSuites(project.id),
        listKnowledge(project.id),
        listRuns(project.id, { includeTeammates: true }),
        modelOptions(settings.providers),
        listLatestResults(project.id),
      ]);
      const uploads = await listRunUploads(project.id); // D101
      const screenshots = await fetchRunScreenshots(run.id); // D108: a teammate's run downloads them when opened online
      return { results, tests, suites, knowledge, runs, latest, upload: uploads[run.id], screenshots, models: [...new Set(models.flatMap((g) => g.models))] };
    },
    [run.id, project.id, settings.providers],
    { keepPrevious: true },
  );
  const [filters, setFilters] = useState<ResultFilterState>(NO_RESULT_FILTERS);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [showRawActions, setShowRawActionsState] = useState(() => readFlag(RAW_ACTIONS_KEY));
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const showToast = useCallback((text: string) => setToast({ id: Date.now(), text }), []);
  const closeToast = useCallback(() => setToast(null), []);

  const setShowRawActions = (on: boolean) => {
    setShowRawActionsState(on);
    try {
      globalThis.localStorage?.setItem(RAW_ACTIONS_KEY, String(on)); // "Show raw actions and locators" is remembered
    } catch {
      // storage unavailable: the choice lasts for this screen only
    }
  };

  // D98: a teammate's run came with a sync. D117: only its runner overrides; Known issue and Looks fine are shared triage (BR-SYNC-19).
  const teammate = isPulledRun(run);
  const rows = useMemo(() => (data.status === 'ready' ? buildResultRows(run, data.data.results, data.data.tests, data.data.suites) : []), [data, run]);
  const shown = useMemo(() => shownRows(rows, filters), [rows, filters]);
  const counts = useMemo(() => countByStatus(rows), [rows]);

  if (data.status === 'loading') return <LoadingState label="Loading results…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load the results" message={data.error.message} onRetry={data.retry} />;
  const d = data.data;

  const requested = params.get('result');
  const selectedKey = requested ?? shown[0]?.key ?? null;
  const selected = selectedKey ? rows.find((r) => r.key === selectedKey) : undefined;
  // D86: the selected browser of a multi-browser result; an unknown one falls back to the lead browser.
  const requestedBrowser = params.get('browser');
  const browser = selected?.result && selected.result.perBrowser.length > 1 ? browserEvidence(selected.result, selected.result.perBrowser.find((b) => b.browser === requestedBrowser)?.browser).browser : undefined;
  const setBrowser = (b: Browser) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('browser', b);
        if (selected) next.set('result', selected.key);
        return next;
      },
      { replace: true },
    );
  // Copy bug report from the detail describes the selected browser when it did not pass, else the lead browser.
  const reportBrowser = selected?.result && browser && browserEvidence(selected.result, browser).status !== 'passed' ? browser : undefined;
  const testOf = (row: ResultRow) => d.tests.find((t) => t.id === row.testId) ?? null;
  // D99: the test's newer result (BR-SYNC-10), when this one is not the latest: an override changes only this run.
  const newerOf = (row: ResultRow) => {
    const newer = row.result ? newerResultThan(row.result, d.latest) : undefined;
    const newerRun = newer && d.runs.find((x) => x.id === newer.runId);
    return newer && newerRun ? { result: newer, run: newerRun } : undefined;
  };
  const selectedNewer = selected ? newerOf(selected) : undefined;

  const rerun = (picked: ResultRow[], model?: string) => {
    const ids = picked.filter((r) => !r.deleted).map((r) => r.testId);
    if (ids.length === 0) return showToast("Deleted tests can't be re-run.");
    if (ids.length < picked.length) showToast(`${plural(picked.length - ids.length, 'deleted test')} left out.`);
    setDialog({ kind: 'rerun', testIds: ids, ...(model ? { model } : {}) });
  };
  const bugReports = (picked: ResultRow[], reportFor?: Browser) => {
    const withReport = picked.filter((r) => r.result && hasBugReport(r.result));
    if (withReport.length === 0) return showToast('None of the selected results failed, so there is no bug report.');
    if (withReport.length < picked.length) showToast(`${plural(picked.length - withReport.length, 'result')} without a failure left out.`);
    setDialog({ kind: 'bugReport', items: withReport.map((r) => ({ resultId: r.result!.id, label: r.displayId, ...(reportFor ? { browser: reportFor } : {}) })) });
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-col gap-4 border-b border-border bg-surface px-6 pb-4 pt-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-h1">
            {runName(run)} · {plural(rows.length, 'test')}
          </h1>
          <ul aria-label="Run details" className="flex flex-wrap gap-x-5 gap-y-1 text-text-muted">
            {teammate && <Meta icon={UserRound}>Ran by {run.ranBy ?? 'a teammate'} · synced</Meta>}
            {/* D132: QAI Cloud added a letter because this person's other computer had already used the number. */}
            {run.numberSuffix && !teammate && <Meta icon={Info}>{renamedRunNote(run)}</Meta>}
            {d.upload && (
              <li>
                <RunUploadState state={d.upload} />
              </li>
            )}
            <Meta icon={Layers}>{run.scopeLabel}</Meta>
            <Meta icon={Server}>{run.environment.name}</Meta>
            {/* D85: the run's browsers; result rows mark browsers only where they disagree. */}
            {run.manual ? (
              // D113: a manual run: what the tester used; no AI cost.
              <Meta icon={Hand}>Tested manually on {run.manual.testedOn}</Meta>
            ) : (
              <Meta icon={Globe}>{run.browsers.map((b) => browserLabels[b]).join(' · ')}</Meta>
            )}
            <Meta icon={CalendarDays}>{formatStarted(run.startedAt)}</Meta>
            {!run.manual && (
              <Meta icon={Coins}>
                <span className="tabular-nums">{formatCost(run.cost)}</span>
              </Meta>
            )}
            {run.stoppedAt && (
              <Meta icon={CircleStop}>
                Stopped at {run.stoppedAt.done}/{run.stoppedAt.total}
              </Meta>
            )}
          </ul>
        </div>
        <StatusTiles counts={counts} value={filters.status} onChange={(s) => setFilters(withStatus(filters, s))} />
      </header>

      <div className="min-h-0 flex-1">
        <SplitPane
          label="Resize results list"
          defaultLeft={440}
          left={
            <ResultsList
              rows={rows}
              shown={shown}
              filters={filters}
              setFilters={setFilters}
              selection={selection}
              setSelection={setSelection}
              selectedKey={selectedKey}
              rowLink={(key) => to.run(project.id, run.id, key)}
              models={d.models}
              manual={Boolean(run.manual)}
              actions={{
                rerun: (picked) => rerun(picked),
                rerunWithModel: (picked, model) => rerun(picked, model),
                copyBugReports: bugReports,
                knownIssue: (picked) => {
                  // D116: only failed and couldn't-complete results take a Known issue; deleted tests are left out (screens/07).
                  const failing = picked.filter((r) => r.result && !r.deleted && canCarryKnownIssue(r.status));
                  if (failing.length === 0) return showToast("Only failed or couldn't-complete results can be marked as a known issue.");
                  if (failing.length < picked.length) showToast(`${plural(picked.length - failing.length, 'result')} left out (didn't fail, or the test was deleted).`);
                  setDialog({ kind: 'knownIssue', rows: failing });
                },
              }}
            />
          }
          right={
            <div className={selection.size > 0 ? 'h-full overflow-auto bg-bg pb-20' : 'h-full overflow-auto bg-bg'}>
              {selected ? (
                <ResultDetail
                  key={selected.key}
                  row={selected}
                  run={run}
                  test={testOf(selected)}
                  projectId={project.id}
                  knowledge={d.knowledge}
                  runs={d.runs}
                  showRawActions={showRawActions}
                  setShowRawActions={setShowRawActions}
                  onRerun={() => rerun([selected])}
                  {...(browser ? { browser } : {})}
                  onBrowserChange={setBrowser}
                  onCopyBugReport={() => bugReports([selected], reportBrowser)}
                  onOverride={() => setDialog({ kind: 'override', row: selected })}
                  onKnownIssue={() => setDialog({ kind: 'knownIssue', rows: [selected] })}
                  onRemoveKnownIssue={() => {
                    if (!selected.result) return;
                    void removeKnownIssue([selected.result.id]).then(
                      () => {
                        data.retry();
                        showToast(`Known issue removed from ${selected.displayId}`);
                      },
                      (e: unknown) => showToast(`Couldn't remove the known issue. ${e instanceof Error ? e.message : 'Try again.'}`),
                    );
                  }}
                  onOpenVisual={(stepIndex) => setDialog({ kind: 'visual', row: selected, stepIndex, ...(browser ? { browser } : {}) })}
                  {...(selectedNewer ? { newer: selectedNewer } : {})}
                  {...(d.screenshots ? {} : { screenshotsMissing: true })}
                />
              ) : (
                <div className="flex h-full items-center justify-center p-8 text-text-muted">
                  <p>{requested ? 'This result is not part of this run.' : 'Select a result to see its details.'}</p>
                </div>
              )}
            </div>
          }
        />
      </div>

      {dialog?.kind === 'rerun' && <RunDialog testIds={dialog.testIds} presetEnvironmentId={run.environmentId} presetModel={dialog.model ?? run.model} presetType={run.manual && !dialog.model ? 'manual' : 'ai'} {...(run.manual ? { presetTestedOn: run.manual.testedOn } : {})} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'bugReport' && <BugReportDialog items={dialog.items} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'knownIssue' && (
        <KnownIssueDialog
          results={dialog.rows.flatMap((r) => (r.result ? [{ result: r.result, label: r.displayId }] : []))}
          onClose={() => setDialog(null)}
          onDone={(marked) => {
            setDialog(null);
            data.retry();
            showToast(`${marked.length === 1 ? dialog.rows[0]!.displayId : plural(marked.length, 'result')} marked as a known issue`);
          }}
        />
      )}
      {dialog?.kind === 'override' && dialog.row.result && (
        <OverrideDialog
          result={dialog.row.result}
          label={dialog.row.displayId}
          {...(() => {
            const n = newerOf(dialog.row);
            return n ? { newer: { label: runName(n.run), status: n.result.status } } : {};
          })()}
          syncs={Boolean(project.cloud)}
          onClose={() => setDialog(null)}
          onSaved={(r) => {
            setDialog(null);
            data.retry();
            showToast(`${dialog.row.displayId} overridden to ${statusLabels[r.status]}${project.cloud ? '. Shared with your team.' : ''}`);
          }}
        />
      )}
      {dialog?.kind === 'visual' && dialog.row.result && (
        <VisualCompare
          result={dialog.row.result}
          run={run}
          test={testOf(dialog.row)}
          displayId={dialog.row.displayId}
          stepIndex={dialog.stepIndex}
          {...(dialog.browser ? { browser: dialog.browser } : {})}
          onClose={() => setDialog(null)}
          onResultChange={() => data.retry()}
          onTestChange={() => data.retry()}
        />
      )}
      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}

/** One run fact with its icon (scope, environment, date, cost). */
function Meta({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </li>
  );
}
