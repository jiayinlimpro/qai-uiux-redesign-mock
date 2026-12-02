import type { ID, Result } from '@/data/types';

/** BR-KEEP-01: every screenshot a set of results points to, each browser's steps included (to measure the space used). */
export function screenshotIdsOf(results: Pick<Result, 'steps' | 'perBrowser'>[]): Set<ID> {
  const ids = new Set<ID>();
  for (const r of results) {
    for (const s of r.steps) if (s.screenshotId) ids.add(s.screenshotId);
    for (const b of r.perBrowser) for (const s of b.steps ?? []) if (s.screenshotId) ids.add(s.screenshotId);
  }
  return ids;
}
