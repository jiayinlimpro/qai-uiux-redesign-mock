import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CloudCheck, CloudDownload, CloudUpload, GitCompare, RefreshCw, TriangleAlert } from 'lucide-react';
import { getSyncReview, isOfflineError, syncProject, type Resolution, type SyncReviewItem } from '@/data/api';
import type { SyncModule } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Field, Input } from '@/components/ui/field';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ItemDiffView } from '@/components/ItemDiffView';
import { useAsync } from '@/app/hooks/useAsync';
import { to } from '@/app/routes';
import { formatStarted, plural } from '@/lib/format';
import { MODULES, decisionsText, hasSomethingToSync, heldWithDependents, kindLabels, moduleLabels, releaseWithNeeds, syncOutcomeText } from '@/lib/syncRules';
import { cn } from '@/lib/utils';

const changeLabels = { added: 'Added', changed: 'Changed', removed: 'Removed' } as const;

/**
 * 1.5 Sync review (D95, BR-SYNC-06, 16-cloud.md § Sync): opened from Projects › Sync. Everything a Sync would do, as
 * comparisons, before anything happens: conflicts first (each needs Keep mine or Take cloud, with both versions side by
 * side, BR-SYNC-13), then what you'll send and what you'll get, by module. Confirm with Sync (optional note).
 * D114 (BR-SYNC-22): each item to send has a tick box (all ticked); an unticked one stays on this computer this time, with
 * what needs it. You'll get is always everything.
 */
export function SyncReviewScreen() {
  const { projectId = '' } = useParams();
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);
  const review = useAsync(() => getSyncReview(projectId), [projectId, tick]);
  const [choices, setChoices] = useState<Record<string, Resolution>>({});
  const [note, setNote] = useState('');
  const [heldChoice, setHeld] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (review.status === 'loading') return <LoadingState label="Checking QAI Cloud…" />;
  if (review.status === 'error') {
    return (
      <div className="mx-auto max-w-[1100px] px-6 py-8">
        <ErrorState title="Couldn't open the sync review" message={review.error.name === 'OfflineError' ? "You're offline. Sync works again when you're back online." : review.error.message} onRetry={review.retry}>
          <BackLink />
        </ErrorState>
      </div>
    );
  }
  const { status, items, token } = review.data;
  const conflicts = items.filter((i) => i.direction === 'conflict');
  const sends = items.filter((i) => i.direction === 'send');
  const gets = items.filter((i) => i.direction === 'get');
  const unchosen = conflicts.filter((c) => !choices[c.key]).length;
  // D114: what each item to send needs; a Tester's changes (D106) start held back and can't be ticked.
  const needs = Object.fromEntries(sends.filter((i) => i.needs).map((i) => [i.key, i.needs!]));
  const lockedKeys = sends.filter((i) => i.blocked).map((i) => i.key);
  const held = heldChoice ?? heldWithDependents(lockedKeys, needs);
  const toggle = (key: string, send: boolean) => setHeld(send ? releaseWithNeeds(key, held, needs) : heldWithDependents([...held, key], needs));
  const sending = sends.filter((i) => !held.has(i.key));
  const nameOf = (key: string) => sends.find((i) => i.key === key)?.name ?? key;
  // D106: a Tester's Keep mine on a conflict can't go up (Take cloud can). Their changes to send simply stay here (D114).
  const refused = items.filter((i) => i.blocked && i.direction === 'conflict' && choices[i.key] === 'keep_mine');
  const sendsSomething = sending.length > 0 || status.resultsToSend > 0 || status.decisionsToSend > 0 || conflicts.some((c) => choices[c.key] === 'keep_mine');
  // BR-SYNC-05 (D117): only library changes make a numbered Sync, so only then is there a note to write.
  const numbered = sending.length > 0 || conflicts.some((c) => choices[c.key] === 'keep_mine' && !c.blocked);
  const getsSomething = gets.length > 0 || status.resultsToGet > 0 || status.decisionsToGet > 0 || conflicts.some((c) => choices[c.key] === 'take_cloud');
  // Results and result decisions (D99) ride along with the items: shown as "+ 5 results · 2 result decisions".
  const extras = (results: number, decisions: number) => [results && plural(results, 'result'), decisions && decisionsText(decisions)].filter(Boolean).join(' · ');
  const sendExtra = extras(status.resultsToSend, status.decisionsToSend);
  const getExtra = extras(status.resultsToGet, status.decisionsToGet);

  async function confirmSync() {
    setBusy(true);
    setError(null);
    try {
      const out = await syncProject(projectId, { resolutions: choices, note, token, hold: [...held] });
      navigate(to.projects(), { state: { flash: `${status.cloudProjectName}: ${syncOutcomeText(out)}` } });
    } catch (e) {
      setBusy(false);
      if (e instanceof Error && e.name === 'SyncChangedError') {
        setChoices({});
        setHeld(null);
        setTick((n) => n + 1);
      }
      setError(isOfflineError(e) ? "You're offline. Sync works again when you're back online." : e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-5 px-6 pt-8">
      <div>
        <BackLink />
        <h1 className="mt-2 text-h1">Sync {status.cloudProjectName}</h1>
        <p className="text-text-muted">
          Review what changes before syncing. {status.lastSyncedAt ? `Last synced ${formatStarted(status.lastSyncedAt)}.` : 'Not synced from this computer yet.'}
        </p>
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-card border border-cc-border bg-cc-fill px-4 py-2.5 text-cc-text">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {(refused.length > 0 || lockedKeys.length > 0) && (
        <p role="alert" className="flex items-start gap-2 rounded-card border border-cc-border bg-cc-fill px-4 py-2.5 text-cc-text">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Your role in this project is Tester, so changes to the library can't be sent:{' '}
          {[...refused, ...sends.filter((i) => i.blocked)].map((i) => i.name).join(', ')}. They stay on this computer; you can still get your team's changes. Take cloud for each
          conflict, or ask a project Admin to make you an Editor.
        </p>
      )}

      {!hasSomethingToSync(status) ? (
        <EmptyState icon={CloudCheck} title="Everything is up to date" actions={<BackLink button />}>
          This computer has the same suites, environments, knowledge and results as QAI Cloud.
        </EmptyState>
      ) : (
        <>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
            <Summary label="Conflicts" value={conflicts.length} tone={conflicts.length ? 'cc' : undefined} />
            <Summary label="You'll send" value={sending.length} sub={[held.size ? `of ${sends.length}` : '', sendExtra ? `+ ${sendExtra}` : ''].filter(Boolean).join(' ') || undefined} />
            <Summary label="You'll get" value={gets.length} sub={getExtra ? `+ ${getExtra}` : undefined} />
          </dl>

          {conflicts.length > 0 && (
            <Section icon={GitCompare} title={`Conflicts (${conflicts.length})`} description="You and a teammate both changed these. Compare both versions, then choose for each.">
              {conflicts.map((c) => (
                <ConflictCard key={c.key} item={c} choice={choices[c.key]} onChoose={(r) => setChoices((prev) => ({ ...prev, [c.key]: r }))} />
              ))}
            </Section>
          )}
          <Section
            icon={CloudUpload}
            title={held.size ? `You'll send (${sending.length} of ${sends.length})` : `You'll send (${sends.length})`}
            description="Your changes on this computer. Compare the cloud now with how it will be after the sync. Untick what isn't ready: it stays on this computer and is listed again next time."
            action={
              held.size > lockedKeys.length ? (
                <Button size="sm" onClick={() => setHeld(heldWithDependents(lockedKeys, needs))}>
                  Send all
                </Button>
              ) : undefined
            }
            extra={
              [
                status.resultsToSend && `${plural(status.resultsToSend, 'result')} waiting to upload (results upload by themselves when you're online).`,
                status.decisionsToSend && `${decisionsText(status.decisionsToSend)} (overrides, Known issue marks, Looks fine) waiting to upload.`,
              ]
                .filter(Boolean)
                .join(' ') || undefined
            }
          >
            <ModuleGroups
              items={sends}
              empty={sendExtra ? 'No suite, environment, knowledge or script changes.' : 'Nothing to send.'}
              pick={{ held, onToggle: toggle, needs, nameOf }}
            />
          </Section>
          <Section
            icon={CloudDownload}
            title={`You'll get (${gets.length})`}
            description="Your team's changes. Compare this computer now with how it will be after the sync."
            extra={
              [
                status.resultsToGet && `${plural(status.resultsToGet, 'result')} from teammates' runs.`,
                status.decisionsToGet && `${decisionsText(status.decisionsToGet)} (overrides, Known issue marks, Looks fine) teammates made on results you have.`,
              ]
                .filter(Boolean)
                .join(' ') || undefined
            }
          >
            <ModuleGroups items={gets} empty={getExtra ? 'No suite, environment, knowledge or script changes.' : 'Nothing to get.'} />
          </Section>

          {/* Confirm bar, stuck to the bottom of the page: the note goes with what you send (Sync history). */}
          <div className="sticky bottom-0 z-20 -mx-6 mt-2 border-t border-border bg-surface shadow-lift">
            <form
              className="flex flex-wrap items-end gap-3 px-6 py-3"
              onSubmit={(e) => {
                e.preventDefault();
                void confirmSync();
              }}
            >
              <div className="min-w-[16rem] flex-1">
                {numbered ? (
                  <Field label="Note for your team (optional)">{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Contact form checks for FRS v1.2" />}</Field>
                ) : (
                  <p className="text-text-muted">You only get changes in this sync.</p>
                )}
              </div>
              <p className="text-label font-normal text-text-muted" aria-live="polite">
                {unchosen > 0
                  ? `Choose for ${plural(unchosen, 'conflict')} to sync.`
                  : refused.length > 0
                    ? `Your role can't send ${plural(refused.length, 'change')}.`
                    : !sendsSomething && !getsSomething
                      ? 'Nothing to sync: every change to send is held back.'
                      : held.size > 0
                        ? `Sends ${sending.length}, keeps ${held.size} on this computer${gets.length ? `, gets ${gets.length}` : ''}.`
                        : ''}
              </p>
              <BackLink button label="Cancel" />
              <Button type="submit" variant="primary" icon={RefreshCw} disabled={unchosen > 0 || refused.length > 0 || (!sendsSomething && !getsSomething) || busy}>
                {busy ? 'Syncing…' : sendsSomething ? 'Sync' : 'Get only'}
              </Button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

function BackLink({ button = false, label = 'Projects' }: { button?: boolean; label?: string }) {
  return button ? (
    <Link to={to.projects()} className="inline-flex h-9 items-center rounded-control border border-border-control bg-surface px-3.5 font-medium hover:bg-hover">
      {label}
    </Link>
  ) : (
    <Link to={to.projects()} className="inline-flex items-center gap-1 rounded-control text-label text-accent hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" />
      {label}
    </Link>
  );
}

function Summary({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: 'cc' }) {
  return (
    <div className={cn('flex flex-col-reverse rounded-card border bg-surface px-4 py-3', tone === 'cc' ? 'border-cc-border' : 'border-border')}>
      <dt className={cn('text-label font-medium', tone === 'cc' ? 'text-cc-text' : 'text-text-muted')}>
        {label}
        {sub && <span className="font-normal text-text-muted"> {sub}</span>}
      </dt>
      <dd className="text-h1 tabular-nums">{value}</dd>
    </div>
  );
}

function Section({ icon: Icon, title, description, extra, action, children }: { icon: typeof CloudUpload; title: string; description: string; extra?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-soft-text">
          <Icon aria-hidden="true" className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-h3">{title}</h2>
          <p className="text-label font-normal text-text-muted">{description}</p>
          {extra && <p className="text-label font-normal text-text-muted">{extra}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** D114: the tick boxes of You'll send. */
interface SendPick {
  held: Set<string>;
  onToggle: (key: string, send: boolean) => void;
  needs: Record<string, string[]>;
  nameOf: (key: string) => string;
}

/** Items of one direction, grouped Suites · Environments · Knowledge; each expands to its comparison. */
function ModuleGroups({ items, empty, pick }: { items: SyncReviewItem[]; empty: string; pick?: SendPick }) {
  if (items.length === 0) return <p className="rounded-control border border-dashed border-border px-4 py-3 text-text-muted">{empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      {MODULES.filter((m) => items.some((i) => i.module === m)).map((m: SyncModule) => (
        <div key={m} className="rounded-card border border-border bg-surface">
          <h3 className="border-b border-border px-4 py-2 text-label text-text-muted">
            {moduleLabels[m]} · {items.filter((i) => i.module === m).length}
          </h3>
          <ul className="divide-y divide-border">
            {items
              .filter((i) => i.module === m)
              .map((i) => (
                <ItemRow key={i.key} item={i} pick={pick} />
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ItemRow({ item, pick }: { item: SyncReviewItem; pick?: SendPick }) {
  const [open, setOpen] = useState(false);
  const panel = `diff-${item.key}`;
  const kept = pick?.held.has(item.key) ?? false;
  // Why it stays here when it wasn't unticked itself: it needs an item that stays (BR-SYNC-22).
  const waitsFor = kept ? (pick!.needs[item.key] ?? []).filter((k) => pick!.held.has(k)) : [];
  return (
    <li className="flex items-start">
      {pick && (
        <span className="flex shrink-0 items-center py-2.5 pl-4">
          <input
            type="checkbox"
            className="h-4 w-4 cursor-pointer accent-accent disabled:cursor-not-allowed"
            checked={!kept}
            disabled={item.blocked}
            onChange={(e) => pick.onToggle(item.key, e.target.checked)}
            aria-label={`Send ${item.name}`}
            aria-describedby={waitsFor.length || item.blocked || kept ? `${panel}-kept` : undefined}
          />
        </span>
      )}
      <div className="min-w-0 flex-1">
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)} className={cn('flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left hover:bg-hover', kept && 'text-text-muted')}>
        <span className="min-w-0 flex-1">
          <span className="font-medium">{item.name}</span>
          <span className="text-text-muted"> · {kindLabels[item.kind]}</span>
        </span>
        <Chip tone={item.change === 'removed' ? 'failed' : item.change === 'added' ? 'passed' : 'neutral'}>{changeLabels[item.change]}</Chip>
        {item.cloud && (
          <span className="text-label font-normal text-text-muted">
            {item.cloud.by} · Sync #{item.cloud.sync} · {formatStarted(item.cloud.at)}
          </span>
        )}
        <span className="text-label text-accent">{open ? 'Hide changes' : 'Compare'}</span>
      </button>
      {pick && kept && (
        <p id={`${panel}-kept`} className="-mt-1.5 px-4 pb-2.5 text-label font-normal text-text-muted">
          {item.blocked
            ? 'Stays on this computer: your role is Tester.'
            : waitsFor.length
              ? `Stays on this computer with ${waitsFor.map(pick.nameOf).join(', ')}, which it needs.`
              : 'Stays on this computer this time.'}
        </p>
      )}
      {open && (
        <div id={panel} className="border-t border-border bg-bg px-4 py-3">
          <ItemDiffView diff={item.diff} />
        </div>
      )}
      </div>
    </li>
  );
}

/** BR-SYNC-13: a conflict, both versions side by side, and the choice (Keep mine warns whose changes it replaces). */
function ConflictCard({ item, choice, onChoose }: { item: SyncReviewItem; choice?: Resolution; onChoose: (r: Resolution) => void }) {
  const name = `choice-${item.key}`;
  const theirs = item.cloudChange === 'removed' ? `deleted it` : 'changed it';
  const yours = item.change === 'removed' ? 'you deleted it' : 'you changed it';
  return (
    <article className={cn('flex flex-col gap-3 rounded-card border bg-surface p-4', choice ? 'border-border' : 'border-cc-border')} aria-labelledby={`${name}-title`}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="outline">{moduleLabels[item.module]}</Chip>
        <h3 id={`${name}-title`} className="font-semibold">
          {item.name}
        </h3>
        <span className="text-text-muted">· {kindLabels[item.kind]}</span>
      </div>
      <p className="text-text-muted">
        {item.cloud ? `${item.cloud.by} ${theirs} in Sync #${item.cloud.sync} (${formatStarted(item.cloud.at)}), and ${yours} on this computer.` : `Changed in the cloud and on this computer.`}
      </p>
      <ItemDiffView diff={item.diff} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-label text-text-muted">Which version stays?</legend>
        <label className={cn('flex cursor-pointer items-start gap-2 rounded-control border px-3 py-2', choice === 'keep_mine' ? 'border-accent bg-accent-soft' : 'border-border')}>
          <input type="radio" name={name} checked={choice === 'keep_mine'} disabled={item.blocked} onChange={() => onChoose('keep_mine')} className="mt-1 h-4 w-4 accent-accent" />
          <span>
            <span className="font-medium">Keep mine</span> – overwrite the cloud with your version
            {item.blocked && <span className="block text-label font-normal text-text-muted">Not available: your role is Tester.</span>}
            {choice === 'keep_mine' && item.replaces.length > 0 && <span className="block text-label font-normal text-cc-text">This replaces changes by {item.replaces.join(' and ')}. They can bring them back from Sync history.</span>}
          </span>
        </label>
        <label className={cn('flex cursor-pointer items-start gap-2 rounded-control border px-3 py-2', choice === 'take_cloud' ? 'border-accent bg-accent-soft' : 'border-border')}>
          <input type="radio" name={name} checked={choice === 'take_cloud'} onChange={() => onChoose('take_cloud')} className="mt-1 h-4 w-4 accent-accent" />
          <span>
            <span className="font-medium">Take cloud</span> – discard your changes to this {kindLabels[item.kind].toLowerCase()}
          </span>
        </label>
      </fieldset>
    </article>
  );
}
