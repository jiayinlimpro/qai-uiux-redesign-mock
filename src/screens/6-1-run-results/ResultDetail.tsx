import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bug, Code, Ellipsis, Folder, ListChecks, Pencil, RotateCcw, ShieldCheck } from 'lucide-react';
import type { Browser, KnowledgeItem, Result, ResultOverride, Run, TestCase } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { BrowserChip, ModeChip, ReasonChip, StatusChip } from '@/components/StatusViews';
import { to } from '@/app/routes';
import { formatDate } from '@/lib/format';
import { canOverride, failureHeadline, hasBugReport, latestOverride, resultKnownIssue, versionLine, type ResultRow } from '@/lib/resultRules';
import { Menu } from '@/components/ui/menu';
import { LibraryLink } from '@/components/LibraryLockedNote';
import { runName } from '@/lib/syncRules';
import { OverrideCard, ProofViewer } from './OverrideCard';
import { StepsEvidence } from './StepsEvidence';
import { ManualEvidence } from './ManualEvidence';
import { TechnicalTab } from './TechnicalTab';

type DetailTab = 'steps' | 'technical';

/**
 * 6.1 right: result detail (screens/07-results.md). Suite · "<ID> · <title>" · chips · version line with Open test /
 * View test history · Re-run (primary) · Copy bug report · Edit test · Override · override card (D99) · tabs.
 * `readOnly` (QAI Cloud): no actions; Open test and View test history go to `testHref`. A teammate's run on this computer
 * has every action: an override of it reaches the team with the next sync (D99, BR-SYNC-19).
 */
export function ResultDetail({
  row,
  run,
  test,
  projectId,
  knowledge,
  runs,
  browser,
  onBrowserChange,
  showRawActions,
  setShowRawActions,
  onRerun,
  onCopyBugReport,
  onOverride,
  onKnownIssue,
  onOpenVisual,
  readOnly,
  testHref,
  newer,
  screenshotsMissing,
}: {
  row: ResultRow;
  run: Run;
  test: TestCase | null;
  projectId: string;
  knowledge: KnowledgeItem[];
  runs: Run[];
  /** The selected browser of a multi-browser result (D86). */
  browser?: Browser;
  onBrowserChange: (browser: Browser) => void;
  showRawActions: boolean;
  setShowRawActions: (on: boolean) => void;
  onRerun: () => void;
  onCopyBugReport: () => void;
  onOverride: () => void;
  onKnownIssue: () => void;
  onOpenVisual: (stepIndex: number) => void;
  readOnly?: boolean;
  /** Where Open test / View test history go (QAI Cloud); default the desktop's Suites. */
  testHref?: (testId: string, tab?: 'history') => string;
  /** D99: the test's newer result (BR-SYNC-10), when this one is not the latest. */
  newer?: { result: Result; run: Run };
  /** D108: a teammate's run opened offline before its screenshots were downloaded. */
  screenshotsMissing?: boolean;
}) {
  const [tab, setTab] = useState<DetailTab>('steps');
  const [proof, setProof] = useState<ResultOverride | null>(null);
  const r = row.result;
  const multi = (r?.perBrowser.length ?? 0) > 1;
  const idPrefix = `result-${row.key}`;
  // D62: every override is kept; the newest applies (D99: shown in the override card).
  const latest = r ? latestOverride(r) : undefined;
  // D79: Copy bug report sits in the failure card, next to the recommendation; the header keeps it only without a card.
  const all = Boolean(readOnly);
  // BR-SYNC-11: a teammate's run (or any run in QAI Cloud) is named by when and who, not by a number from another computer.
  const runLabel = runName(run);
  const bugReport = !all && Boolean(r && hasBugReport(r));
  const testLink = testHref ?? ((id: string, tab?: 'history') => to.suiteTest(projectId, id, tab));
  // D113: a manual result's card carries Copy bug report too.
  const failureCard = Boolean(r && r.failure && failureHeadline(r));

  return (
    <div className="flex flex-col gap-4 px-6 pb-8 pt-5">
      {/* First line: where the test lives, and the actions (primary last, D79). The title gets the full width below. */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="inline-flex items-center gap-1.5 text-label font-normal text-text-muted">
            {row.suiteName && <Folder aria-hidden="true" className="size-3.5" />}
            {row.suiteName || (row.deleted ? 'Deleted test' : '')}
          </p>
          <div className="flex flex-wrap gap-2">
            {bugReport && !failureCard && (
              <Button icon={Bug} onClick={onCopyBugReport}>
                Copy bug report
              </Button>
            )}
            {test && !all && (
              <LibraryLink to={to.editTest(projectId, test.id, r?.id)} className={buttonClasses()}>
                <Pencil aria-hidden="true" />
                Edit test
              </LibraryLink>
            )}
            {r && canOverride(r) && !all && (
              <Button icon={ShieldCheck} onClick={onOverride}>
                Override
              </Button>
            )}
            {test && !all && (
              <Menu
                label={<Ellipsis aria-hidden="true" />}
                iconOnly
                size="md"
                accessibleLabel={`More actions for ${row.displayId}`}
                variant="secondary"
                items={[{ label: test.knownIssue ? 'Update known issue' : 'Mark known issue', onSelect: onKnownIssue }]}
              />
            )}
            {!all && (
              <Button variant="primary" icon={RotateCcw} onClick={onRerun} disabled={!test} title={test ? undefined : 'The test was deleted'}>
                Re-run
              </Button>
            )}
          </div>
        </div>
        <h2 className="text-h2">
          <span className="font-mono text-[17px] font-medium text-text-muted">{row.displayId}</span> <span className="sr-only">· </span>
          {row.title}
          {row.deleted && <span className="ml-2 text-base font-normal text-text-muted">(deleted)</span>}
        </h2>
        <p className="flex flex-wrap items-center gap-1.5">
          <StatusChip status={row.status} />
          {latest && (
            <Chip tone="info" icon={ShieldCheck}>
              Overridden
            </Chip>
          )}
          {r?.reason && <ReasonChip reason={r.reason} />}
          {r && <ModeChip mode={r.mode} />}
          {r && r.perBrowser.map((b) => <BrowserChip key={b.browser} browser={b.browser} status={multi ? b.status : undefined} />)}
          {r?.aiVerdict.confidence === 'low' && <Chip tone="cc">Low confidence</Chip>}
          {r?.flags.scriptReRecorded && <Chip tone="info">Script re-recorded</Chip>}
          {(() => {
            // D109, D112: only the mark saved on this result (when it ran, or marked from it).
            const known = resultKnownIssue(r);
            return known ? <Chip tone="cc">Known issue{known.ticketRef ? ` · ${known.ticketRef}` : ''}</Chip> : null;
          })()}
        </p>
        <p className="text-dense text-text-muted">
          {r ? versionLine(r.testVersion, test?.version ?? null) : `${run.manual ? 'Not tested' : 'Not run'} in ${runLabel}`}
          {test && (
            <>
              {' · '}
              <Link to={testLink(test.id)} className="text-accent underline underline-offset-2">
                Open test
              </Link>
              {' · '}
              <Link to={testLink(test.id, 'history')} className="text-accent underline underline-offset-2">
                View test history
              </Link>
            </>
          )}
        </p>
        {row.note && <p className="text-dense text-text-muted">Note: {row.note}</p>}
      </div>

      {r?.flags.worthALook && (
        <div role="note" className="rounded-card border border-accent-soft bg-accent-soft px-4 py-2 text-accent-soft-text">
          Worth a look: {r.flags.worthALook}
        </div>
      )}
      {r && latest && (
        <OverrideCard
          result={r}
          idPrefix={idPrefix}
          {...(newer ? { newer: { label: runName(newer.run), status: newer.result.status, ...(all ? {} : { href: to.run(projectId, newer.run.id, newer.result.id) }) } } : {})}
          onOpenProof={setProof}
        />
      )}
      {(() => {
        // D112: the same saved mark as the chip, never the test's current one.
        const known = resultKnownIssue(r);
        return known ? (
          <p className="text-text-muted">
            Known issue{known.note ? `: ${known.note}` : ''}
            {known.by ? ` · marked by ${known.by} · ${formatDate(known.markedAt)}` : ` · ${formatDate(known.markedAt)}`}
          </p>
        ) : null;
      })()}

      {!r ? (
        <p className="rounded-card border border-border bg-surface p-4 text-text-muted">
          {run.manual ? `This test was not tested in ${runLabel}.${all ? '' : ' Select it and use Re-run to test it.'}` : `This test did not run in ${runLabel}, so there is no evidence.${all ? '' : ' Select it and use Re-run to run it.'}`}
        </p>
      ) : r.mode === 'manual' ? (
        <ManualEvidence result={r} run={run} test={test} onCopyBugReport={bugReport ? onCopyBugReport : undefined} />
      ) : (
        <div>
          <Tabs
            label="Result detail"
            idPrefix={idPrefix}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'steps', label: 'Steps and evidence', icon: ListChecks },
              { id: 'technical', label: 'Technical', icon: Code },
            ]}
          />
          <TabPanel idPrefix={idPrefix} id={tab}>
            {tab === 'steps' ? (
              <StepsEvidence
                result={r}
                test={test}
                {...(browser ? { browser } : {})}
                onBrowserChange={onBrowserChange}
                showRawActions={showRawActions}
                setShowRawActions={setShowRawActions}
                onOpenVisual={onOpenVisual}
                onCopyBugReport={bugReport ? onCopyBugReport : undefined}
                {...(screenshotsMissing ? { screenshotsMissing: true } : {})}
              />
            ) : (
              <TechnicalTab result={r} run={run} test={test} knowledge={knowledge} runs={runs}  />
            )}
          </TabPanel>
        </div>
      )}
      {r && proof && <ProofViewer result={r} run={run} runLabel={runLabel} displayId={row.displayId} override={proof} onClose={() => setProof(null)} />}
    </div>
  );
}
