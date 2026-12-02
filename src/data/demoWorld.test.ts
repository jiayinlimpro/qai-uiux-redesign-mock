/**
 * Cross-check (2026-12-02): the demo world obeys the rules in every demo scenario: Known issue only on failures (BR-ACTION-02),
 * who by id on every decision (D118), manual results record the tester (D113), teammates' runs finished (BR-SYNC-11),
 * screenshotsAt only on teammates' runs (D108), audit entries and members point at real people and projects (D128), and the
 * audit log agrees with each member's current role (D130).
 */
import { buildScenario, DEMO_SCENARIOS } from './mock/scenarios';
import type { MockWorld } from './mock/world';

function problems(w: MockWorld): string[] {
  const out: string[] = [];
  const users = new Set(w.cloud.users.map((u) => u.id));
  const places = [...Object.entries(w.desktops).map(([id, db]) => ({ where: `desktop ${id}`, runs: db.runs, results: db.results, db })), { where: 'cloud', runs: w.cloud.runs, results: w.cloud.results, db: null }];
  for (const p of places) {
    const runIds = new Set(p.runs.map((r) => r.id));
    for (const r of p.results) {
      if (!runIds.has(r.runId)) out.push(`${p.where}: result ${r.id} has no run`);
      if (r.knownIssue && !(r.status === 'failed' || r.status === 'couldnt_complete')) out.push(`${p.where}: ${r.id} Known issue on ${r.status}`);
      for (const o of r.overrides ?? []) if (!o.byId) out.push(`${p.where}: ${r.id} override without byId`);
      if (r.mode === 'manual' && !r.recordedBy) out.push(`${p.where}: manual ${r.id} without recordedBy`);
      if (r.knownIssue && !r.knownIssue.byId) out.push(`${p.where}: ${r.id} known issue without byId`);
    }
    for (const r of p.runs) {
      if (p.db && r.pulledAt && r.state === 'running') out.push(`${p.where}: pulled run ${r.id} still running`);
      if (p.db && r.screenshotsAt && !r.pulledAt) out.push(`${p.where}: own run ${r.id} has screenshotsAt`);
    }
    if (p.db) {
      const prof = p.db.globalSettings.profile;
      if (prof && !users.has(prof.id) && prof.id !== 'person-local') out.push(`${p.where}: profile ${prof.id} unknown`);
    }
  }
  for (const e of w.cloud.audit ?? []) {
    if (!users.has(e.byId)) out.push(`audit ${e.id}: unknown byId ${e.byId}`);
    if (e.cloudProjectId && !w.cloud.projects.some((p) => p.id === e.cloudProjectId) && e.action !== 'project_disconnected') out.push(`audit ${e.id}: unknown project ${e.cloudProjectId}`);
  }
  for (const p of w.cloud.projects) for (const m of p.members) if (!users.has(m.userId)) out.push(`project ${p.id}: member ${m.userId} unknown`);
  // D130: the audit log agrees with the members' current roles (the latest added / role-changed entry for each member).
  for (const p of w.cloud.projects) {
    for (const m of p.members.filter((x) => x.userId !== p.createdBy)) {
      const last = (w.cloud.audit ?? []).filter((e) => e.cloudProjectId === p.id && e.targetId === m.userId && (e.action === 'member_added' || e.action === 'member_role_changed')).at(-1);
      if (last && last.role !== m.role) out.push(`project ${p.id}: audit says ${m.userId} is ${last.role}, member is ${m.role}`);
    }
  }
  return out;
}

describe('demo world invariants', () => {
  for (const s of DEMO_SCENARIOS) {
    it(`scenario ${s.id}: ${s.title}`, () => {
      expect(problems(buildScenario(s.id).world)).toEqual([]);
    });
  }
});
