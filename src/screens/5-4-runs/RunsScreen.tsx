import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Hand, History, ListChecks, Play, UserRound } from 'lucide-react';
import { listResults, listRunUploads, listRuns, listLibraryTests, resumeRun, subscribeRun } from '@/data/api';
import { RunUploadState } from '@/components/RunUploadState';
import type { ID, Result, Run } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/field';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { StatusCountsCompact } from '@/components/StatusCountChips';
import { RunDialog } from '@/components/RunDialog';
import { RunStateChip } from '@/components/RunStateChip';
import { errorText } from '@/components/StatusLine';
import { useAsync } from '@/app/hooks/useAsync';
import { useProject } from '@/app/projectContext';
import { to } from '@/app/routes';
import { formatCost, formatDuration, formatStarted } from '@/lib/format';
import { scopeWithCount } from '@/lib/runPlan';
import { countRunStatuses } from '@/lib/status';
import { isPulledRun, ranByLabel, ranByOptions, runName, runShortName } from '@/lib/syncRules';


/**
 * 5.4 Runs list (screens/06-runs.md). Counts come from the results (CLAUDE.md rule 5). D98: teammates' runs that came
 * with a sync are listed too, with Ran by and a filter; they have no number here (run numbers are per computer).
 */
export function RunsScreen() {
  const project = useProject();
  const navigate = useNavigate();
  const data = useAsync(
    async () => {
      const runs = await listRuns(project.id, { includeTeammates: true }); // D98: everyone's runs (BR-SYNC-11)
      const results = await Promise.all(runs.map(async (r) => [r.id, await listResults(r.id)] as const));
      const uploads = await listRunUploads(project.id); // D101: upload state of this computer's runs (connected project)
      return { runs, results: new Map(results), uploads };
    },
    [project.id],
  );
  const [newRun, setNewRun] = useState<string[] | null>(null);
  const [ranBy, setRanBy] = useState('all');
  const [error, setError] = useState<string | null>(null);

  // Live: running runs update their row from the run events (progress, duration, cost, results), without reloading the list.
  const [liveRuns, setLiveRuns] = useState<Map<ID, Run>>(new Map());
  const [liveResults, setLiveResults] = useState<Map<ID, Result[]>>(new Map());
  const runningKey = data.status === 'ready' ? data.data.runs.filter((r) => r.state === 'running').map((r) => r.id).join(',') : '';
  useEffect(() => {
    const offs = runningKey
      .split(',')
      .filter(Boolean)
      .map((id) =>
        subscribeRun(id, (e) => {
          if (e.kind === 'progress') setLiveRuns((m) => new Map(m).set(id, e.run));
          else if (e.kind === 'result') setLiveResults((m) => new Map(m).set(id, [...(m.get(id) ?? []), e.result]));
        }),
      );
    return () => offs.forEach((off) => off());
  }, [runningKey]);

  async function openNewRun() {
    try {
      setNewRun((await listLibraryTests(project.id)).map((t) => t.id)); // no selection → All tests (D56)
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h1">Runs</h1>
          <p className="text-text-muted">
            Every execution, with the exact test versions it used.{project.cloud ? ' Teammates’ runs arrive when you sync.' : ''}
          </p>
        </div>
        <Button variant="primary" icon={Play} onClick={() => void openNewRun()}>
          New run
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-failed-text">
          {error}
        </p>
      )}
      <div className="mt-5">
        {data.status === 'loading' && <LoadingState label="Loading runs…" />}
        {data.status === 'error' && <ErrorState title="Couldn't load runs" message={data.error.message} onRetry={data.retry} />}
        {data.status === 'ready' && data.data.runs.length === 0 && (
          <EmptyState
            icon={History}
            title="No runs yet"
            actions={
              <Link to={to.suites(project.id)} className={buttonClasses()}>
                <ListChecks aria-hidden="true" />
                Go to Suites
              </Link>
            }
          >
            Select tests in Suites to run them.
          </EmptyState>
        )}
        {data.status === 'ready' && data.data.runs.some(isPulledRun) && (
          <div className="mb-3 flex items-center gap-3">
            <FilterSelect label="Ran by" icon={UserRound} active={ranBy !== 'all'} value={ranBy} onChange={(e) => setRanBy(e.target.value)}>
              <option value="all">Everyone ({data.data.runs.length})</option>
              {ranByOptions(data.data.runs).map((o) => (
                <option key={o.label} value={o.label}>
                  {o.label} ({o.count})
                </option>
              ))}
            </FilterSelect>
          </div>
        )}
        {data.status === 'ready' && data.data.runs.length > 0 && (
          <Table dense className="[&_td]:px-3 [&_th]:px-3">
            <thead>
              <tr>
                <Th>Run</Th>
                <Th>Ran by</Th>
                <Th>Scope</Th>
                <Th>State</Th>
                <Th>Results</Th>
                <Th className="text-right">Cost</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.data.runs.filter((r) => ranBy === 'all' || ranByLabel(r) === ranBy).map((loaded) => {
                const run = liveRuns.get(loaded.id) ?? loaded;
                const base = data.data.results.get(run.id) ?? [];
                const seen = new Set(base.map((r) => r.id));
                const c = countRunStatuses(run.testIds, [...base, ...(liveResults.get(run.id) ?? []).filter((r) => !seen.has(r.id))]);
                return (
                  <Tr key={run.id}>
                    <Td className="whitespace-nowrap">
                      {isPulledRun(run) && !run.runCode ? (
                        <span className="text-text-muted" title="A teammate's run synced before run codes">
                          <span aria-hidden="true">–</span>
                          <span className="sr-only">No number (a teammate's run)</span>
                        </span>
                      ) : (
                        <Link to={to.run(project.id, run.id)} className="font-semibold tabular-nums text-accent hover:underline">
                          {runShortName(run)}
                        </Link>
                      )}
                      {/* When it started, and D113: which runs a person tested; under the run so the table fits (like QAI Cloud › Runs). */}
                      <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-label font-normal text-text-muted">
                        {formatStarted(run.startedAt)}
                        {run.manual && (
                          <>
                            <span aria-hidden="true">·</span>
                            <Hand aria-hidden="true" className="size-3.5" />
                            Manual
                          </>
                        )}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">{ranByLabel(run)}</Td>
                    {/* What ran, then where and how long, so the table fits a normal window. */}
                    <Td className="min-w-[11rem]">
                      {scopeWithCount(run.scopeLabel, run.progress.total)}
                      <span className="mt-0.5 block whitespace-nowrap text-label font-normal text-text-muted">
                        {run.environment.name} · <span className="tabular-nums">{formatDuration(run.durationMs ?? 0)}</span>
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <RunStateChip run={run} />
                      {/* D101: this computer's runs say when they haven't reached QAI Cloud yet; D121: Uploaded (the normal case) isn't repeated on every row, the run's header says it. */}
                      {project.cloud && data.data.uploads[run.id] && data.data.uploads[run.id] !== 'uploaded' && (
                        <span className="mt-1 block">
                          <RunUploadState state={data.data.uploads[run.id]!} />
                        </span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">
                      <StatusCountsCompact counts={{ ...c, not_run: 0 }} />
                    </Td>
                    <Td className="whitespace-nowrap text-right tabular-nums">{run.manual ? <span aria-label="No cost: manual run">–</span> : formatCost(run.cost)}</Td>
                    <Td className="text-right">
                      {run.state === 'running' && run.manual ? (
                        // D113: a manual run in progress: the tester carries on where they left off.
                        <Link to={to.run(project.id, run.id)} className={buttonClasses({ size: 'xs' })}>
                          <Hand aria-hidden="true" />
                          Continue<span className="sr-only"> testing run #{run.number}</span>
                        </Link>
                      ) : run.state === 'running' ? (
                        <Link to={to.run(project.id, run.id)} className={buttonClasses({ size: 'xs' })}>
                          <Eye aria-hidden="true" />
                          Watch<span className="sr-only"> {runName(run)}</span>
                        </Link>
                      ) : run.state === 'paused' || run.state === 'interrupted' ? (
                        <Button
                          size="xs"
                          icon={Play}
                          onClick={async () => {
                            try {
                              await resumeRun(run.id);
                              navigate(to.run(project.id, run.id));
                            } catch (e) {
                              setError(errorText(e));
                            }
                          }}
                        >
                          Resume<span className="sr-only"> {runName(run)}</span>
                        </Button>
                      ) : (
                        <Link to={to.run(project.id, run.id)} className={buttonClasses({ size: 'xs', variant: 'ghost' })}>
                          Open<span className="sr-only"> {runName(run)}</span>
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </div>
      {newRun && <RunDialog testIds={newRun} onClose={() => setNewRun(null)} />}
    </div>
  );
}
