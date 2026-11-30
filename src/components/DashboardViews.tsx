import type { ReactNode } from 'react';
import { Info, type LucideIcon } from 'lucide-react';
import { activityText, countsText, type ActivityItem, type TrendWeek } from '@/lib/dashboardRules';
import { formatDayMonth, formatPassRate, formatStarted, plural } from '@/lib/format';
import { statusLabels } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { useHoverTip } from './StatusCharts';

/*
 * QAI Cloud › Dashboard pieces (D93, docs/16-cloud.md § Dashboard, 08 § Dashboard). Status colours are the chart tokens;
 * colour is never the only signal (icons, text, a text version of every chart).
 */

/** A titled card on a dashboard. `level`: the heading level under the page's own headings. */
export function DashCard({ title, description, action, level = 3, className, children, id }: { title: string; description?: ReactNode; action?: ReactNode; level?: 2 | 3; className?: string; children: ReactNode; id?: string }) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className={cn('flex min-w-0 scroll-mt-4 flex-col gap-4 rounded-card border border-border bg-surface p-5', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading id={id ? `${id}-title` : undefined} className="text-h3">
            {title}
          </Heading>
          {description && <p className="text-label font-normal text-text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const toneText = { failed: 'text-failed-text', cc: 'text-cc-text', passed: 'text-passed-text', muted: 'text-text-muted' } as const;

/** One headline number (a stat tile, not a chart). With `onClick` it jumps to the list behind the number. */
export function KpiTile({ label, value, sub, icon: Icon, tone = 'muted', onClick }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; tone?: keyof typeof toneText; onClick?: () => void }) {
  const body = (
    <>
      <span className={cn('flex items-center gap-1.5 text-label font-medium', toneText[tone])}>
        {Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
        {label}
      </span>
      <span className="text-h1 font-semibold tabular-nums text-text">{value}</span>
      {sub && <span className="text-label font-normal text-text-muted">{sub}</span>}
    </>
  );
  const box = 'flex min-w-0 flex-col items-start gap-0.5 rounded-card border border-border bg-surface px-4 py-3 text-left shadow-lift';
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(box, 'transition-colors duration-150 hover:bg-hover')}>
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** "Results come from Prod and UAT …" (BR-DASH-03). */
export function DashNote({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="flex items-start gap-2 rounded-card border border-border bg-surface-muted px-4 py-2.5 text-text-muted">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * BR-DASH-07 Pass rate by week: one series, so no legend (the title names it). A 2 px line with markers; weeks without
 * results leave a gap. Hover a week for its numbers; the same numbers are in a table for screen readers.
 */
export function PassRateTrend({ weeks }: { weeks: TrendWeek[] }) {
  const [bind, tip] = useHoverTip();
  const n = weeks.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (rate: number) => (1 - rate) * 100;
  let d = '';
  weeks.forEach((w, i) => {
    if (w.rate === null) return;
    const prev = weeks[i - 1];
    d += `${prev && prev.rate !== null ? 'L' : 'M'}${x(i)},${y(w.rate)} `;
  });
  const range = (w: TrendWeek) => `${formatDayMonth(w.from)} – ${formatDayMonth(new Date(new Date(w.to).getTime() - 1).toISOString())}`;
  const weekText = (w: TrendWeek) =>
    w.results === 0 ? `${range(w)}: no results` : `${range(w)}: ${formatPassRate(w.rate)} · ${countsText(w.counts)}`;
  if (weeks.every((w) => w.results === 0)) {
    return <p className="rounded-control border border-dashed border-border px-4 py-8 text-center text-text-muted">No results in these {n} weeks. Results appear here when someone syncs a finished run.</p>;
  }
  return (
    <div data-chart className="relative">
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)]">
        <div aria-hidden="true" className="relative h-52 text-label font-normal text-text-muted">
          {[100, 50, 0].map((v) => (
            <span key={v} className="absolute right-2 -translate-y-1/2 tabular-nums" style={{ top: `${100 - v}%` }}>
              {v}%
            </span>
          ))}
        </div>
        <div aria-hidden="true" className="relative h-52">
          {[0, 50, 100].map((v) => (
            <span key={v} className={cn('absolute inset-x-0 border-t', v === 100 ? 'border-border-control' : 'border-dashed border-border')} style={{ top: `${v}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" focusable="false">
            <path d={d} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-accent" />
          </svg>
          {weeks.map((w, i) => (
            <span key={w.from} className="absolute inset-y-0" style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }} {...bind(weekText(w))}>
              {w.rate !== null && (
                <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-accent ring-2 ring-surface" style={{ left: '50%', top: `${y(w.rate)}%` }} />
              )}
            </span>
          ))}
          {tip}
        </div>
      </div>
      <div aria-hidden="true" className="ml-[2.75rem] mt-2 grid text-center text-label font-normal text-text-muted" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {weeks.map((w) => (
          <span key={w.from} className="flex flex-col">
            <span>{formatDayMonth(w.from)}</span>
            <span className="tabular-nums">{w.results ? plural(w.results, 'test') : '–'}</span>
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Pass rate by week</caption>
        <thead>
          <tr>
            <th scope="col">Week</th>
            <th scope="col">Pass rate</th>
            {(['passed', 'failed', 'couldnt_complete'] as const).map((s) => (
              <th key={s} scope="col">
                {statusLabels[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.from}>
              <th scope="row">{range(w)}</th>
              <td>{w.results ? formatPassRate(w.rate) : 'No results'}</td>
              <td>{w.counts.passed}</td>
              <td>{w.counts.failed}</td>
              <td>{w.counts.couldnt_complete}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** BR-DASH-09 Recent activity: who pushed or ran what, when. Never a ranking. */
export function ActivityList({ items, now }: { items: ActivityItem[]; now: Date }) {
  if (items.length === 0) return <p className="text-text-muted">Nothing synced yet.</p>;
  return (
    <ol className="flex flex-col">
      {items.map((a, i) => (
        <li key={`${a.at}-${i}`} className="flex gap-3 border-b border-border py-2.5 last:border-b-0">
          <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-[11px] font-semibold text-accent-soft-text">
            {initials(a.by)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block">
              <span className="font-semibold">{a.by}</span> {activityText(a)}
            </span>
            <span className="block text-label font-normal text-text-muted">
              {formatStarted(a.at, now)}
              {a.kind === 'results' ? ` · ${countsText(a.counts)}` : a.note ? ` · “${a.note}”` : ''}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
