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

/** BR-KEEP-02 (QAI Cloud): the most space teammates' downloaded screenshots may take on a computer. */
export const TEAMMATE_SCREENSHOT_CACHE_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * BR-KEEP-02: teammates' screenshots are a cache. While they take more than `limit`, the runs opened longest ago lose
 * their screenshots first (they download again when opened); the run being opened (`keep`) always stays.
 */
export function runsToEvict(entries: { runId: ID; openedAt: string; bytes: number }[], limit: number, keep?: ID): ID[] {
  let total = entries.reduce((n, e) => n + e.bytes, 0);
  const out: ID[] = [];
  for (const e of [...entries].sort((a, b) => a.openedAt.localeCompare(b.openedAt))) {
    if (total <= limit) break;
    if (e.runId === keep) continue;
    out.push(e.runId);
    total -= e.bytes;
  }
  return out;
}
