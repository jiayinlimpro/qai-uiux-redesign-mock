import { Bug, Check, CircleX, Download, FileText, Minus, TriangleAlert } from 'lucide-react';
import type { Result, Run, TestCase } from '@/data/types';
import { Button } from '@/components/ui/button';
import { StatusIcon } from '@/components/StatusIcon';
import { formatDate, formatDuration, formatFileSize } from '@/lib/format';
import { statusLabels } from '@/lib/labels';
import { dataRowsBreakdown, failureHeadline, isOverruled } from '@/lib/resultRules';
import { cn } from '@/lib/utils';
import { useNameOf } from '@/app/people';

/**
 * 6.1 › a manual result (D113): the tester's verdict (Expected next to Found, like an AI failure card, D79), the steps
 * with the marks the tester gave (unmarked: "Not marked"), data rows, and the evidence files. No tabs: a manual result has
 * no browser actions, logs or AI usage.
 */
export function ManualEvidence({ result, run, test, onCopyBugReport }: { result: Result; run: Run; test: TestCase | null; onCopyBugReport?: () => void }) {
  const headline = failureHeadline(result);
  const overruled = isOverruled(result);
  const failed = result.aiVerdict.status === 'failed';
  const tone = overruled ? 'muted' : failed ? 'failed' : 'cc';
  const nameOf = useNameOf();
  const by = result.recordedBy ? `${nameOf(result.recordedBy.by, result.recordedBy.byId)} · ${formatDate(result.recordedBy.at)}` : '';
  const facts = [`Tested on ${run.manual?.testedOn ?? 'Not recorded'}`, result.durationMs ? `${formatDuration(result.durationMs)} on this test` : null].filter(Boolean).join(' · ');
  const rows = result.dataRows ? dataRowsBreakdown(result.dataRows, test?.testData) : null;

  return (
    <div className="flex flex-col gap-4 pt-1">
      {headline && result.failure ? (
        <section
          aria-label={overruled ? "Tester's verdict, overridden" : "Tester's verdict"}
          className={cn('flex flex-col gap-3 rounded-card border bg-surface p-4', tone === 'muted' ? 'border-border' : tone === 'failed' ? 'border-failed-border' : 'border-cc-border')}
        >
          <p className="-mb-1 text-label uppercase tracking-wide text-text-muted">
            {overruled ? "Tester's verdict · overridden" : "Tester's verdict"} <span className="normal-case tracking-normal">· {by}</span>
          </p>
          <h3 className={cn('flex items-center gap-2.5 font-semibold', overruled && 'text-text-muted')}>
            <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-control', tone === 'muted' ? 'bg-hover text-text-muted' : tone === 'failed' ? 'bg-failed-fill text-failed-dot' : 'bg-cc-fill text-cc-dot')}>
              {failed ? <CircleX aria-hidden="true" className="size-4" /> : <TriangleAlert aria-hidden="true" className="size-4" />}
            </span>
            {headline}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-control border border-border bg-surface-muted px-3 py-2.5">
              <p className="text-label uppercase tracking-wide text-text-muted">Expected</p>
              <p className="mt-1 break-words">{result.failure.expected}</p>
            </div>
            <div className={cn('min-w-0 rounded-control px-3 py-2.5', tone === 'muted' ? 'border border-border bg-surface-muted' : tone === 'failed' ? 'bg-failed-fill text-failed-text' : 'bg-cc-fill text-cc-text')}>
              <p className={cn('text-label uppercase tracking-wide', tone === 'muted' && 'text-text-muted')}>Found</p>
              <p className="mt-1 break-words">{result.failure.found}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-label font-normal text-text-muted">{facts}</p>
            {onCopyBugReport && (
              <Button icon={Bug} onClick={onCopyBugReport}>
                Copy bug report
              </Button>
            )}
          </div>
        </section>
      ) : (
        <p className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface px-4 py-3">
          <StatusIcon status={result.aiVerdict.status} />
          <span className="font-semibold">
            {"Tester's verdict"}: {statusLabels[result.aiVerdict.status]}
          </span>
          <span className="text-text-muted">
            · {by} · {facts}
          </span>
        </p>
      )}

      <section aria-labelledby={`manual-steps-${result.id}`} className="rounded-card border border-border bg-surface">
        <h3 id={`manual-steps-${result.id}`} className="px-4 pt-3 font-semibold">
          Steps
        </h3>
        <ol className="px-4 pb-2">
          {result.steps.map((s) => (
            <li key={s.index} className="flex items-start gap-3 border-t border-border py-2.5 first:border-t-0">
              <span className="w-6 shrink-0 text-right font-mono text-label text-text-muted">{s.index}.</span>
              <span className="min-w-0 flex-1">{s.text}</span>
              <StepMark status={s.status} />
            </li>
          ))}
        </ol>
      </section>

      {rows && rows.length > 0 && (
        <section aria-labelledby={`manual-rows-${result.id}`} className="rounded-card border border-border bg-surface px-4 py-3">
          <h3 id={`manual-rows-${result.id}`} className="font-semibold">
            Test data rows
          </h3>
          <ul className="mt-1">
            {rows.map((r) => (
              <li key={r.rowId} className="flex items-center gap-2 border-t border-border py-2 first:border-t-0">
                <StatusIcon status={r.status} />
                <span>
                  Row {r.index ?? '?'} · {r.varied}
                  {r.expected && <span className="text-text-muted"> · expected {r.expected}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby={`manual-evidence-${result.id}`} className="rounded-card border border-border bg-surface px-4 py-3">
        <h3 id={`manual-evidence-${result.id}`} className="font-semibold">
          Evidence
        </h3>
        {result.evidence?.length ? (
          <ul className="mt-2 flex flex-col gap-1.5">
            {result.evidence.map((e, i) => (
              <li key={`${e.name}-${i}`} className="flex items-center gap-3 rounded-control border border-border px-3 py-2">
                {e.data && e.type.startsWith('image/') ? <img src={e.data} alt="" className="size-12 shrink-0 rounded object-cover" /> : <FileText aria-hidden="true" className="size-5 shrink-0 text-text-muted" />}
                <span className="min-w-0 flex-1 truncate">
                  {e.name} <span className="text-label font-normal text-text-muted">· {formatFileSize(e.size)}</span>
                </span>
                {e.data ? (
                  <a href={e.data} download={e.name} className="inline-flex items-center gap-1 text-accent underline underline-offset-2">
                    <Download aria-hidden="true" className="size-3.5" />
                    Save<span className="sr-only"> {e.name}</span>
                  </a>
                ) : (
                  <span className="text-label font-normal text-text-muted">Not stored</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-text-muted">None added.</p>
        )}
      </section>
    </div>
  );
}

/** A step's mark in a manual result: the tester's Passed / Failed, or Not marked (never "Not run": the tester may have done it). */
function StepMark({ status }: { status: Result['status'] }) {
  if (status === 'passed')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-label text-passed-text">
        <Check aria-hidden="true" className="size-4" />
        Passed
      </span>
    );
  if (status === 'failed')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-label text-failed-text">
        <CircleX aria-hidden="true" className="size-4" />
        Failed
      </span>
    );
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-label font-normal text-text-muted">
      <Minus aria-hidden="true" className="size-4" />
      Not marked
    </span>
  );
}
