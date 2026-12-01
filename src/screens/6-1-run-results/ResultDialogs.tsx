import { useState } from 'react';
import { FileText, Info, ShieldCheck, Tag, X } from 'lucide-react';
import { markKnownIssue, overrideResult } from '@/data/api';
import type { ID, Result, ResultOverride, TestCase } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, RadioGroup, Textarea } from '@/components/ui/field';
import { ReasonChip, StatusChip } from '@/components/StatusViews';
import { errorText } from '@/components/StatusLine';
import { formatFileSize, plural } from '@/lib/format';
import { statusLabels } from '@/lib/labels';
import { canCarryKnownIssue, validateOverride, verdictLabel } from '@/lib/resultRules';
import { cn } from '@/lib/utils';
import { readProofFile } from './proofFile';

type ProofFile = { name: string; file: NonNullable<ResultOverride['proofFile']> };

/**
 * 6.3 Override (dialog, 720 px), BR-ACTION-01: single result; a reason, and proof: a file, a link, or both (D99). The AI
 * verdict is kept for audit. `newer`: the test has a newer result, so this override changes only this run (BR-SYNC-10).
 * `syncs`: the project is connected, so the override goes to the team at once (D101; offline, when back online).
 */
export function OverrideDialog({
  result,
  label,
  newer,
  syncs,
  onClose,
  onSaved,
}: {
  result: Result;
  label: string;
  newer?: { label: string; status: Result['status'] };
  syncs?: boolean;
  onClose: () => void;
  onSaved: (r: Result) => void;
}) {
  const [status, setStatus] = useState<'passed' | 'failed'>(result.aiVerdict.status === 'passed' ? 'failed' : 'passed');
  const [reason, setReason] = useState('');
  const [proof, setProof] = useState<ProofFile | null>(null);
  const [reading, setReading] = useState(false);
  const [link, setLink] = useState('');
  const [linkTouched, setLinkTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const errors = validateOverride({ reason, proofName: proof?.name ?? '', proofLink: link });
  const ready = !errors.reason && !errors.proof && !errors.link && !reading;

  async function attach(f: File | undefined) {
    if (!f) return;
    setReading(true);
    setError(null);
    try {
      setProof({ name: f.name, file: await readProofFile(f) });
    } catch (e) {
      setError(`Couldn't read the file: ${errorText(e)}`);
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (!ready) return;
    setSaving(true);
    try {
      onSaved(await overrideResult(result.id, { status, reason, ...(proof ? { proofName: proof.name, proofFile: proof.file } : {}), ...(link.trim() ? { proofLink: link } : {}) }));
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  return (
    <Dialog
      title={`Override result · ${label}`}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button icon={ShieldCheck} type="submit" variant="primary" disabled={!ready || saving}>
            Save override
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <h3 className="text-label text-text-muted">{verdictLabel(result)} (kept for audit)</h3>
          <p className="mt-1 flex flex-wrap gap-1.5">
            <StatusChip status={result.aiVerdict.status} />
            {result.aiVerdict.reason && <ReasonChip reason={result.aiVerdict.reason} />}
          </p>
        </div>
        <RadioGroup
          legend="New status"
          name="override-status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'passed', label: 'Passed' },
            { value: 'failed', label: 'Failed' },
          ]}
        />
        <Field label="Reason" required>
          {(p) => <Textarea {...p} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. PM confirmed the WhatsApp link is intended." />}
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="text-label text-text-muted">
            Proof<span aria-hidden="true"> *</span> <span className="font-normal">(a file, a link, or both)</span>
          </legend>
          {proof ? (
            <div className="flex items-center gap-3 rounded-control border border-border bg-surface-muted p-2.5">
              {proof.file.data && proof.file.type.startsWith('image/') ? (
                <img src={proof.file.data} alt="" className="h-12 w-20 shrink-0 rounded-control border border-border bg-bg object-cover" />
              ) : (
                <FileText aria-hidden="true" className="size-5 shrink-0 text-text-muted" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block break-all font-medium">{proof.name}</span>
                <span className="block text-label font-normal text-text-muted">
                  {formatFileSize(proof.file.size)}
                  {proof.file.data ? '' : ' · Too large to keep in the prototype: only its name and size are saved'}
                </span>
              </span>
              <Button size="sm" variant="ghost" iconOnly aria-label={`Remove ${proof.name}`} onClick={() => setProof(null)}>
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void attach(e.dataTransfer.files[0]);
              }}
              className={cn('flex flex-wrap items-center justify-center gap-2 rounded-control border border-dashed p-4 text-text-muted', dragging ? 'border-accent bg-accent-soft' : 'border-border')}
            >
              {reading ? (
                'Reading the file…'
              ) : (
                <>
                  Drop a screenshot, video or file here, or
                  <label className="cursor-pointer rounded-control border border-border bg-surface px-3 py-1 font-semibold text-text focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:bg-hover">
                    Choose file
                    <input type="file" aria-label="Choose a proof file" className="sr-only" onChange={(e) => void attach(e.target.files?.[0])} />
                  </label>
                </>
              )}
            </div>
          )}
          <Field label="Link" hint="e.g. a ClickUp comment, an email or a chat message." {...(linkTouched && errors.link ? { error: errors.link } : {})}>
            {(p) => <Input {...p} type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} onBlur={() => setLinkTouched(true)} placeholder="https://" />}
          </Field>
        </fieldset>
        {newer && (
          <p className="flex items-start gap-2 rounded-control border border-border bg-surface-muted px-3 py-2 text-dense">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-muted" />
            <span>
              A newer result exists ({newer.label}, {statusLabels[newer.status]}). This override changes only this run, not the test’s status.
            </span>
          </p>
        )}
        <p className="text-label font-normal text-text-muted">
          The result shows who overrode it, with your reason and proof. The pass rate uses the new status.{syncs ? " It goes to your team now (if you're offline, as soon as you're back online)." : ''}
        </p>
        {error && (
          <p role="alert" className="text-failed-text">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/**
 * Known issue from Run results (result ⋯ or bulk bar; BR-ACTION-02): single or bulk, optional note and ticket reference.
 * D112: the selected results that failed or couldn't complete are labelled too; statuses never change (BR-STATUS-06).
 */
export function KnownIssueDialog({
  testIds,
  labels,
  results,
  onClose,
  onDone,
}: {
  testIds: ID[];
  labels: string[];
  results: Pick<Result, 'id' | 'status'>[];
  onClose: () => void;
  onDone: (tests: TestCase[]) => void;
}) {
  const [note, setNote] = useState('');
  const [ticketRef, setTicketRef] = useState('');
  const [error, setError] = useState<string | null>(null);
  const labelled = results.filter((r) => canCarryKnownIssue(r.status)).length;
  const single = testIds.length === 1;
  async function mark() {
    try {
      onDone(await markKnownIssue(testIds, { note, ticketRef }, { resultIds: results.map((r) => r.id) }));
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <Dialog
      title={testIds.length === 1 ? `Mark ${labels[0]} as a known issue` : `Mark ${plural(testIds.length, 'test')} as a known issue`}
      size="sm"
      onClose={onClose}
      onSubmit={() => void mark()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button icon={Tag} type="submit" variant="primary">
            Mark known issue
          </Button>
        </>
      }
    >
      <p className="text-text-muted">
        {single ? 'From now on, failures of this test are labelled “Known issue”' : `From now on, failures of these tests (${labels.join(', ')}) are labelled “Known issue”`}
        {labelled === 0 ? '.' : single ? ', and so is this result.' : `, and so ${labelled === 1 ? 'is the selected failing result' : `are the ${labelled} selected failing results`}.`}{' '}
        Statuses don't change; earlier results keep what they show.
      </p>
      <div className="mt-4 flex flex-col gap-4">
        <Field label="Note (optional)">{(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Field label="Ticket reference (optional)" hint="e.g. a ClickUp task ID">
          {(p) => <Input {...p} value={ticketRef} onChange={(e) => setTicketRef(e.target.value)} />}
        </Field>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-failed-text">
          {error}
        </p>
      )}
    </Dialog>
  );
}
