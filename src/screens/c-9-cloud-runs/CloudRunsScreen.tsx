import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, ChevronRight, CircleStop, Coins, Globe, History, Layers, Server, UserRound, type LucideIcon } from 'lucide-react';
import { getCloudRun, getCloudTestHistory, listCloudRuns } from '@/data/api';
import type { Browser } from '@/data/types';
import { buttonClasses } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { FilterSelect } from '@/components/ui/field';
import { SplitPane } from '@/components/ui/split-pane';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { StatusCountsCompact } from '@/components/StatusCountChips';
import { StatusTiles } from '@/components/StatusTiles';
import { VisualCompare } from '@/components/VisualCompare';
import { ResultsList } from '@/screens/6-1-run-results/ResultsList';
import { ResultDetail } from '@/screens/6-1-run-results/ResultDetail';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { formatCost, formatDuration, formatStarted, plural } from '@/lib/format';
import { browserLabels } from '@/lib/labels';
import { browserEvidence, buildResultRows, NO_RESULT_FILTERS, shownRows, withStatus, type ResultFilterState } from '@/lib/resultRules';
import { scopeWithCount } from '@/lib/runPlan';
import { countByStatus } from '@/lib/status';
import { cloudRunState, runName, runShortName } from '@/lib/syncRules';
import { useCloudProject } from '../c-2-cloud-suites/cloudContext';

const RAW_ACTIONS_KEY = 'qai.results.showRawActions';
function readFlag(): boolean {
  try {
    return globalThis.localStorage?.getItem(RAW_ACTIONS_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * C.9 QAI Cloud › project › Runs (D98, docs/16-cloud.md): every run the team synced, newest first, named by when and who
 * (run numbers are per computer, BR-SYNC-11). Read-only; runs start in QAI Desktop.
 */
export function CloudRunsScreen() {
  const { view } = useCloudProject();
  const data = useAsync(() => listCloudRuns(view.project.id), [view.project.id]);
  const [ranBy, setRanBy] = useState('all');

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-h2">Runs</h2>
          <Chip>Read-only</Chip>
        </div>
        <p className="text-text-muted">Every run the team synced, with its full results. Runs start in QAI Desktop.</p>
      </div>
      {data.status === 'loading' && <LoadingState label="Loading runs…" />}
      {data.status === 'error' && <ErrorState title="Couldn't load runs" message={data.error.message} onRetry={data.retry} />}
      {data.status === 'ready' && data.data.length === 0 && (
        <EmptyState icon={History} title="No runs synced yet">
          Runs appear here as soon as someone starts one in QAI Desktop in a connected project.
        </EmptyState>
      )}
      {data.status === 'ready' && data.data.length > 0 && (
        <>
          <div className="flex items-center gap-3">
            <FilterSelect label="Ran by" icon={UserRound} active={ranBy !== 'all'} value={ranBy} onChange={(e) => setRanBy(e.target.value)}>
              <option value="all">Everyone ({data.data.length})</option>
              {[...new Set(data.data.map((r) => r.run.ranBy ?? 'Someone'))].sort().map((name) => (
                <option key={name} value={name}>
                  {name} ({data.data.filter((r) => (r.run.ranBy ?? 'Someone') === name).length})
                </option>
              ))}
            </FilterSelect>
          </div>
          <div className="overflow-x-auto">
            <Table dense className="[&_td]:px-3 [&_th]:px-3">
              <thead>
                <tr>
                  <Th>Run</Th>
                  <Th>Ran by</Th>
                  <Th>Scope</Th>
                  <Th>Browsers</Th>
                  <Th>Results</Th>
                  <Th className="text-right">Cost</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {data.data
                  .filter((r) => ranBy === 'all' || (r.run.ranBy ?? 'Someone') === ranBy)
                  .map(({ run, counts }) => (
                    <Tr key={run.id}>
                      <Td className="whitespace-nowrap">
                        <Link to={to.cloudRun(view.project.id, run.id)} className="font-semibold text-accent hover:underline">
                          {runShortName(run)}
                        </Link>
                        <span className="block text-label font-normal text-text-muted">{formatStarted(run.startedAt)}</span>
                      </Td>
                      <Td className="whitespace-nowrap">{run.ranBy ?? 'Someone'}</Td>
                      {/* What ran, then where and how long (as in QAI Desktop › Runs), so the table fits without scrolling. */}
                      <Td className="min-w-[11rem]">
                        {scopeWithCount(run.scopeLabel, run.progress.total)}
                        <span className="mt-0.5 block whitespace-nowrap text-label font-normal text-text-muted">
                          {run.environment.name} · <span className="tabular-nums">{formatDuration(run.durationMs ?? 0)}</span>
                        </span>
                      </Td>
                      <Td className="whitespace-nowrap">{run.manual ? `Manual · ${run.manual.testedOn}` : run.browsers.map((b) => browserLabels[b]).join(', ')}</Td>
                      <Td className="whitespace-nowrap">
                        <StatusCountsCompact counts={{ ...counts, not_run: 0 }} />
                        {(() => {
                          // D101: a run still going (or that stopped reporting) says so.
                          const st = cloudRunState(run, Date.now());
                          return st ? <span className={`block text-label font-normal ${st.tone === 'running' ? 'text-accent' : 'text-cc-text'}`}>{st.text}</span> : null;
                        })()}
                      </Td>
                      <Td className="whitespace-nowrap text-right tabular-nums">{run.manual ? '–' : formatCost(run.cost)}</Td>
                      <Td className="text-right">
                        <Link to={to.cloudRun(view.project.id, run.id)} className={buttonClasses({ size: 'xs' })}>
                          Open<span className="sr-only"> {runName(run)}</span>
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      </Td>
                    </Tr>
                  ))}
              </tbody>
            </Table>
          </div>
          <p className="text-label font-normal text-text-muted">{plural(data.data.length, 'run')}</p>
        </>
      )}
    </div>
  );
}

type VisualDialog = { key: string; stepIndex: number; browser?: Browser } | null;

/**
 * C.9 a run's results in QAI Cloud (D98): the same Run results as QAI Desktop (status tiles, filters, steps and evidence,
 * Technical), read-only: no Re-run, Override, Known issue, Edit test or bug report. Open test goes to QAI Cloud › Suites.
 */
export function CloudRunScreen() {
  const { view } = useCloudProject();
  const { runId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const data = useAsync(() => getCloudRun(view.project.id, runId), [view.project.id, runId]);
  const [filters, setFilters] = useState<ResultFilterState>(NO_RESULT_FILTERS);
  const [showRawActions, setShowRawActionsState] = useState(readFlag);
  const [visual, setVisual] = useState<VisualDialog>(null);
  const setShowRawActions = (on: boolean) => {
    setShowRawActionsState(on);
    try {
      globalThis.localStorage?.setItem(RAW_ACTIONS_KEY, String(on));
    } catch {
      // storage unavailable: the choice lasts for this screen only
    }
  };
  const rows = useMemo(() => (data.status === 'ready' ? buildResultRows(data.data.run, data.data.results, data.data.tests, data.data.suites) : []), [data]);
  const shown = useMemo(() => shownRows(rows, filters), [rows, filters]);
  const counts = useMemo(() => countByStatus(rows), [rows]);
  const visualRow = visual ? rows.find((r) => r.key === visual.key) : undefined;
  const history = useAsync(async () => (visualRow?.result ? getCloudTestHistory(view.project.id, visualRow.testId) : null), [view.project.id, visualRow?.testId]);

  if (data.status === 'loading') return <LoadingState label="Loading the run…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't open this run" message={data.error.message} onRetry={data.retry} />;
  const d = data.data;
  const run = d.run;
  const requested = params.get('result');
  const selectedKey = requested ?? shown[0]?.key ?? null;
  const selected = selectedKey ? rows.find((r) => r.key === selectedKey) : undefined;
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
  const testOf = (testId: string) => d.tests.find((t) => t.id === testId) ?? null;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-col gap-4 border-b border-border bg-surface px-6 pb-4 pt-4">
        <nav aria-label="Run" className="flex items-center gap-1 text-label font-normal text-text-muted">
          <Link to={to.cloudRuns(view.project.id)} className="rounded-control hover:text-text hover:underline">
            Runs
          </Link>
          <ChevronRight aria-hidden="true" className="size-3.5" />
          <span aria-current="page">{runName(run)}</span>
        </nav>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h2">
              {runName(run)} · {plural(rows.length, 'test')}
            </h2>
            <Chip>Read-only</Chip>
            {(() => {
              const st = cloudRunState(run, Date.now());
              return st ? <Chip tone={st.tone === 'running' ? 'info' : 'cc'}>{st.text}</Chip> : null;
            })()}
          </div>
          <ul aria-label="Run details" className="flex flex-wrap gap-x-5 gap-y-1 text-text-muted">
            <Meta icon={UserRound}>Ran by {run.ranBy ?? 'someone'}</Meta>
            <Meta icon={Layers}>{run.scopeLabel}</Meta>
            <Meta icon={Server}>{run.environment.name}</Meta>
            <Meta icon={Globe}>{run.manual ? `Tested manually on ${run.manual.testedOn}` : run.browsers.map((b) => browserLabels[b]).join(' · ')}</Meta>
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
      <div className="min-h-[32rem] flex-1">
        <SplitPane
          label="Resize results list"
          defaultLeft={440}
          left={
            <ResultsList
              rows={rows}
              shown={shown}
              filters={filters}
              setFilters={setFilters}
              selection={new Set()}
              setSelection={() => {}}
              selectedKey={selectedKey}
              rowLink={(key) => to.cloudRun(view.project.id, run.id, key)}
              models={[]}
            />
          }
          right={
            <div className="h-full overflow-auto bg-bg">
              {selected ? (
                <ResultDetail
                  onRemoveKnownIssue={() => undefined}
                  key={selected.key}
                  row={selected}
                  run={run}
                  test={testOf(selected.testId)}
                  projectId={view.project.id}
                  knowledge={d.knowledge}
                  runs={d.runs}
                  showRawActions={showRawActions}
                  setShowRawActions={setShowRawActions}
                  onRerun={() => {}}
                  {...(browser ? { browser } : {})}
                  onBrowserChange={setBrowser}
                  onCopyBugReport={() => {}}
                  onOverride={() => {}}
                  onKnownIssue={() => {}}
                  onOpenVisual={(stepIndex) => setVisual({ key: selected.key, stepIndex, ...(browser ? { browser } : {}) })}
                  readOnly
                  testHref={(testId, tab) => to.cloudTest(view.project.id, testId, tab)}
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
      {visual && visualRow?.result && history.status === 'ready' && history.data && (
        <VisualCompare
          readOnly
          history={{ results: history.data, runs: d.runs }}
          result={visualRow.result}
          run={run}
          test={null}
          displayId={visualRow.displayId}
          stepIndex={visual.stepIndex}
          {...(visual.browser ? { browser: visual.browser } : {})}
          onClose={() => setVisual(null)}
          onResultChange={() => {}}
          onTestChange={() => {}}
        />
      )}
    </div>
  );
}

/** One run fact with its icon (who, scope, environment, date, cost). */
function Meta({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </li>
  );
}
