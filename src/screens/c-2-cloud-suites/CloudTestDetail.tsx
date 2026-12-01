import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Eye, FileText, Folder, History, Table2, Tag } from 'lucide-react';
import { getCloudTestHistory } from '@/data/api';
import type { Result, Run, SyncedTest } from '@/data/types';
import { Chip } from '@/components/ui/chip';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { BrowserMarks, ReasonChip, StatusChip } from '@/components/StatusViews';
import { statusIcons } from '@/components/StatusIcon';
import { ScreenshotPlaceholder, VisualMarkBadge } from '@/components/Screenshot';
import { VisualCompare } from '@/components/VisualCompare';
import { TestDataView, TestDefinitionView } from '@/components/SuiteContentViews';
import { useAsync } from '@/app/hooks/useAsync';
import { to, type TestTab } from '@/app/routes';
import { formatClock, formatDate } from '@/lib/format';
import { browserLabels, browserShortLabels, modeLabels, sourceLabels, statusLabels } from '@/lib/labels';
import { browserEvidence, resultKnownIssue, visualMark, visualResultText } from '@/lib/resultRules';
import { latestComparison } from '@/lib/suiteRules';
import { cn } from '@/lib/utils';
import { useCloudProject } from './cloudContext';

const runWhen = (run: Run) => `${formatDate(run.startedAt)}, ${formatClock(run.startedAt)}`;

/**
 * C.2 QAI Cloud › test detail (16-cloud.md): the same tabs as QAI Desktop (Definition · Test data · Visual check ·
 * History), all read-only. Runs are named by who ran them and when; a run's When opens it in Runs (D98).
 */
export function CloudTestDetail() {
  const { view } = useCloudProject();
  const { testId = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const test = view.tests.find((t) => t.id === testId);
  const history = useAsync(() => getCloudTestHistory(view.project.id, testId), [view.project.id, testId]);
  const tab = (search.get('tab') as TestTab | null) ?? 'definition';
  if (!test) return <p className="p-8 text-text-muted">This test case is not in any suite in the cloud now.</p>;
  const suite = view.suites.find((s) => s.suiteId === test.suiteId);
  const latest = view.latest[test.id];
  const latestRun = latest ? view.runs.find((r) => r.id === latest.runId) : undefined;
  const status = latest?.status ?? 'not_run';
  const Icon = statusIcons[status].Icon;
  const tabs: { id: TestTab; label: string; icon: typeof FileText }[] = [
    { id: 'definition', label: 'Definition', icon: FileText },
    { id: 'test-data', label: 'Test data', icon: Table2 },
    { id: 'visual-check', label: 'Visual check', icon: Eye },
    { id: 'history', label: 'History', icon: History },
  ];

  return (
    <div className="flex flex-col gap-4 p-6">
      <div>
        <p className="flex items-center gap-1.5 text-label font-normal text-text-muted">
          <Folder aria-hidden="true" className="size-4" />
          {suite?.name} · Changed in Sync #{suite?.sync}
        </p>
        <h2 className="mt-1 text-h2">
          <span className="font-mono text-[17px] font-medium text-text-muted">{test.testId}</span> {test.title}
        </h2>
        <p className="mt-2 flex flex-wrap gap-1.5">
          <Chip icon={Tag}>v{test.version}</Chip>
          <Chip>{sourceLabels[test.source]}</Chip>
          {(() => {
            const known = resultKnownIssue(view.latest[test.id]); // D116: from the latest result
            return known ? <Chip tone="cc">Known issue{known.ticketRef ? ` · ${known.ticketRef}` : ''}</Chip> : null;
          })()}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-border bg-surface px-4 py-3">
        <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-control', statusIcons[status].className)}>
          <Icon aria-hidden="true" className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label text-text-muted">Latest result</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">{statusLabels[status]}</span>
            {latest?.reason && <ReasonChip reason={latest.reason} />}
            <span className="text-text-muted">
              ·{' '}
              {latest && latestRun
                ? `Ran by ${latestRun.ranBy ?? 'a teammate'} · ${latestRun.environment.name} · ${latest.perBrowser.map((b) => browserLabels[b.browser]).join(', ')} · ${runWhen(latestRun)}`
                : 'This test hasn’t run yet.'}
            </span>
          </p>
        </div>
      </div>

      <div>
        <Tabs label="Test details" idPrefix="cloud-test" tabs={tabs} value={tab} onChange={(id) => setSearch({ tab: id }, { replace: true })} />
        <TabPanel idPrefix="cloud-test" id={tab}>
          {tab === 'definition' && <TestDefinitionView test={test} knowledgeName={(id) => view.knowledgeNames[id]} />}
          {tab === 'test-data' && <TestDataView testData={test.testData} />}
          {tab === 'visual-check' &&
            (history.status === 'ready' ? <CloudVisualCheck test={test} results={history.data} runs={view.runs} /> : <HistoryState h={history} />)}
          {tab === 'history' && (history.status === 'ready' ? <CloudHistory results={history.data} runs={view.runs} version={test.version} cloudProjectId={view.project.id} /> : <HistoryState h={history} />)}
        </TabPanel>
      </div>
    </div>
  );
}

function HistoryState({ h }: { h: { status: string; error?: Error; retry: () => void } }) {
  if (h.status === 'error') return <ErrorState title="Couldn't load the results" message={h.error?.message} onRetry={h.retry} />;
  return <LoadingState label="Loading results…" />;
}

/** Visual check, read-only: settings, ignore areas, the latest comparison with its screenshots and the viewer (no actions). */
function CloudVisualCheck({ test, results, runs }: { test: SyncedTest; results: Result[]; runs: Run[] }) {
  const [compare, setCompare] = useState<number | null>(null);
  const comparison = latestComparison(results, runs);
  const evidence = comparison ? browserEvidence(comparison.result) : null;
  const steps = evidence?.steps ?? [];
  return (
    <div className="flex flex-col gap-4">
      <p>{test.visual.excluded ? 'This test is excluded from visual comparison.' : 'This test is compared on script replays.'}</p>
      <section>
        <h3 className="text-label text-text-muted">Ignore areas</h3>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {test.visual.ignoreAreas.length === 0 ? (
            <span className="text-text-muted">None</span>
          ) : (
            test.visual.ignoreAreas.map((a) => (
              <Chip key={a.id}>
                {a.label} · step {a.stepIndex}
                {a.rect ? '' : ' · not drawn yet'}
              </Chip>
            ))
          )}
        </div>
      </section>
      <section className="rounded-card border border-border bg-surface">
        {!comparison ? (
          <p className="p-4 text-text-muted">No comparison yet: screenshots are compared on script replays.</p>
        ) : (
          <>
            <h3 className="p-4 font-semibold">
              Latest comparison: {comparison.run.ranBy ?? 'Teammate'} · {runWhen(comparison.run)}
              {comparison.previousRun && <span className="font-normal text-text-muted"> vs {runWhen(comparison.previousRun)}</span>} · {comparison.run.environment.name}
              {evidence ? ` · ${browserLabels[evidence.browser]}` : ''}
            </h3>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-y border-border text-label text-text-muted">
                  <th scope="col" className="px-4 py-2">Step</th>
                  <th scope="col" className="px-4 py-2">Result</th>
                  <th scope="col" className="px-4 py-2 text-right">Screenshot</th>
                </tr>
              </thead>
              <tbody>
                {steps.map((st) => {
                  const r = visualResultText(st);
                  const mark = visualMark(st);
                  return (
                    <tr key={st.index} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-2">
                        {st.index}. {st.text}
                      </td>
                      <td className="px-4 py-2">
                        <Chip tone={r.tone}>{r.text}</Chip>
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex justify-end">
                          {st.screenshotId ? (
                            <ScreenshotPlaceholder size="thumb" caption={`Screenshot of step ${st.index}`} openLabel={`Open screenshot of step ${st.index}, ${r.text}`} onOpen={() => setCompare(st.index)}>
                              {mark && <VisualMarkBadge mark={mark} size="thumb" />}
                            </ScreenshotPlaceholder>
                          ) : (
                            <span className="inline-flex aspect-video w-20 items-center justify-center rounded-control border border-dashed border-border text-label text-text-muted">
                              <span className="sr-only">No screenshot</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </section>
      {compare !== null && comparison && (
        <VisualCompare readOnly history={{ results, runs }} result={comparison.result} run={comparison.run} test={null} displayId={test.testId} stepIndex={compare} onClose={() => setCompare(null)} />
      )}
    </div>
  );
}

/** History, read-only: who ran it and when, environment, version, mode, browsers, result. */
function CloudHistory({ results, runs, version, cloudProjectId }: { results: Result[]; runs: Run[]; version: number; cloudProjectId: string }) {
  if (results.length === 0) return <p className="rounded-card border border-dashed border-border bg-surface p-6 text-center text-text-muted">No results for this test yet.</p>;
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full text-left text-dense">
        <thead>
          <tr className="border-b border-border text-label text-text-muted">
            {['Ran by', 'When', 'Environment', 'Version', 'Mode', 'Browser(s)', 'Result'].map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-4 py-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {results.map((r) => {
            const run = runs.find((x) => x.id === r.runId);
            return (
              <tr key={r.id} className="border-b border-border align-top last:border-b-0">
                <td className="whitespace-nowrap px-4 py-2">{run?.ranBy ?? '—'}</td>
                <td className="whitespace-nowrap px-4 py-2">
                  {run ? (
                    <Link to={to.cloudRun(cloudProjectId, run.id, r.id)} className="text-accent underline underline-offset-2">
                      {runWhen(run)}
                    </Link>
                  ) : (
                    ''
                  )}
                </td>
                <td className="px-4 py-2">{run?.environment.name}</td>
                <td className="whitespace-nowrap px-4 py-2">
                  v{r.testVersion}
                  {r.testVersion < version && <Chip className="ml-1">old version</Chip>}
                </td>
                <td className="px-4 py-2">{modeLabels[r.mode]}</td>
                <td className="px-4 py-2">
                  <BrowserMarks marks={r.perBrowser.map((b) => ({ key: b.browser, status: b.status, label: browserShortLabels[b.browser] }))} />
                </td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap gap-1">
                    <StatusChip status={r.status} />
                    {r.reason && <ReasonChip reason={r.reason} />}
                    {r.overrides?.length ? <Chip tone="info">Overridden</Chip> : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-border px-4 py-2 text-label font-normal text-text-muted">Run details (steps, logs, actions) stay on the computer that ran them.</p>
    </div>
  );
}
