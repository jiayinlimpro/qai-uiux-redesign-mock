import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Download, ExternalLink, FileText, Link2, ShieldCheck } from 'lucide-react';
import type { Result, ResultOverride, Run } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { ScreenshotPlaceholder } from '@/components/Screenshot';
import { ReasonChip, StatusChip } from '@/components/StatusViews';
import { formatDate, formatFileSize } from '@/lib/format';
import { statusLabels } from '@/lib/labels';
import { latestOverride, verdictLabel } from '@/lib/resultRules';
import { cn } from '@/lib/utils';
import { useNameOf } from '@/app/people';

const isImage = (o: ResultOverride) => Boolean(o.proofFile?.data && o.proofFile.type.startsWith('image/'));
/** A link as shown: without the scheme ("app.clickup.com/t/86ex7cnt04"). */
const linkText = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/**
 * 6.1 › Override card (D99, D100, BR-ACTION-01): one format for every override. Fixed slots, always in this order:
 * header ("Overridden to <status> · <who> · <date>", "Not the latest result") · AI verdict (one line, always) · reason ·
 * proof (one row per item, the same shape for every kind). Footer rows only when they apply: the newer result
 * (BR-STATUS-01) and Earlier overrides (D62), each repeating header, reason and proof, smaller.
 */
export function OverrideCard({
  result,
  idPrefix,
  newer,
  onOpenProof,
}: {
  result: Result;
  idPrefix: string;
  newer?: { label: string; status: Result['status']; href?: string };
  onOpenProof: (o: ResultOverride) => void;
}) {
  const latest = latestOverride(result);
  if (!latest) return null;
  const earlier = result.overrides!.slice(0, -1).reverse();
  return (
    <section aria-labelledby={`${idPrefix}-override`} className="rounded-card border border-border bg-surface">
      <div className="flex flex-col gap-3 px-4 py-3">
        <OverrideHeader o={latest} id={`${idPrefix}-override`} aside={newer && <Chip tone="outline">Not the latest result</Chip>} />
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-label text-text-muted">{verdictLabel(result)}</span>
          <StatusChip status={result.aiVerdict.status} />
          {result.aiVerdict.reason && <ReasonChip reason={result.aiVerdict.reason} />}
        </p>
        <p className="break-words">{latest.reason}</p>
        <ProofList o={latest} onOpenProof={onOpenProof} />
      </div>
      {newer && (
        <p className="border-t border-border px-4 py-2 text-dense text-text-muted">
          A newer result exists:{' '}
          {newer.href ? (
            <Link to={newer.href} className="text-accent underline underline-offset-2">
              {newer.label}
            </Link>
          ) : (
            newer.label
          )}{' '}
          · {statusLabels[newer.status]}. This override changes only this run, not the test’s status.
        </p>
      )}
      {earlier.length > 0 && (
        <details className="border-t border-border px-4 py-2">
          <summary className="cursor-pointer text-dense text-text-muted hover:text-text">Earlier overrides ({earlier.length})</summary>
          <ol className="mt-2 flex flex-col divide-y divide-border">
            {earlier.map((o) => (
              <li key={`${o.at}-${o.by}`} className="flex flex-col gap-2 py-2.5 text-dense first:pt-0">
                <OverrideHeader o={o} small />
                <p className="break-words">{o.reason}</p>
                <ProofList o={o} onOpenProof={onOpenProof} small />
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/** Slot 1: "Overridden to Passed · Jia Yin · 14 Oct 2026"; `aside` sits at the right. */
function OverrideHeader({ o, id, aside, small }: { o: ResultOverride; id?: string; aside?: ReactNode; small?: boolean }) {
  const nameOf = useNameOf();
  const Heading = small ? 'p' : 'h3';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <ShieldCheck aria-hidden="true" className={cn('shrink-0 text-accent', small ? 'size-3.5' : 'size-4')} />
      <Heading id={id} className="font-semibold">
        Overridden to {statusLabels[o.status]}
      </Heading>
      <span className="text-text-muted">
        · {nameOf(o.by, o.byId)} · {formatDate(o.at)}
      </span>
      {aside && <span className="ml-auto">{aside}</span>}
    </div>
  );
}

interface ProofItem {
  key: string;
  icon: ReactNode;
  name: string;
  detail: string;
  action: ReactNode;
}

/**
 * Slot 4 (D100): one row per proof item, the same shape for every kind: a square (thumbnail for an image, icon otherwise),
 * name and one detail, one action. Image → Open (next to what the AI saw) · file kept → Save · file not stored (too
 * large for the prototype, or saved before D99) → no action · link → Open in the browser.
 */
function ProofList({ o, onOpenProof, small }: { o: ResultOverride; onOpenProof: (o: ResultOverride) => void; small?: boolean }) {
  const square = cn('flex shrink-0 items-center justify-center overflow-hidden rounded-control border border-border bg-bg text-text-muted', small ? 'size-8' : 'size-10');
  const action = cn(buttonClasses({ size: 'sm', variant: 'ghost' }), 'shrink-0');
  const items: ProofItem[] = [];
  if (o.proofName) {
    const file = o.proofFile;
    const name = o.proofName;
    if (file?.data && isImage(o)) {
      items.push({
        key: 'file',
        icon: (
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => onOpenProof(o)} className={cn(square, 'hover:border-accent')}>
            <img src={file.data} alt="" className="size-full object-cover" />
          </button>
        ),
        name,
        detail: formatFileSize(file.size),
        action: (
          <Button size="sm" variant="ghost" className="shrink-0" onClick={() => onOpenProof(o)}>
            Open<span className="sr-only"> {name} next to what the AI saw</span>
          </Button>
        ),
      });
    } else {
      items.push({
        key: 'file',
        icon: (
          <span className={square}>
            <FileText aria-hidden="true" className="size-4" />
          </span>
        ),
        name,
        detail: file ? (file.data ? formatFileSize(file.size) : `${formatFileSize(file.size)} · Not stored`) : 'Not stored',
        action: file?.data ? (
          <a href={file.data} download={name} className={action}>
            <Download aria-hidden="true" />
            Save<span className="sr-only"> {name}</span>
          </a>
        ) : null,
      });
    }
  }
  if (o.proofLink) {
    items.push({
      key: 'link',
      icon: (
        <span className={square}>
          <Link2 aria-hidden="true" className="size-4" />
        </span>
      ),
      name: linkText(o.proofLink),
      detail: 'Link',
      action: (
        <a href={o.proofLink} target="_blank" rel="noopener noreferrer" className={action}>
          Open
          <ExternalLink aria-hidden="true" />
          <span className="sr-only"> {linkText(o.proofLink)} (opens in your browser)</span>
        </a>
      ),
    });
  }
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label text-text-muted">Proof</span>
      <ul className="flex flex-col gap-1.5">
        {items.map((i) => (
          <li key={i.key} className="flex items-center gap-3 rounded-control border border-border px-2 py-1.5">
            {i.icon}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium" title={i.name}>
                {i.name}
              </span>
              <span className="block text-label font-normal text-text-muted">{i.detail}</span>
            </span>
            {i.action}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * D99: check an image proof against the evidence: what the AI saw at the failed step (else the last step with a
 * screenshot) next to the proof.
 */
export function ProofViewer({ result, run, runLabel, displayId, override: o, onClose }: { result: Result; run: Run; runLabel: string; displayId: string; override: ResultOverride; onClose: () => void }) {
  const nameOf = useNameOf();
  const shots = result.steps.filter((s) => s.screenshotId);
  const step = (result.failure && result.steps.find((s) => s.index === result.failure!.stepIndex)) ?? shots[shots.length - 1] ?? result.steps[result.steps.length - 1];
  return (
    <Dialog title={`Proof · ${displayId}`} size="lg" onClose={onClose}>
      <p className="text-label font-normal text-text-muted">
        Overridden to {statusLabels[o.status]} · {nameOf(o.by, o.byId)} · {formatDate(o.at)} · {verdictLabel(result)}: {statusLabels[result.aiVerdict.status]}
      </p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <figure className="min-w-0">
          <figcaption className="mb-1 text-label">
            {result.recordedBy ? `Tester's evidence · ${runLabel}` : `AI saw${step ? ` · step ${step.index}` : ''} · ${runLabel}`}
          </figcaption>
          {result.recordedBy ? (
            // D113: a manual result shows the tester's first image, if any.
            (() => {
              const img = result.evidence?.find((e) => e.data && e.type.startsWith('image/'));
              return img ? (
                <div className="flex aspect-video items-center justify-center overflow-hidden rounded-control border border-border bg-bg">
                  <img src={img.data} alt={`Tester's evidence: ${img.name}`} className="max-h-full max-w-full object-contain" />
                </div>
              ) : (
                <p className="flex aspect-video items-center justify-center rounded-control border border-dashed border-border text-text-muted">No screenshot added</p>
              );
            })()
          ) : (
            <ScreenshotPlaceholder caption={`Screenshot · ${runLabel} · ${run.environment.name}${step ? ` · step ${step.index}` : ''}`} />
          )}
          {step && (!result.recordedBy || step.index === result.failure?.stepIndex) && <p className="mt-2 text-dense">{step.text}</p>}
          {result.failure && (
            <dl className="mt-2 grid gap-1 text-dense">
              <div>
                <dt className="inline text-text-muted">Expected: </dt>
                <dd className="inline font-mono">{result.failure.expected}</dd>
              </div>
              <div>
                <dt className="inline text-text-muted">Found: </dt>
                <dd className="inline font-mono">{result.failure.found}</dd>
              </div>
            </dl>
          )}
        </figure>
        <figure className="min-w-0">
          <figcaption className="mb-1 flex items-center justify-between gap-2 text-label">
            <span className="truncate">Proof · {o.proofName}</span>
            {o.proofFile?.data && (
              <a href={o.proofFile.data} download={o.proofName} className="inline-flex shrink-0 items-center gap-1 font-normal text-accent underline underline-offset-2">
                <Download aria-hidden="true" className="size-3.5" />
                Save image
              </a>
            )}
          </figcaption>
          <div className="flex aspect-video items-center justify-center overflow-hidden rounded-control border border-border bg-bg">
            <img src={o.proofFile?.data} alt={`Proof: ${o.proofName}`} className="max-h-full max-w-full object-contain" />
          </div>
          <p className="mt-2 break-words text-dense">
            <span className="text-text-muted">Reason: </span>
            {o.reason}
          </p>
        </figure>
      </div>
    </Dialog>
  );
}
