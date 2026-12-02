import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, Circle, Copy, ExternalLink, Eye, FileText, Paperclip, Save, X } from 'lucide-react';
import { finishManualRun, listAccounts, listLatestResults, listLibraryTests, listResults, listSuites, revealAccountPassword, saveManualResult, type ManualResultInput, type ManualStatus } from '@/data/api';
import type { Account, CcReason, FailReason, ID, Result, Run, TestCase } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Field, Input, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { Toast, type ToastMessage } from '@/components/ui/toast';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { StatusIcon } from '@/components/StatusIcon';
import { errorText } from '@/components/StatusLine';
import { useConfirm } from '@/components/useConfirm';
import { useAsync } from '@/app/hooks/useAsync';
import { useProject } from '@/app/projectContext';
import { copyText } from '@/app/clipboard';
import { formatFileSize, formatStarted, plural } from '@/lib/format';
import { reasonLabels, statusLabels } from '@/lib/labels';
import { MANUAL_REASONS, MANUAL_STATUSES, nextUntested, suggestedStatus, validateManualResult } from '@/lib/manualRules';
import { resultKnownIssue } from '@/lib/resultRules';
import { runName } from '@/lib/syncRules';
import { countByStatus } from '@/lib/status';
import { cn } from '@/lib/utils';
import { readProofFile } from '../6-1-run-results/proofFile';

type Mark = 'passed' | 'failed';
type Evidence = NonNullable<Result['evidence']>[number];

/**
 * 5.5 Manual testing (D113, BR-MANUAL; screens/06-runs.md): the run route while a manual run is in progress. Left: the
 * run's tests with their result so far. Right: the selected test (steps, expected result, the environment's addresses and
 * accounts) and the result form. Save and next moves to the next untested test; Finish run completes the run.
 */
export function ManualRunScreen({ run, onFinished }: { run: Run; onFinished: () => void }) {
  const project = useProject();
  const data = useAsync(
    async () => {
      const [results, tests, suites, accounts, latest] = await Promise.all([listResults(run.id), listLibraryTests(project.id), listSuites(project.id), listAccounts(project.id), listLatestResults(project.id)]);
      return { results, tests, suites, latest, accounts: accounts.filter((a) => a.environmentId === run.environmentId) };
    },
    [run.id, project.id],
    { keepPrevious: true },
  );
  const [selected, setSelected] = useState<ID | null>(run.progress.currentTestId ?? run.testIds[0] ?? null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (data.status === 'loading') return <LoadingState label="Loading the run…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load the run" message={data.error.message} onRetry={data.retry} />;
  const d = data.data;
  const byTest = new Map(d.results.map((r) => [r.testId, r]));
  const tested = new Set(byTest.keys());
  const counts = countByStatus(d.results);
  const untested = run.testIds.length - tested.size;
  const test = d.tests.find((t) => t.id === selected) ?? null;

  async function finish() {
    const ok =
      untested === 0 ||
      (await confirm({
        title: `Finish ${runName(run)}?`,
        confirmLabel: 'Finish run',
        body: <p>{plural(untested, 'test')} without a result will show as Not run. After you finish, results can only be changed by an override.</p>,
      }));
    if (!ok) return;
    setFinishing(true);
    setError(null);
    try {
      await finishManualRun(run.id);
      onFinished();
    } catch (e) {
      setError(errorText(e));
      setFinishing(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-surface px-6 pb-4 pt-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-h1">
            {runName(run)} · Testing manually
          </h1>
          <p className="text-text-muted">
            {run.scopeLabel} · {run.environment.name} · Tested on {run.manual?.testedOn} · Started {formatStarted(run.startedAt, new Date())}
          </p>
          <p aria-live="polite">
            <span className="font-semibold">
              {tested.size} of {plural(run.testIds.length, 'test')} tested
            </span>
            <span className="text-text-muted">
              {' '}
              · {counts.passed} passed · {counts.failed} failed · {counts.couldnt_complete} couldn’t complete
            </span>
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button icon={CheckCheck} variant={untested === 0 ? 'primary' : 'secondary'} disabled={finishing} onClick={() => void finish()}>
            {finishing ? 'Finishing…' : 'Finish run'}
          </Button>
          <p className="text-label font-normal text-text-muted">You can leave and come back; the run stays in progress.</p>
          {error && (
            <p role="alert" className="text-failed-text">
              Couldn't finish: {error}
            </p>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Tests in this run" className="w-80 shrink-0 overflow-auto border-r border-border bg-surface">
          <ul>
            {run.testIds.map((id) => {
              const t = d.tests.find((x) => x.id === id);
              const r = byTest.get(id);
              const on = id === selected;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    onClick={() => setSelected(id)}
                    className={cn('flex w-full items-start gap-2.5 border-b border-border px-4 py-2.5 text-left hover:bg-hover', on && 'bg-accent-soft')}
                  >
                    {r ? <StatusIcon status={r.status} className="mt-0.5" /> : <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-muted" />}
                    <span className="min-w-0">
                      <span className="block truncate">
                        <span className="font-mono text-label">{t?.testId ?? '(deleted test)'}</span> {t?.title}
                      </span>
                      <span className="block text-label font-normal text-text-muted">{r ? statusLabels[r.status] : 'Not tested yet'}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="min-w-0 flex-1 overflow-auto bg-bg">
          {test ? (
            <TestPanel
              key={test.id + (byTest.get(test.id)?.id ?? '')}
              run={run}
              test={test}
              suiteName={d.suites.find((s) => s.id === test.suiteId)?.name ?? 'Not in a suite'}
              accounts={d.accounts}
              known={resultKnownIssue(d.latest[test.id])}
              existing={byTest.get(test.id) ?? null}
              onSaved={(r) => {
                const now = new Set(tested).add(r.testId);
                const next = nextUntested(run.testIds, now, r.testId);
                setToast({ id: Date.now(), text: `${test.testId} saved as ${statusLabels[r.status]}${next ? '' : '. Every test has a result: finish the run when you’re ready.'}` });
                if (next) setSelected(next);
                data.retry();
              }}
            />
          ) : (
            <p className="p-6 text-text-muted">This test is no longer in the library, so it can't be tested. It will show as Not run.</p>
          )}
        </main>
      </div>
      {confirmDialog}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

function TestPanel({
  run,
  test,
  suiteName,
  accounts,
  known,
  existing,
  onSaved,
}: {
  run: Run;
  test: TestCase;
  suiteName: string;
  accounts: Account[];
  /** D116: the test's Known issue (from its latest result); a failure recorded here keeps it. */
  known: Result['knownIssue'];
  existing: Result | null;
  onSaved: (r: Result) => void;
}) {
  const openedAt = useRef(Date.now());
  const [status, setStatus] = useState<ManualStatus | null>(existing && existing.status !== 'not_run' ? existing.status : null);
  const [reason, setReason] = useState<FailReason | CcReason | ''>(existing?.reason ?? '');
  const [found, setFound] = useState(existing?.failure?.found ?? '');
  const [marks, setMarks] = useState<Map<number, Mark>>(() => new Map((existing?.steps ?? []).filter((s) => s.status === 'passed' || s.status === 'failed').map((s) => [s.index, s.status as Mark])));
  const [rowMarks, setRowMarks] = useState<Map<ID, Mark>>(() => new Map((existing?.dataRows ?? []).filter((r) => r.status === 'passed' || r.status === 'failed').map((r) => [r.rowId, r.status as Mark])));
  const [evidence, setEvidence] = useState<Evidence[]>(existing?.evidence ?? []);
  const [note, setNote] = useState(existing?.note ?? '');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rows = test.testData?.rows.filter((r) => r.use) ?? [];
  const steps = useMemo(() => [...marks].map(([index, s]) => ({ index, status: s })), [marks]);
  const errors = status ? validateManualResult({ status, ...(reason ? { reason } : {}), found }) : {};

  // BR-MANUAL-05: a step marked Failed makes the test Failed (unless Couldn't complete was chosen).
  useEffect(() => {
    setStatus((s) => suggestedStatus(s, steps));
  }, [steps]);
  // Couldn't complete has one reason; pick it. A reason that doesn't fit the status is cleared.
  useEffect(() => {
    if (status === 'couldnt_complete') setReason((r) => (MANUAL_REASONS.couldnt_complete.includes(r as CcReason) ? r : MANUAL_REASONS.couldnt_complete[0]!));
    else if (status === 'failed') setReason((r) => (MANUAL_REASONS.failed.includes(r as FailReason) ? r : ''));
  }, [status]);

  const toggle = <K,>(map: Map<K, Mark>, key: K, mark: Mark) => {
    const next = new Map(map);
    if (next.get(key) === mark) next.delete(key);
    else next.set(key, mark);
    return next;
  };

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setReading(true);
    setError(null);
    try {
      const read = await Promise.all([...files].map(async (f) => ({ name: f.name, ...(await readProofFile(f)) })));
      setEvidence((e) => [...e, ...read]);
    } catch (e) {
      setError(`Couldn't read the file: ${errorText(e)}`);
    } finally {
      setReading(false);
    }
  }

  async function save() {
    setTouched(true);
    if (!status || errors.found || errors.reason) return;
    setSaving(true);
    setError(null);
    const input: ManualResultInput = {
      status,
      ...(status !== 'passed' && reason ? { reason } : {}),
      ...(status !== 'passed' ? { found } : {}),
      steps,
      dataRows: [...rowMarks].map(([rowId, s]) => ({ rowId, status: s })),
      evidence,
      note,
      // Time on this test: since it was opened, plus any time from a result saved earlier in this run.
      durationMs: Date.now() - openedAt.current + (existing?.durationMs ?? 0),
    };
    try {
      onSaved(await saveManualResult(run.id, test.id, input));
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-4xl flex-col gap-4 p-6">
      <div>
        <p className="text-label text-text-muted">{suiteName}</p>
        <h2 className="text-h2">
          <span className="font-mono">{test.testId}</span> {test.title}
        </h2>
        <p className="mt-1 flex flex-wrap gap-2">
          <Chip>v{test.version}</Chip>
          {known && <Chip tone="cc">Known issue{known.ticketRef ? ` · ${known.ticketRef}` : ''} · a failure keeps it</Chip>}
          {existing && <Chip tone="info">Saved as {statusLabels[existing.status]}: you can change it until you finish the run</Chip>}
        </p>
      </div>

      <Where run={run} accounts={accounts} />

      <section aria-labelledby="steps-heading" className="rounded-card border border-border bg-surface p-4">
        <h3 id="steps-heading" className="font-semibold">
          Steps
        </h3>
        {test.preconditions && (
          <p className="mt-1 text-text-muted">
            <span className="font-semibold text-text">Preconditions:</span> {test.preconditions}
          </p>
        )}
        {test.startPage && (
          <p className="mt-1 text-text-muted">
            <span className="font-medium text-text">Start page:</span> {test.startPage}
          </p>
        )}
        <p className="mt-1 text-label font-normal text-text-muted">Marking steps is optional. A step marked Failed sets the result to Failed.</p>
        <ol className="mt-3 flex flex-col">
          {test.steps.map((text, i) => {
            const index = i + 1;
            const mark = marks.get(index);
            return (
              <li key={index} className="flex items-start gap-3 border-t border-border py-2.5 first:border-t-0">
                <span className="w-6 shrink-0 text-right font-mono text-label text-text-muted">{index}.</span>
                <span className="min-w-0 flex-1">{text}</span>
                <MarkButtons label={`Step ${index}`} mark={mark} onMark={(m) => setMarks((x) => toggle(x, index, m))} />
              </li>
            );
          })}
        </ol>
        {(test.expectedResult || test.expectedKeywords) && (
          <div className="mt-3 rounded-control border border-border bg-surface-muted px-3 py-2.5">
            <p className="text-label text-text-muted">Expected</p>
            {test.expectedResult && <p className="mt-1">{test.expectedResult}</p>}
            {test.expectedKeywords && <p className="mt-1 text-text-muted">Keywords: {test.expectedKeywords}</p>}
          </div>
        )}
      </section>

      {rows.length > 0 && test.testData && (
        <section aria-labelledby="rows-heading" className="rounded-card border border-border bg-surface p-4">
          <h3 id="rows-heading" className="font-semibold">
            Test data rows
          </h3>
          <p className="text-label font-normal text-text-muted">Optional: mark each row you tried.</p>
          <div className="mt-2 overflow-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="text-label text-text-muted">
                  <th scope="col" className="py-1.5 pr-3">
                    Row
                  </th>
                  {test.testData.fields.map((f) => (
                    <th key={f.name} scope="col" className="py-1.5 pr-3">
                      {f.name}
                    </th>
                  ))}
                  <th scope="col" className="py-1.5 pr-3">
                    Expected
                  </th>
                  <th scope="col" className="py-1.5">
                    <span className="sr-only">Result</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="py-1.5 pr-3 font-mono text-label">{row.index}</td>
                    {test.testData!.fields.map((f) => (
                      <td key={f.name} className="py-1.5 pr-3">
                        {row.values[f.name] || '—'}
                      </td>
                    ))}
                    <td className="py-1.5 pr-3">{row.expected === 'accepted' ? 'Accepted' : 'Rejected'}</td>
                    <td className="py-1.5">
                      <MarkButtons label={`Row ${row.index}`} mark={rowMarks.get(row.id)} onMark={(m) => setRowMarks((x) => toggle(x, row.id, m))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby="result-heading" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
        <h3 id="result-heading" className="font-semibold">
          Result
        </h3>
        <RadioGroup legend="Status" name={`status-${test.id}`} value={status ?? ('' as ManualStatus)} options={MANUAL_STATUSES.map((s) => ({ value: s, label: statusLabels[s] }))} onChange={setStatus} />
        {touched && !status && <p className="-mt-2 text-label text-failed-text">Choose a status.</p>}
        {status && status !== 'passed' && (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
            <Field label="Reason" error={touched ? errors.reason : undefined}>
              {(p) => (
                <Select {...p} value={reason} onChange={(e) => setReason(e.target.value as FailReason | CcReason)}>
                  {status === 'failed' && <option value="">Choose a reason</option>}
                  {MANUAL_REASONS[status].map((r) => (
                    <option key={r} value={r}>
                      {reasonLabels[r]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Found" hint="What actually happened" error={touched ? errors.found : undefined}>
              {(p) => <Textarea {...p} rows={3} value={found} placeholder="e.g. The phone number opens WhatsApp instead of the dialler" onChange={(e) => setFound(e.target.value)} />}
            </Field>
          </div>
        )}

        <div>
          <p className="mb-2 text-label text-text-muted">Evidence (optional)</p>
          {evidence.length > 0 && (
            <ul className="mb-2 flex flex-col gap-1.5">
              {evidence.map((e, i) => (
                <li key={`${e.name}-${i}`} className="flex items-center gap-3 rounded-control border border-border px-3 py-2">
                  {e.data && e.type.startsWith('image/') ? (
                    <img src={e.data} alt="" className="size-9 shrink-0 rounded object-cover" />
                  ) : (
                    <FileText aria-hidden="true" className="size-5 shrink-0 text-text-muted" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {e.name} <span className="text-label font-normal text-text-muted">· {formatFileSize(e.size)}</span>
                  </span>
                  <Button size="sm" iconOnly icon={X} aria-label={`Remove ${e.name}`} onClick={() => setEvidence((x) => x.filter((_, k) => k !== i))} />
                </li>
              ))}
            </ul>
          )}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-border px-3 py-1.5 hover:bg-hover focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
            <Paperclip aria-hidden="true" className="size-4" />
            {reading ? 'Reading…' : 'Add screenshots or files'}
            <input type="file" multiple className="sr-only" onChange={(e) => void addFiles(e.target.files).then(() => (e.target.value = ''))} />
          </label>
        </div>

        <Field label="Note (optional)">{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
          {error && (
            <p role="alert" className="mr-auto text-failed-text">
              {error}
            </p>
          )}
          <Button icon={Save} variant="primary" disabled={saving || reading} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save and next'}
          </Button>
        </div>
      </section>
    </div>
  );
}

/** Pass / Fail toggles for a step or a data row (optional marks, BR-MANUAL-05). Pressing the chosen one again clears it. */
function MarkButtons({ label, mark, onMark }: { label: string; mark: Mark | undefined; onMark: (m: Mark) => void }) {
  return (
    <span role="group" aria-label={label} className="inline-flex shrink-0 gap-1">
      <button
        type="button"
        aria-pressed={mark === 'passed'}
        aria-label={`${label}: passed`}
        onClick={() => onMark('passed')}
        className={cn('inline-flex size-7 items-center justify-center rounded-control border', mark === 'passed' ? 'border-passed-border bg-passed-fill text-passed-text' : 'border-border text-text-muted hover:bg-hover')}
      >
        <Check aria-hidden="true" className="size-4" />
      </button>
      <button
        type="button"
        aria-pressed={mark === 'failed'}
        aria-label={`${label}: failed`}
        onClick={() => onMark('failed')}
        className={cn('inline-flex size-7 items-center justify-center rounded-control border', mark === 'failed' ? 'border-failed-border bg-failed-fill text-failed-text' : 'border-border text-text-muted hover:bg-hover')}
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </span>
  );
}

/** Where to test: the environment's addresses and the accounts for it (passwords shown on request). */
function Where({ run, accounts }: { run: Run; accounts: Account[] }) {
  const [shown, setShown] = useState<Record<ID, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const platformName = (id: ID) => run.environment.platforms.find((p) => p.platformId === id)?.name ?? 'Platform';
  async function copy(key: string, text: string) {
    await copyText(text);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  }
  return (
    <section aria-labelledby="where-heading" className="rounded-card border border-border bg-surface p-4">
      <h3 id="where-heading" className="font-semibold">
        Where · {run.environment.name}
      </h3>
      <ul className="mt-2 flex flex-col gap-1">
        {run.environment.platforms.map((p) => (
          <li key={p.platformId} className="flex flex-wrap items-center gap-x-2">
            <span className="text-text-muted">{p.name}:</span>
            {p.url ? (
              <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline underline-offset-2">
                {p.url}
                <ExternalLink aria-hidden="true" className="size-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : (
              <span className="text-text-muted">No address for {run.environment.name}</span>
            )}
          </li>
        ))}
      </ul>
      {accounts.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Accounts for {run.environment.name}</caption>
          <thead>
            <tr className="text-label text-text-muted">
              <th scope="col" className="py-1.5 pr-3">
                Role
              </th>
              <th scope="col" className="py-1.5 pr-3">
                Platform
              </th>
              <th scope="col" className="py-1.5 pr-3">
                Username
              </th>
              <th scope="col" className="py-1.5">
                Password
              </th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id} className="border-t border-border">
                <td className="py-1.5 pr-3">{a.role}</td>
                <td className="py-1.5 pr-3">{platformName(a.platformId)}</td>
                <td className="py-1.5 pr-3">
                  <span className="font-mono text-label">{a.username}</span>{' '}
                  <Button size="sm" iconOnly icon={copied === `u-${a.id}` ? Check : Copy} aria-label={`Copy username for ${a.role}`} onClick={() => void copy(`u-${a.id}`, a.username)} />
                </td>
                <td className="py-1.5">
                  {!a.hasPassword ? (
                    <span className="text-text-muted">Not set</span>
                  ) : shown[a.id] ? (
                    <>
                      <span className="font-mono text-label">{shown[a.id]}</span>{' '}
                      <Button size="sm" iconOnly icon={copied === `p-${a.id}` ? Check : Copy} aria-label={`Copy password for ${a.role}`} onClick={() => void copy(`p-${a.id}`, shown[a.id]!)} />
                    </>
                  ) : (
                    <Button size="sm" icon={Eye} onClick={() => void revealAccountPassword(a.id).then((pw) => setShown((s) => ({ ...s, [a.id]: pw })))}>
                      Show
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
