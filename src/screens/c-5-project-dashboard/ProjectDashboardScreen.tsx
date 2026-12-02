import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleX, Clock, History, Library, Percent, TriangleAlert } from 'lucide-react';
import { getProjectDashboard } from '@/data/api';
import { Chip } from '@/components/ui/chip';
import { FilterSelect } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { StatusIcon } from '@/components/StatusIcon';
import { SuiteStatusBars } from '@/components/StatusCharts';
import { ActivityList, DashCard, DashNote, KpiTile, PassRateTrend } from '@/components/DashboardViews';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import {
  ATTENTION_KINDS,
  STALE_DAYS,
  TREND_WEEKS,
  attentionEmpty,
  attentionLabels,
  attentionList,
  freshnessText,
  mixedEnvironmentsNote,
  staleSuiteText,
  statusWithReason,
  type AttentionKind,
} from '@/lib/dashboardRules';
import { formatPassRate, formatStarted, plural } from '@/lib/format';
import { useCloudProject } from '../c-2-cloud-suites/cloudContext';

/**
 * C.5 QAI Cloud › project › Dashboard (D93, 16-cloud.md § Dashboard): for a team lead. Built only from what the team
 * pushed: each suite's latest revision and the pushed results (BR-DASH-01). Environment filter in the address (?env=).
 */
export function ProjectDashboardScreen() {
  const { view } = useCloudProject();
  const [search, setSearch] = useSearchParams();
  const wanted = search.get('env');
  const data = useAsync(() => getProjectDashboard(view.project.id, { environment: wanted }), [view.project.id, wanted], { keepPrevious: true });
  // Needs attention opens on the first group that has tests, until the person picks one.
  const [chosen, setChosen] = useState<AttentionKind | null>(null);

  if (data.status === 'loading') return <LoadingState label="Loading the dashboard…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load the dashboard" message={data.error.message} onRetry={data.retry} />;
  const d = data.data;
  const now = new Date(d.at);
  const s = d.summary;

  if (d.suites.length === 0) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <EmptyState icon={Library} title="Nothing synced yet">
          The dashboard fills in once an Admin or Editor connects a local project to this cloud project in QAI Desktop and syncs results.
        </EmptyState>
      </div>
    );
  }

  const kind = chosen ?? ATTENTION_KINDS.find((k) => attentionList(d.rows, k).length > 0) ?? 'failed';
  const jump = (k: AttentionKind) => {
    setChosen(k);
    document.getElementById('needs-attention')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const list = attentionList(d.rows, kind);
  const mixed = d.environment === null ? mixedEnvironmentsNote(d.environments) : null;
  const suiteName = (id: string) => d.suites.find((x) => x.suiteId === id)?.name ?? '';

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-h2">Dashboard</h2>
          <p className="text-text-muted">{freshnessText(s.latest, now)}</p>
        </div>
        <FilterSelect
          label="Environment"
          value={d.environment ?? ''}
          active={d.environment !== null}
          onChange={(e) => setSearch(e.target.value ? { env: e.target.value } : {}, { replace: true })}
          disabled={d.environments.length === 0}
        >
          <option value="">All environments</option>
          {d.environments.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </FilterSelect>
      </div>
      {mixed && <DashNote>{mixed}</DashNote>}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        <KpiTile label="Pass rate" icon={Percent} value={formatPassRate(s.passRate)} sub={`${s.counts.passed} passed · ${s.counts.failed} failed`} />
        <KpiTile
          label="Failed"
          icon={CircleX}
          tone="failed"
          value={s.failedNotKnown}
          sub={s.failedKnown ? `+ ${plural(s.failedKnown, 'known issue')}` : 'No known issues failing'}
          onClick={() => jump('failed')}
        />
        <KpiTile label="Couldn't complete" icon={TriangleAlert} tone="cc" value={s.counts.couldnt_complete} sub="Not a product failure" onClick={() => jump('couldnt_complete')} />
        <KpiTile
          label="Not tested in 14 days"
          icon={Clock}
          value={s.stale + s.notRun}
          sub={`of ${s.tests} · ${s.stale} stale · ${s.notRun} never run`}
          onClick={() => document.getElementById('not-tested')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        />
        <KpiTile
          label="Tests run in the last 7 days"
          icon={History}
          value={d.recent.tests}
          sub={d.recent.runs ? `of ${s.tests} · ${plural(d.recent.runs, 'run')}` : `of ${s.tests} · no runs`}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <DashCard title="Pass rate by week" description={`Last ${TREND_WEEKS} weeks. Each test counts once a week: its newest result that week.`}>
          <PassRateTrend weeks={d.trend} />
        </DashCard>
        <DashCard title="Status by suite" description="Latest status of each test. Not run is not drawn.">
          <SuiteStatusBars rows={d.suites.map((x) => ({ suite: null, name: x.name, testIds: x.testIds, counts: x.counts }))} />
        </DashCard>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DashCard id="needs-attention" title="Needs attention" description="Newest result first. Open a test to see its History.">
          <SegmentedControl
            label="Show"
            value={kind}
            onChange={setChosen}
            className="max-w-full flex-wrap"
            options={ATTENTION_KINDS.map((k) => ({ value: k, label: `${attentionLabels[k]} ${attentionList(d.rows, k).length}` }))}
          />
          {list.length === 0 ? (
            <p className="rounded-control border border-dashed border-border px-4 py-6 text-center text-text-muted">{attentionEmpty[kind]}</p>
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <Table dense>
                <thead>
                  <tr>
                    <Th className="pl-5">Test</Th>
                    <Th>Latest result</Th>
                    <Th className="pr-5">Ran</Th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <Tr key={r.test.id}>
                      <Td className="pl-5">
                        <div className="flex min-w-0 items-start gap-2">
                          <StatusIcon status={r.status} className="mt-0.5" />
                          <div className="min-w-0">
                            <Link to={to.cloudTest(view.project.id, r.test.id, 'history')} className="rounded-control hover:underline">
                              <span className="mr-2 font-mono text-label font-normal text-text-muted">{r.test.testId}</span>
                              {r.test.title}
                            </Link>
                            <div className="text-label font-normal text-text-muted">{suiteName(r.test.suiteId)}</div>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{statusWithReason(r)}</span>
                          {r.knownIssue && <Chip tone="cc">Known issue</Chip>}
                          {r.overridden && <Chip>Overridden</Chip>}
                          {r.olderVersion && <Chip tone="outline">{`Ran v${r.olderVersion.ran} · now v${r.olderVersion.now}`}</Chip>}
                          {r.stale && <Chip tone="outline">Stale</Chip>}
                        </div>
                      </Td>
                      <Td className="whitespace-nowrap pr-5 text-text-muted">
                        {r.lastAt ? [formatStarted(r.lastAt, now), r.ranBy, r.environment].filter(Boolean).join(' · ') : 'Not run'}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </DashCard>

        <div className="flex min-w-0 flex-col gap-5">
          <DashCard id="not-tested" title="Not tested recently" description={`No result in ${STALE_DAYS} days, or never run.`}>
            {d.stale.length === 0 ? (
              <p className="text-text-muted">Every test has a result from the last {STALE_DAYS} days.</p>
            ) : (
              <ul className="flex flex-col">
                {d.stale.map((x) => (
                  <li key={x.suiteId} className="border-b border-border py-2 last:border-b-0">
                    <span className="block font-medium">{x.name}</span>
                    <span className="block text-label font-normal text-text-muted">{staleSuiteText(x, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </DashCard>
          <DashCard title="Recent activity">
            <ActivityList items={d.activity} now={now} />
          </DashCard>
        </div>
      </div>

      <p className="text-label font-normal text-text-muted">
        Built from what the team synced. Results not synced yet and runs still in progress stay on each person's computer.
      </p>
    </div>
  );
}
