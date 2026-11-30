import { useState } from 'react';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import type { SuiteContent, SyncedTest, TestData } from '@/data/types';
import { Chip } from '@/components/ui/chip';
import { browserLabels, sourceLabels } from '@/lib/labels';
import type { DiffRow, suiteDiff } from '@/lib/syncRules';
import { cn } from '@/lib/utils';

/**
 * Read-only views of a suite's synced content (D91, D95): QAI Cloud, the sync review and Sync history. Linked knowledge
 * reads as names (plain text).
 */

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h3 className="text-label text-text-muted">{title}</h3>
    <div className="mt-1">{children}</div>
  </section>
);

/** Definition tab, read-only: preconditions, steps, expected result, keywords, start page, browsers, linked knowledge. */
export function TestDefinitionView({ test, knowledgeName = () => undefined }: { test: SyncedTest; knowledgeName?: (id: string) => string | undefined }) {
  return (
    <div className="flex flex-col gap-4">
      {test.description && <Section title="Description">{test.description}</Section>}
      <Section title="Preconditions">{test.preconditions || <span className="text-text-muted">None</span>}</Section>
      <Section title="Steps">
        <ol className="flex flex-col gap-1.5">
          {test.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-label text-accent-soft-text">{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Expected result">{test.expectedResult || <span className="text-text-muted">Not set</span>}</Section>
      {test.expectedKeywords && (
        <Section title="Text that must appear">
          <span className="font-mono">{test.expectedKeywords}</span>
        </Section>
      )}
      {(test.startPage || test.browserPreference?.length) && (
        <Section title="More options">
          {test.startPage && <p>Start page: {test.startPage}</p>}
          {test.browserPreference?.length ? <p>Browser preference: {test.browserPreference.map((b) => browserLabels[b]).join(', ')}</p> : null}
        </Section>
      )}
      <Section title="Linked knowledge">
        {test.linkedKnowledge.length === 0 ? (
          <span className="text-text-muted">None</span>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {test.linkedKnowledge.map((id) => (
              <span key={id} className="inline-flex h-7 items-center gap-1.5 rounded-control border border-border bg-surface-muted px-2.5 text-label font-medium">
                <FileText aria-hidden="true" className="size-3.5 shrink-0 text-text-muted" />
                {knowledgeName(id) ?? 'A removed knowledge item'}
              </span>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/** Test data tab, read-only: one row per data row, the recorded row first. */
export function TestDataView({ testData }: { testData?: TestData }) {
  if (!testData || testData.rows.length === 0) return <p className="text-text-muted">No test data. This test runs once with the values in its steps.</p>;
  const fields = testData.fields.map((f) => f.name);
  return (
    <div className="overflow-x-auto rounded-card border border-border">
      <table className="w-full text-left text-dense">
        <thead>
          <tr className="border-b border-border bg-surface-muted">
            {['Row', ...fields, 'Expected', 'Page shows', 'Used'].map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 text-label text-text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...testData.rows]
            .sort((a, b) => a.index - b.index)
            .map((r) => (
              <tr key={r.id} className="border-b border-border last:border-b-0">
                <td className="px-3 py-2">
                  {r.index}
                  {r.index === 1 && <span className="ml-1 text-label font-normal text-text-muted">(recorded)</span>}
                </td>
                {fields.map((f) => (
                  <td key={f} className={cn('px-3 py-2', r.variedField === f && 'font-semibold')}>
                    {r.values[f] || <span className="text-text-muted">(empty)</span>}
                  </td>
                ))}
                <td className="px-3 py-2">{r.expected === 'accepted' ? 'Accepted' : 'Rejected'}</td>
                <td className="px-3 py-2">{r.pageShows ?? ''}</td>
                <td className="px-3 py-2">{r.use ? 'Yes' : 'No'}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

/** A revision's tests, each expandable to its definition and test data (revision history, read-only). */
export function SuiteContentList({ content }: { content: SuiteContent }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const tests = [...content.tests].sort((a, b) => a.testId.localeCompare(b.testId, undefined, { numeric: true }));
  if (tests.length === 0) return <p className="text-text-muted">No test cases in this version.</p>;
  return (
    <ul aria-label={`Test cases in ${content.name}`} className="divide-y divide-border rounded-card border border-border bg-surface">
      {tests.map((t) => {
        const isOpen = open.has(t.id);
        const panel = `rev-test-${t.id}`;
        return (
          <li key={t.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panel}
              onClick={() =>
                setOpen((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(t.id)) next.add(t.id);
                  return next;
                })
              }
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-hover"
            >
              {isOpen ? <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-muted" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />}
              <span className="shrink-0 font-mono text-label font-normal text-text-muted">{t.testId}</span>
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <Chip>v{t.version}</Chip>
            </button>
            {isOpen && (
              <div id={panel} className="flex flex-col gap-4 border-t border-border px-4 py-3">
                <p className="text-label font-normal text-text-muted">{sourceLabels[t.source]}</p>
                <TestDefinitionView test={t} />
                <Section title="Test data">
                  <TestDataView testData={t.testData} />
                </Section>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const stateText = (state: DiffRow['state'], left: string, right: string) =>
  ({ same: 'Same', changed: 'Changed', only_mine: `Only in ${left.toLowerCase()}`, only_cloud: `Only in ${right.toLowerCase()}` })[state];

/**
 * BR-SYNC-13: two states of a suite side by side (e.g. Yours | Cloud, or In the cloud now | After sync). Differences are
 * highlighted; unchanged tests are greyed and folded to one line ("Show unchanged" opens them). A side without the
 * test says so.
 */
export function SuiteDiffView({ diff, mineLabel, cloudLabel }: { diff: ReturnType<typeof suiteDiff>; mineLabel: string; cloudLabel: string }) {
  const [showSame, setShowSame] = useState(false);
  const same = diff.rows.filter((r) => r.state === 'same').length;
  const cell = (value: string, changed: boolean, missing: boolean, side: 'mine' | 'cloud') =>
    missing ? (
      <span className="text-text-muted">Not in {(side === 'mine' ? mineLabel : cloudLabel).toLowerCase()}</span>
    ) : (
      <span className={cn('whitespace-pre-line', changed && 'rounded-sm bg-cc-fill px-1 py-0.5 text-cc-text')}>{value || <span className="text-text-muted">—</span>}</span>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[minmax(7rem,10rem)_1fr_1fr] gap-x-4 rounded-card border border-border bg-surface-muted px-4 py-2 text-label">
        <span />
        <span>{mineLabel}</span>
        <span>{cloudLabel}</span>
      </div>
      {diff.suite.some((f) => f.changed) && (
        <section aria-label="Suite" className="rounded-card border border-border bg-surface px-4 py-3">
          {diff.suite
            .filter((f) => f.changed)
            .map((f) => (
              <div key={f.label} className="grid grid-cols-[minmax(7rem,10rem)_1fr_1fr] gap-x-4 py-1">
                <span className="text-label text-text-muted">{f.label}</span>
                {cell(f.mine, true, false, 'mine')}
                {cell(f.cloud, true, false, 'cloud')}
              </div>
            ))}
        </section>
      )}
      {diff.rows
        .filter((r) => r.state !== 'same' || showSame)
        .map((r) => {
          const grey = r.state === 'same';
          return (
            <section key={r.id} aria-label={`${r.testId} ${r.title}`} className={cn('rounded-card border border-border bg-surface', grey && 'opacity-60')}>
              <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
                <span className="font-mono text-label font-normal text-text-muted">{r.testId}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{r.title}</span>
                <Chip tone={r.state === 'same' ? 'neutral' : 'cc'}>{stateText(r.state, mineLabel, cloudLabel)}</Chip>
              </header>
              <div className="px-4 py-2">
                {r.fields
                  .filter((f) => r.state !== 'changed' || f.changed || f.label === 'Title')
                  .filter((f) => r.state === 'changed' || f.mine || f.cloud)
                  .map((f) => (
                    <div key={f.label} className="grid grid-cols-[minmax(7rem,10rem)_1fr_1fr] gap-x-4 py-1 text-dense">
                      <span className="text-label text-text-muted">{f.label}</span>
                      {cell(f.mine, f.changed, r.state === 'only_cloud', 'mine')}
                      {cell(f.cloud, f.changed, r.state === 'only_mine', 'cloud')}
                    </div>
                  ))}
              </div>
            </section>
          );
        })}
      {same > 0 && (
        <button type="button" onClick={() => setShowSame((v) => !v)} aria-expanded={showSame} className="self-start rounded-control text-label text-accent hover:underline">
          {showSame ? 'Hide' : 'Show'} {same} unchanged test {same === 1 ? 'case' : 'cases'}
        </button>
      )}
    </div>
  );
}
