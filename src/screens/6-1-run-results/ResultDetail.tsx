import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bug, Code, Ellipsis, Folder, ListChecks, Pencil, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react';
import type { Browser, KnowledgeItem, Result, ResultOverride, Run, TestCase } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { BrowserChip, ModeChip, ReasonChip, StatusChip } from '@/components/StatusViews';
import { to } from '@/app/routes';
import { formatDate } from '@/lib/format';
import { canCarryKnownIssue, canOverride, failureHeadline, hasBugReport, latestOverride, resultKnownIssue, versionLine, type ResultRow } from '@/lib/resultRules';
import { Menu } from '@/components/ui/menu';
import { LibraryLink } from '@/components/LibraryLockedNote';
import { isOwnRun, runName } from '@/lib/syncRules';
import { useCloudSession } from '@/components/CloudSession';
import { OverrideCard, ProofViewer } from './OverrideCard';
import { StepsEvidence } from './StepsEvidence';
import { ManualEvidence } from './ManualEvidence';
import { TechnicalTab } from './TechnicalTab';
import { useNameOf } from '@/app/people';

type DetailTab = 'steps' | 'technical';

/**
 * 6.1 right: result detail (screens/07-results.md). Suite · "<ID> · <title>" · chips · version line with Open test /
 * View test history · Re-run (primary) · Copy bug report · Edit test · Override · override card (D99) · tabs.
 * `readOnly` (QAI Cloud): no actions; Open test and View test history go to `testHref`. A teammate's run on this computer
 * has every action except Override (D117: only the runner overrides); Known issue and Looks fine go to the team at once.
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
  onRemoveKnownIssue,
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
  /** D116: remove the result's Known issue (kept in its history). */
  onRemoveKnownIssue: () => void;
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
  const nameOf = useNameOf();
  const r = row.result;
  const multi = (r?.perBrowser.length ?? 0) > 1;
  const idPrefix = `result-${row.key}`;
  // D62: every override is kept; the newest applies (D99: shown in the override card).
  const latest = r ? latestOverride(r) : undefined;
  // D79: Copy bug report sits in the failure card, next to the recommendation; the header keeps it only without a card.
  const all = Boolean(readOnly);
  // D117, D132: only the person who ran it overrides, from any computer they're signed in on.
  const mine = isOwnRun(run, useCloudSession().session?.user.runCode);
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
            {r && canOverride(r) && !all && mine && (
              <Button icon={ShieldCheck} onClick={onOverride}>
                Override
              </Button>
            )}
            {r && !all && test && canCarryKnownIssue(r.status) && (
              // D116: Known issue is marked on a failed or couldn't-complete result, here in Run results (shared triage).
              <Menu
                label={<Ellipsis aria-hidden="true" />}
                iconOnly
                size="md"
                accessibleLabel={`More actions for ${row.displayId}`}
                variant="secondary"
                items={
                  r.knownIssue
                    ? [
                        { label: 'Update known issue', onSelect: onKnownIssue },
                        { label: 'Remove known issue', onSelect: onRemoveKnownIssue },
                      ]
                    : [{ label: 'Mark known issue', onSelect: onKnownIssue }]
                }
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
        {r && !all && !mine && canOverride(r) && (
          // D117: a result is its runner's record; others re-run instead of overriding.
          <p className="text-dense text-text-muted">{run.ranBy ?? 'A teammate'}'s result. To change it, re-run the test; you can still mark a known issue or accept a visual change.</p>
        )}
      </div>

      {r?.flags.worthALook && (
        <p role="note" className="flex items-start gap-2 text-dense text-accent-soft-text">
          <Sparkles aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <span className="font-medium">Worth a look:</span> {r.flags.worthALook}
          </span>
        </p>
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
        // D116: this result's mark; carried ones say so. Earlier changes stay in its history (rule 10).
        const known = resultKnownIssue(r);
        const history = r?.knownIssueHistory ?? [];
        return known || history.length > 0 ? (
          <div className="text-text-muted">
            {known && (
              <p>
                Known issue{known.note ? `: ${known.note}` : ''}
                {known.by ? ` · marked by ${nameOf(known.by, known.byId)} · ${formatDate(known.markedAt)}` : ` · ${formatDate(known.markedAt)}`}
                {known.carriedFrom && ' · kept from the previous failure'}
              </p>
            )}
            {history.length > (known && !known.carriedFrom ? 1 : 0) && (
              <details className="mt-1">
                <summary className="cursor-pointer text-label">Known issue history ({history.length})</summary>
                <ul className="mt-1 space-y-0.5 text-label font-normal">
                  {[...history].reverse().map((h, i) => (
                    <li key={i}>
                      {h.removed ? 'Removed' : `Marked${h.ticketRef ? ` · ${h.ticketRef}` : ''}${h.note ? `: ${h.note}` : ''}`} · {nameOf(h.by, h.byId)} · {formatDate(h.at)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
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
