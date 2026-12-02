/**
 * D91, D95: the default world (demo scenario 1, docs/16-cloud.md). Built with the same sync engine the app uses:
 * Sam's desktop is the classic seed; Sam connected qcfixer.com (the first sync sent suites, environments, knowledge and
 * results); Ali got the project from the cloud, ran it for three weeks and connected Client Retail Portal (D93,
 * dashboardSeed.ts); Sam synced since. Nadia (Workspace admin), Mei (Viewer) and Omar (Workspace viewer, in no project) have empty desktops.
 */
import { createSeed, LOCAL_PROFILE_ID, type MockDb } from './seed';
import type { ID } from '../types';
import { audit, checkCloud, connectProject, desktopOf, syncProject } from './syncEngine';
import { ALI, DEMO_USERS, MEI, NADIA, OMAR, SAM, userName, type MockWorld } from './world';
import { addTeamHistory } from './dashboardSeed';

export const QC = 'p-qcfixer';
export const CLOUD_QC = 'cp-qcfixer';
const CLOUD_CREATED_AT = '2026-11-05T17:00:00.000Z';
const CONNECTED_AT = '2026-11-05T17:25:00.000Z';
const ALI_GOT_PROJECT_AT = '2026-11-06T09:00:00.000Z';

/** A desktop with settings and providers but no projects (QAI installed, nothing opened yet). */
export function emptyDesktop(): MockDb {
  return {
    ...createSeed(),
    projects: [],
    accounts: [],
    knowledge: [],
    suites: [],
    tests: [],
    runs: [],
    results: [],
    chats: [],
    accountPasswords: {},
    replacedTests: {},
    simulatedTurns: {},
    sync: {},
  };
}

export function createWorld(now: string = new Date().toISOString()): MockWorld {
  const sam = createSeed();
  const qc = sam.projects.find((p) => p.id === QC)!;
  const w: MockWorld = {
    seedVersion: sam.seedVersion,
    currentUserId: SAM,
    desktops: { [SAM]: sam, [ALI]: emptyDesktop(), [NADIA]: emptyDesktop(), [MEI]: emptyDesktop(), [OMAR]: emptyDesktop() },
    cloud: {
      users: structuredClone(DEMO_USERS),
      settings: { projectCreation: 'everyone' }, // D110: the default; a Workspace admin can limit it to admins
      projects: [
        {
          id: CLOUD_QC,
          name: qc.name,
          createdAt: CLOUD_CREATED_AT,
          createdBy: NADIA,
          members: [
            { userId: NADIA, role: 'admin' },
            { userId: SAM, role: 'editor' },
            { userId: ALI, role: 'editor' },
            { userId: MEI, role: 'viewer' },
          ],
        },
      ],
      revisions: [],
      syncs: [],
      runs: [],
      results: [],
    },
  };

  // D118: each computer's profile is its person's QAI Cloud account (signed in, linked); seed records made "on this
  // computer" belong to Sam.
  for (const [userId, db] of Object.entries(w.desktops)) linkProfile(db, userId, userName(w, userId));

  // Sam connected the project: the first sync sent every suite, environment, platform, account and knowledge item, and
  // the results of the runs that had ended (BR-SYNC-17).
  connectProject(w, SAM, QC, CLOUD_QC, CONNECTED_AT);

  // Ali got the project from the cloud (same project id on his computer, so scenarios can name it): everything synced down.
  const ali = desktopOf(w, ALI);
  ali.projects = [{ ...structuredClone(qc), environments: [], platforms: [], cloud: { cloudProjectId: CLOUD_QC, name: qc.name, connectedAt: ALI_GOT_PROJECT_AT } }];
  ali.sync = { [QC]: { items: {}, pushedResultIds: [] } };
  syncProject(w, ALI, QC, {}, ALI_GOT_PROJECT_AT);
  audit(w, ALI, ALI_GOT_PROJECT_AT, { action: 'project_connected', cloudProjectId: CLOUD_QC, projectName: qc.name, got: true }); // D128
  // D103: passwords never travel; Ali entered them on his computer after getting the project.
  ali.accountPasswords = { ...sam.accountPasswords };
  for (const a of ali.accounts) a.hasPassword = ali.accountPasswords[a.id] !== undefined;

  // D93: the team's history since (Ali's runs, a second project), dated relative to now; Sam has synced it.
  addTeamHistory(w, new Date(now));
  syncProject(w, SAM, QC, {}, now);

  checkCloud(w, SAM, QC, now);
  checkCloud(w, ALI, QC, now);
  seedAuditHistory(w);
  return w;
}

/** D128: each cloud project's creation and first members, dated when it was created (the rest is recorded as it happens). */
function seedAuditHistory(w: MockWorld): void {
  const before = w.cloud.audit ?? [];
  w.cloud.audit = [];
  for (const p of w.cloud.projects) {
    audit(w, p.createdBy, p.createdAt, { action: 'project_created', cloudProjectId: p.id, projectName: p.name });
    for (const m of p.members.filter((x) => x.userId !== p.createdBy)) {
      audit(w, p.createdBy, p.createdAt, { action: 'member_added', cloudProjectId: p.id, projectName: p.name, targetId: m.userId, targetName: userName(w, m.userId), role: m.role });
    }
  }
  for (const e of before) w.cloud.audit.push({ ...e, id: `audit-${String(w.cloud.audit.length + 1).padStart(6, '0')}` });
}

/** D118: link a computer's profile to a QAI Cloud user; records made by the unlinked profile become theirs (who, not name). */
export function linkProfile(db: MockDb, userId: ID, name: string): void {
  const from = db.globalSettings.profile?.id ?? LOCAL_PROFILE_ID;
  db.globalSettings = { ...db.globalSettings, profile: { id: userId, name } };
  const swap = <T extends { byId?: ID }>(x: T | undefined): T | undefined => (x && x.byId === from ? { ...x, byId: userId } : x);
  db.results = db.results.map((r) => ({
    ...r,
    ...(r.overrides ? { overrides: r.overrides.map((o) => swap(o)!) } : {}),
    ...(r.knownIssue ? { knownIssue: swap(r.knownIssue)! } : {}),
    ...(r.knownIssueHistory ? { knownIssueHistory: r.knownIssueHistory.map((h) => swap(h)!) } : {}),
    ...(r.recordedBy ? { recordedBy: swap(r.recordedBy)! } : {}),
  }));
  db.tests = db.tests.map((t) => (t.locationChange ? { ...t, locationChange: swap(t.locationChange)! } : t));
}
