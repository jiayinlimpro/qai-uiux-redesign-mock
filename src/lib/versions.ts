/**
 * QAI versions and updates (D122, BR-UPDATE). Pure helpers; the data layer knows this computer's version.
 */

/** BR-UPDATE-01: compare dotted versions part by part as numbers ("3.10.0" is newer than "3.9.2"). Negative: a is older. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * BR-UPDATE-02: a project export or backup made by a newer QAI, in a file format this QAI doesn't know, is refused
 * whole ("Update QAI to import it"), never half-imported. Files without a format number are format 1.
 */
export function canReadFormat(fileFormat: unknown, supported: number): boolean {
  const n = typeof fileFormat === 'number' && Number.isFinite(fileFormat) ? fileFormat : 1;
  return n <= supported;
}

/** BR-UPDATE-03: QAI restarts to update only when no AI run is running on this computer (a manual run is saved as you go). */
export function runBlockingRestart<R extends { state: string; manual?: unknown; number: number }>(runs: R[]): R | undefined {
  return runs.find((r) => r.state === 'running' && !r.manual);
}

/** BR-UPDATE-04 (QAI Cloud): a desktop older than QAI Cloud's minimum version doesn't sync; everything local keeps working. */
export function needsUpdateToSync(version: string, minimum: string | undefined): boolean {
  return minimum !== undefined && compareVersions(version, minimum) < 0;
}

/** Prototype: the next version after this one (the update the mock "downloads"). */
export function nextMinorVersion(v: string): string {
  const [major = 0, minor = 0] = v.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return `${major}.${minor + 1}.0`;
}
