import type { ItemDiff } from '@/data/api';
import { suiteDiff } from '@/lib/syncRules';
import { cn } from '@/lib/utils';
import { SuiteDiffView } from './SuiteContentViews';

/**
 * D95: one item's two states side by side (sync review, conflicts, Sync history). A suite reads test by test
 * (SuiteDiffView); an environment, platform, account or knowledge item reads field by field. Differences are
 * highlighted; a side without the item says so. Passwords are never shown, only that they changed.
 */
export function ItemDiffView({ diff }: { diff: ItemDiff }) {
  if (diff.type === 'suite') {
    return <SuiteDiffView diff={suiteDiff(diff.left, diff.right, (id) => diff.knowledgeNames[id])} mineLabel={diff.leftLabel} cloudLabel={diff.rightLabel} />;
  }
  const cell = (value: string, changed: boolean, missing: boolean, label: string) =>
    missing ? (
      <span className="text-text-muted">Not in {label.toLowerCase()}</span>
    ) : (
      <span className={cn('whitespace-pre-line break-words', changed && 'rounded-sm bg-cc-fill px-1 py-0.5 text-cc-text')}>{value || <span className="text-text-muted">—</span>}</span>
    );
  const shown = diff.leftMissing || diff.rightMissing ? diff.fields : diff.fields.filter((f) => f.changed || f.label === 'Name' || f.label === 'Role');
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full text-left text-dense">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-label">
            <th scope="col" className="w-40 px-4 py-2">
              <span className="sr-only">Field</span>
            </th>
            <th scope="col" className="px-4 py-2">
              {diff.leftLabel}
            </th>
            <th scope="col" className="px-4 py-2">
              {diff.rightLabel}
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((f) => (
            <tr key={f.label} className="border-b border-border last:border-b-0 align-top">
              <th scope="row" className="px-4 py-2 text-label text-text-muted">
                {f.label}
              </th>
              <td className="px-4 py-2">{cell(f.mine, f.changed, diff.leftMissing, diff.leftLabel)}</td>
              <td className="px-4 py-2">{cell(f.cloud, f.changed, diff.rightMissing, diff.rightLabel)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
