/**
 * D91, D95: the default world (demo scenario 1, docs/16-cloud.md). Built with the same sync engine the app uses:
 * Sam's desktop is the classic seed; Sam connected qcfixer.com (the first sync sent suites, environments, knowledge and
 * results); Ali got the project from the cloud, ran it for three weeks and connected Client Retail Portal (D93,
 * dashboardSeed.ts); Sam synced since. Nadia (Workspace admin), Mei (Viewer) and Omar (Workspace viewer, in no project) have empty desktops.
 */
import { createSeed, type MockDb } from './seed';
import { checkCloud, connectProject, desktopOf, syncProject } from './syncEngine';
import { ALI, DEMO_USERS, MEI, NADIA, OMAR, SAM, type MockWorld } from './world';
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

  // Sam connected the project: the first sync sent every suite, environment, platform, account and knowledge item, and
  // the results of the runs that had ended (BR-SYNC-17).
  connectProject(w, SAM, QC, CLOUD_QC, CONNECTED_AT);

  // Ali got the project from the cloud (same project id on his computer, so scenarios can name it): everything synced down.
  const ali = desktopOf(w, ALI);
  ali.projects = [{ ...structuredClone(qc), environments: [], platforms: [], cloud: { cloudProjectId: CLOUD_QC, name: qc.name, connectedAt: ALI_GOT_PROJECT_AT } }];
  ali.sync = { [QC]: { items: {}, pushedResultIds: [] } };
  syncProject(w, ALI, QC, {}, ALI_GOT_PROJECT_AT);
  // D103: passwords never travel; Ali entered them on his computer after getting the project.
  ali.accountPasswords = { ...sam.accountPasswords };
  for (const a of ali.accounts) a.hasPassword = ali.accountPasswords[a.id] !== undefined;

  // D93: the team's history since (Ali's runs, a second project), dated relative to now; Sam has synced it.
  addTeamHistory(w, new Date(now));
  syncProject(w, SAM, QC, {}, now);

  checkCloud(w, SAM, QC, now);
  checkCloud(w, ALI, QC, now);
  return w;
}
