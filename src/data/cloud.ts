/**
 * D91, D95: the QAI Cloud and project sync part of the data layer (docs/16-cloud.md, BR-SYNC). Re-exported by api.ts,
 * so screens still import only from `data/api` (CLAUDE.md rule 1). All functions are async and typed.
 * The real product replaces this with calls to the QAI Cloud service; the shapes are what the screens need.
 */
import type {
  AuditEvent,
  AccountContent,
  CloudProject,
  EnvironmentContent,
  ID,
  KnowledgeContent,
  KnowledgeItem,
  PlatformContent,
  Project,
  ProjectRole,
  ProjectSyncStatus,
  Result,
  Run,
  ScriptContent,
  ItemRevision,
  SuiteContent,
  SuiteItemContent,
  TestContent,
  SyncChange,
  SyncContent,
  SyncItem,
  SyncKind,
  SyncedTest,
  TestCase,
  User,
  WorkspaceRole,
} from './types';
import { delay, getWorld, mutateWorld, setWorld } from './mock/store';
import { DEMO_SCENARIOS, buildScenario, type DemoScenario, type ScenarioOpen } from './mock/scenarios';
import { needsUpdateToSync, nextMinorVersion } from '@/lib/versions';
import {
  OfflineError,
  SignedOutError,
  appVersionOf,
  assertCloudReachable,
  audit,
  keepTeammateScreenshots,
  cloudBlock,
  bringBack,
  canSync,
  checkCloud,
  flushUploads,
  localSyncOf,
  cloudHeads,
  cloudNames,
  cloudProjectHasContent,
  connectProject,
  desktopOf,
  disconnectProject as disconnectIn,
  getProjectFromCloud as getProjectIn,
  itemStates,
  localNames,
  roleIn,
  syncProject as syncIn,
  syncStatus,
  type Resolution,
  type SyncOutcome,
} from './mock/syncEngine';
import { emptyDesktop } from './mock/cloudSeed';
import { userName, type MockWorld } from './mock/world';
import { accessLabel, canCreateProjects, canManageMembers, canSeeProject, managesWorkspace, projectRoleLabels, seesEveryProject } from '@/lib/accessRules';
import { isProjectNameTaken, uniqueProjectName } from '@/lib/projectRules';
import { NO_SUITE_ID, NO_SUITE_NAME, itemDiff, itemFields, itemKey, latestResultsByStart, reviewToken, runCodeFor, sendNeeds, type DiffField, type NameContext } from '@/lib/syncRules';
import {
  activityFeed,
  environmentOptions,
  recentlyTested,
  staleBySuite,
  summarize,
  testRows,
  weeklyTrend,
  type ActivityItem,
  type DashSummary,
  type StaleSuite,
  type TestRow,
  type TrendWeek,
} from '@/lib/dashboardRules';
import { countByStatus, countRunStatuses, type StatusCounts } from '@/lib/status';

export { OfflineError, SignedOutError, OutdatedAppError, NotConnectedError, NoSyncRoleError, NoAccessError, CloudProjectNotEmptyError, SyncChangedError } from './mock/syncEngine';
export type { DemoScenario, ScenarioOpen, Resolution, SyncOutcome };

const now = () => new Date().toISOString();

const me = (w: MockWorld) => w.cloud.users.find((u) => u.id === w.currentUserId)!;
/** The demo company's QAI Cloud workspace (D119: shown when signed in). */
const WORKSPACE_NAME = 'Example Co';

/** Names from this computer first, then the cloud (an item only on one side still has a name). */
function bothNames(a: NameContext, b: NameContext): NameContext {
  const pick = (k: keyof NameContext) => (id: ID) => a[k](id) ?? b[k](id);
  return { environment: pick('environment'), platform: pick('platform'), suite: pick('suite'), test: pick('test'), knowledge: pick('knowledge') };
}

// ---------- Sync on QAI Desktop › Projects (D95, BR-SYNC-02..06) ----------
/**
 * The sync status of every connected project on this computer (QAI Desktop › Projects). `refresh` checks the cloud first
 * (when Projects opens, and Check again; no background polling, D95); offline each shows the last known state.
 */
export async function listSyncStatuses(opts: { refresh?: boolean } = {}): Promise<ProjectSyncStatus[]> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      const db = desktopOf(w, w.currentUserId);
      if (opts.refresh) flushUploads(w, w.currentUserId, now()); // D101
      return db.projects
        .filter((p) => p.cloud)
        .map((p) => {
          if (opts.refresh && !cloudBlock(db, w)) checkCloud(w, w.currentUserId, p.id, now());
          return syncStatus(w, w.currentUserId, p.id)!;
        });
    }),
  );
}

/** One connected project's sync status (null when not connected). */
export async function getSyncStatus(projectId: ID, opts: { refresh?: boolean } = {}): Promise<ProjectSyncStatus | null> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      const db = desktopOf(w, w.currentUserId);
      const connected = Boolean(db.projects.find((p) => p.id === projectId)?.cloud);
      if (opts.refresh && connected && !cloudBlock(db, w)) {
        flushUploads(w, w.currentUserId, now()); // D101: anything that waited goes up first
        checkCloud(w, w.currentUserId, projectId, now());
      }
      return syncStatus(w, w.currentUserId, projectId);
    }),
  );
}

/** How one item reads side by side: a suite (test by test) or fields (environments, platforms, accounts, knowledge). */
export type ItemDiff =
  | { type: 'suite'; left?: SuiteContent; right?: SuiteContent; leftLabel: string; rightLabel: string; knowledgeNames: Record<ID, string> }
  | { type: 'fields'; fields: DiffField[]; leftLabel: string; rightLabel: string; leftMissing: boolean; rightMissing: boolean };

export interface SyncReviewItem extends SyncItem {
  diff: ItemDiff;
  /** D114 (BR-SYNC-22): send only: the keys of other items to send this one can't go without. */
  needs?: string[];
  /** conflict: whose cloud changes Keep mine replaces (names). */
  replaces: string[];
}
/** BR-SYNC-06: everything a Sync would do, for review before confirming. */
export interface SyncReview {
  status: ProjectSyncStatus;
  items: SyncReviewItem[];
  /** Pass back to syncProject: Sync refuses when anything changed since this review. */
  token: string;
}

/** Every knowledge item name either side knows (for linked knowledge in suite diffs). */
function knowledgeNameMap(w: MockWorld, projectId: ID, cloudProjectId: ID): Record<ID, string> {
  const out: Record<ID, string> = {};
  for (const h of cloudHeads(w, cloudProjectId).values()) if (h.kind === 'knowledge' && h.content) out[h.itemId] = (h.content as KnowledgeContent).name;
  for (const k of desktopOf(w, w.currentUserId).knowledge) if (k.projectId === projectId) out[k.id] = k.name;
  return out;
}

function diffOf(kind: SyncKind, left: SyncContent | undefined, right: SyncContent | undefined, labels: [string, string], ctx: NameContext, knowledgeNames: Record<ID, string>): ItemDiff {
  if (kind === 'test') {
    // D102: one test reads like a suite of one (its fields side by side), named by its suite.
    const asSuite = (c: SyncContent | undefined): SuiteContent | undefined => {
      if (!c) return undefined;
      const { suiteId, ...t } = c as TestContent;
      return { name: (suiteId ? ctx.suite(suiteId) : NO_SUITE_NAME) ?? 'A removed suite', idPrefix: '', tests: [t] };
    };
    const l = asSuite(left);
    const r = asSuite(right);
    return { type: 'suite', ...(l ? { left: l } : {}), ...(r ? { right: r } : {}), leftLabel: labels[0], rightLabel: labels[1], knowledgeNames };
  }
  return { type: 'fields', fields: itemDiff(kind, left, right, ctx), leftLabel: labels[0], rightLabel: labels[1], leftMissing: !left, rightMissing: !right };
}

/**
 * BR-SYNC-06 (D95): open the sync review. Checks the cloud first. Each item reads as a comparison: to send, the cloud
 * now vs after the sync; to get, this computer vs after the sync; a conflict, yours vs the cloud's (BR-SYNC-13).
 */
export async function getSyncReview(projectId: ID): Promise<SyncReview> {
  await delay();
  return structuredClone(
    mutateWorld((w): SyncReview => {
      checkCloud(w, w.currentUserId, projectId, now());
      const status = syncStatus(w, w.currentUserId, projectId);
      if (!status) throw new Error('This project is not connected to QAI Cloud.');
      const states = itemStates(w, w.currentUserId, projectId);
      const ctx = bothNames(localNames(desktopOf(w, w.currentUserId), projectId), cloudNames(w, status.cloudProjectId));
      const kn = knowledgeNameMap(w, projectId, status.cloudProjectId);
      const needs = sendNeeds(status.items, (k) => states.get(k)?.here, (k) => states.get(k)?.base);
      const items = status.items.map((i): SyncReviewItem => {
        const st = states.get(i.key)!;
        const diff =
          i.direction === 'send'
            ? diffOf(i.kind, st.base, st.here, ['In the cloud now', 'After sync'], ctx, kn)
            : i.direction === 'get'
              ? diffOf(i.kind, st.here, st.cloud, ['On this computer', 'After sync'], ctx, kn)
              : diffOf(i.kind, st.here, st.cloud, ['Yours', 'Cloud'], ctx, kn);
        return { ...i, diff, replaces: i.direction === 'conflict' ? st.replacedBy.map((id) => userName(w, id)) : [], ...(needs[i.key] ? { needs: needs[i.key] } : {}) };
      });
      return { status, items, token: reviewToken(status) };
    }),
  );
}

/**
 * BR-SYNC-04..06 (D95): Sync the whole project: get the team's changes and results, send this computer's as one
 * numbered sync with an optional note. Every conflict needs a choice; `token` from the review refuses a stale review.
 */
/** `hold` (D114, BR-SYNC-22): keys of items to send that stay on this computer this time (with what needs them). */
export async function syncProject(projectId: ID, opts: { resolutions?: Record<string, Resolution>; note?: string; token?: string; hold?: string[] } = {}): Promise<SyncOutcome> {
  await delay();
  return structuredClone(
    mutateWorld((w) =>
      syncIn(
        w,
        w.currentUserId,
        projectId,
        {
          ...(opts.resolutions ? { resolutions: opts.resolutions } : {}),
          ...(opts.note ? { note: opts.note } : {}),
          ...(opts.token !== undefined ? { expect: opts.token } : {}),
          ...(opts.hold?.length ? { hold: opts.hold } : {}),
        },
        now(),
      ),
    ),
  );
}

/** The person using this machine (Prototype menu › Acting as). */
export async function getCurrentUser(): Promise<User> {
  await delay();
  return structuredClone(me(getWorld()));
}

// ---------- QAI Cloud views (read-only) ----------
export interface CloudProjectSummary {
  project: CloudProject;
  /** Your role; null for a Workspace admin or Workspace viewer who is not a member. */
  role: ProjectRole | null;
  /** The chip on the card: your project role, or the workspace role that lets you see it (BR-SYNC-15, D97). */
  access: string;
  suites: number;
  tests: number;
  members: number;
  /** Member names, in the project's order (avatars on the card). */
  memberNames: string[];
  /** Latest status of each test in the cloud (BR-SYNC-10; never run = Not run): the card's health bar. */
  counts: StatusCounts;
  /** The newest sync that sent something (D95). */
  lastSync?: { by: string; at: string; number: number };
}
export interface CloudSuiteView {
  suiteId: ID;
  name: string;
  idPrefix: string;
  /** The sync that last changed this suite (D95: "Changed in Sync #12"). */
  sync: number;
  by: string;
  at: string;
}
export interface CloudProjectView {
  project: CloudProject;
  role: ProjectRole | null;
  /** The chip beside the name: your project role, or the workspace role that lets you see it (BR-SYNC-15, D97). */
  access: string;
  /** May manage members (project Admin or Workspace admin, BR-SYNC-15). */
  canManage: boolean;
  members: { user: User; role: ProjectRole }[];
  suites: CloudSuiteView[];
  tests: (SyncedTest & { suiteId: ID })[];
  /** Knowledge item names by id (linked knowledge reads as names). */
  knowledgeNames: Record<ID, string>;
  /** Latest result per test (newest run start, BR-SYNC-10). */
  latest: Record<ID, Result>;
  runs: Run[];
}

const workspaceRoleOf = (w: MockWorld): WorkspaceRole => me(w).workspaceRole;

function visibleProject(w: MockWorld, cloudProjectId: ID): CloudProject {
  const p = w.cloud.projects.find((x) => x.id === cloudProjectId);
  if (!p) throw new Error('Cloud project not found.');
  if (!canSeeProject(workspaceRoleOf(w), roleIn(w, cloudProjectId, w.currentUserId))) throw new Error("You're not a member of this cloud project.");
  return p;
}

/**
 * D102: every suite at its latest, with its tests, assembled from the suite items and the test items (Not in a suite for
 * tests without one). Its sync, by and at are the newest change of the suite or any of its tests.
 */
function latestSuites(w: MockWorld, cloudProjectId: ID): { itemId: ID; sync: number; by: ID; at: string; content: SuiteContent }[] {
  const heads = [...cloudHeads(w, cloudProjectId).values()].filter((r) => r.content);
  const groups = new Map<ID, { meta?: ItemRevision; tests: ItemRevision[] }>();
  for (const m of heads.filter((r) => r.kind === 'suite')) groups.set(m.itemId, { meta: m, tests: [] });
  for (const t of heads.filter((r) => r.kind === 'test')) {
    const sid = (t.content as TestContent).suiteId ?? NO_SUITE_ID;
    if (!groups.has(sid)) groups.set(sid, { tests: [] });
    groups.get(sid)!.tests.push(t);
  }
  return [...groups.entries()]
    .filter(([id, g]) => (id === NO_SUITE_ID ? g.tests.length > 0 : true))
    .map(([id, g]) => {
      const revs = [...(g.meta ? [g.meta] : []), ...g.tests];
      const newest = revs.sort((a, b) => b.sync - a.sync || (b.at > a.at ? 1 : -1))[0]!;
      const meta = (g.meta?.content as SuiteItemContent | undefined) ?? { name: id === NO_SUITE_ID ? NO_SUITE_NAME : 'A removed suite', idPrefix: '' };
      const tests = g.tests
        .map((t) => {
          const { suiteId: _s, ...rest } = t.content as TestContent;
          return rest;
        })
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return { itemId: id, sync: newest.sync, by: newest.by, at: newest.at, content: { name: meta.name, idPrefix: meta.idPrefix, tests } };
    });
}

/** The newest sync of a cloud project that sent something. */
const lastSyncOf = (w: MockWorld, cloudProjectId: ID) => w.cloud.syncs.filter((x) => x.cloudProjectId === cloudProjectId).sort((a, b) => b.number - a.number)[0];

/**
 * BR-SYNC-15: the cloud projects this person sees (members; Workspace admins and Workspace viewers see all, D97). The one
 * place that decides it, so every QAI Cloud screen agrees.
 */
function visibleProjects(w: MockWorld): CloudProject[] {
  const ws = workspaceRoleOf(w);
  const seen = seesEveryProject(ws) ? w.cloud.projects : w.cloud.projects.filter((p) => canSeeProject(ws, roleIn(w, p.id, w.currentUserId)));
  return [...seen].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })); // D131: A→Z, any case
}
/** D131: the longest cloud project name. */
export const CLOUD_PROJECT_NAME_MAX = 100;

/** BR-SYNC-15: the cloud projects this person sees. */
export async function listCloudProjects(): Promise<CloudProjectSummary[]> {
  await delay();
  const w = getWorld();
  const projects = visibleProjects(w);
  return structuredClone(
    projects.map((project) => {
      const suites = latestSuites(w, project.id);
      const last = lastSyncOf(w, project.id);
      const runs = w.cloud.runs.filter((r) => r.projectId === project.id);
      const runIds = new Set(runs.map((r) => r.id));
      const latest = latestResultsByStart(
        w.cloud.results.filter((r) => runIds.has(r.runId)),
        new Map(runs.map((r) => [r.id, r.startedAt])),
      );
      const testIds = suites.flatMap((s) => s.content.tests.map((t) => t.id));
      return {
        project,
        role: roleIn(w, project.id, w.currentUserId) ?? null,
        access: accessLabel(workspaceRoleOf(w), roleIn(w, project.id, w.currentUserId)),
        suites: suites.filter((s) => s.itemId !== NO_SUITE_ID).length, // Not in a suite is not a suite (D98)
        tests: testIds.length,
        members: project.members.length,
        memberNames: project.members.map((m) => userName(w, m.userId)),
        counts: countByStatus(testIds.map((id) => ({ status: latest[id]?.status ?? 'not_run' }))),
        ...(last ? { lastSync: { by: userName(w, last.by), at: last.at, number: last.number } } : {}),
      };
    }),
  );
}

/** QAI Cloud › project: every suite at its latest revision, with the results the History tab shows. Read-only. */
export async function getCloudProjectView(cloudProjectId: ID): Promise<CloudProjectView> {
  await delay();
  const w = getWorld();
  const project = visibleProject(w, cloudProjectId);
  // D98: Not in a suite last, as in QAI Desktop.
  const suites = latestSuites(w, cloudProjectId).sort((a, b) => Number(a.itemId === NO_SUITE_ID) - Number(b.itemId === NO_SUITE_ID) || a.content.name.localeCompare(b.content.name, undefined, { numeric: true }));
  const runs = w.cloud.runs.filter((r) => r.projectId === cloudProjectId);
  const runIds = new Set(runs.map((r) => r.id));
  const results = w.cloud.results.filter((r) => runIds.has(r.runId));
  const role = roleIn(w, cloudProjectId, w.currentUserId) ?? null;
  const knowledgeNames: Record<ID, string> = {};
  for (const h of cloudHeads(w, cloudProjectId).values()) if (h.kind === 'knowledge' && h.content) knowledgeNames[h.itemId] = (h.content as KnowledgeContent).name;
  return structuredClone({
    project,
    role,
    access: accessLabel(workspaceRoleOf(w), role),
    canManage: canManageMembers(workspaceRoleOf(w), role),
    members: project.members.map((m) => ({ user: w.cloud.users.find((u) => u.id === m.userId)!, role: m.role })).filter((m) => m.user),
    suites: suites.map((r) => ({ suiteId: r.itemId, name: r.content.name, idPrefix: r.content.idPrefix, sync: r.sync, by: userName(w, r.by), at: r.at })),
    tests: suites.flatMap((r) => r.content.tests.map((t) => ({ ...t, suiteId: r.itemId }))),
    knowledgeNames,
    latest: latestResultsByStart(results, new Map(runs.map((r) => [r.id, r.startedAt]))),
    runs,
  });
}

/** A test's results in the cloud, newest run start first (QAI Cloud › History tab). */
export async function getCloudTestHistory(cloudProjectId: ID, testId: ID): Promise<Result[]> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  const start = new Map(w.cloud.runs.filter((r) => r.projectId === cloudProjectId).map((r) => [r.id, r.startedAt]));
  return structuredClone(w.cloud.results.filter((r) => r.testId === testId && start.has(r.runId)).sort((a, b) => ((start.get(b.runId) ?? '') > (start.get(a.runId) ?? '') ? 1 : -1)));
}

// ---------- QAI Cloud › Runs (D98) ----------
export interface CloudRunSummary {
  run: Run;
  /** Statuses of the run's tests (a test it stopped before is Not run, BR-STATUS-01). */
  counts: StatusCounts;
}
/** One run in QAI Cloud with what Run results needs, read-only. Tests are the cloud's latest, as library tests. */
export interface CloudRunDetail {
  run: Run;
  results: Result[];
  tests: TestCase[];
  suites: { id: ID; name: string }[];
  knowledge: KnowledgeItem[];
  runs: Run[];
}

const cloudRunsOf = (w: MockWorld, cloudProjectId: ID) => w.cloud.runs.filter((r) => r.projectId === cloudProjectId);

/** D98: every run the team synced, newest first (BR-SYNC-09: runs travel with their results). */
export async function listCloudRuns(cloudProjectId: ID): Promise<CloudRunSummary[]> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  const runs = [...cloudRunsOf(w, cloudProjectId)].sort((a, b) => (b.startedAt > a.startedAt ? 1 : b.startedAt < a.startedAt ? -1 : 0));
  return structuredClone(runs.map((run) => ({ run, counts: countRunStatuses(run.testIds, w.cloud.results.filter((r) => r.runId === run.id)) })));
}

/** D98: one synced run, whole (steps, evidence, AI thoughts, logs), with the cloud's tests, suites and knowledge. */
export async function getCloudRun(cloudProjectId: ID, runId: ID): Promise<CloudRunDetail> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  const run = cloudRunsOf(w, cloudProjectId).find((r) => r.id === runId);
  if (!run) throw new Error('This run is not in QAI Cloud.');
  const heads = [...cloudHeads(w, cloudProjectId).values()];
  const scripts = new Map(heads.filter((h) => h.kind === 'script' && h.content).map((h) => [h.itemId, h.content as ScriptContent]));
  const suites = latestSuites(w, cloudProjectId);
  const tests: TestCase[] = suites.flatMap((s) =>
    s.content.tests.map((t) => {
      const sc = scripts.get(t.id);
      return {
        ...structuredClone(t),
        projectId: cloudProjectId,
        suiteId: s.itemId === NO_SUITE_ID ? null : s.itemId,
        location: 'suites' as const,
        isNew: false,
        script: sc ? { state: 'recorded' as const, at: sc.at, ...(sc.version !== undefined ? { version: sc.version } : {}), ...(sc.by ? { by: sc.by } : {}), ...(sc.fromRunId ? { fromRunId: sc.fromRunId } : {}) } : { state: 'none' as const },
      };
    }),
  );
  const knowledge: KnowledgeItem[] = heads.filter((h) => h.kind === 'knowledge' && h.content).map((h) => ({ id: h.itemId, projectId: cloudProjectId, ...structuredClone(h.content as KnowledgeContent) }));
  return structuredClone({
    run,
    results: w.cloud.results.filter((r) => r.runId === runId),
    tests,
    suites: suites.filter((s) => s.itemId !== NO_SUITE_ID).map((s) => ({ id: s.itemId, name: s.content.name })),
    knowledge,
    runs: cloudRunsOf(w, cloudProjectId),
  });
}

/** QAI Cloud › Environments (D95): what the team synced, read-only. Passwords are never shown. */
export interface CloudEnvironments {
  environments: { id: ID; name: string }[];
  platforms: { id: ID; name: string; urls: Record<ID, string | null> }[];
  accounts: { id: ID; role: string; platform: string; environment: string; username: string }[];   // D103: no passwords in the cloud
  lastChange?: { by: string; at: string; sync: number };
}
export async function getCloudEnvironments(cloudProjectId: ID): Promise<CloudEnvironments> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  const heads = [...cloudHeads(w, cloudProjectId).values()].filter((r) => r.content);
  const of = <T>(kind: SyncKind) => heads.filter((r) => r.kind === kind).map((r) => ({ id: r.itemId, c: r.content as T }));
  const environments = of<EnvironmentContent>('environment').sort((a, b) => a.c.order - b.c.order);
  const platforms = of<PlatformContent>('platform').sort((a, b) => a.c.order - b.c.order);
  const envName = (id: ID) => environments.find((e) => e.id === id)?.c.name ?? 'Removed environment';
  const last = w.cloud.revisions.filter((r) => r.cloudProjectId === cloudProjectId && ['environment', 'platform', 'account'].includes(r.kind)).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  return structuredClone({
    environments: environments.map((e) => ({ id: e.id, name: e.c.name })),
    platforms: platforms.map((p) => ({ id: p.id, name: p.c.name, urls: p.c.urls })),
    accounts: of<AccountContent>('account').map((a) => ({
      id: a.id,
      role: a.c.role,
      platform: platforms.find((p) => p.id === a.c.platformId)?.c.name ?? 'Removed platform',
      environment: envName(a.c.environmentId),
      username: a.c.username,
    })),
    ...(last ? { lastChange: { by: userName(w, last.by), at: last.at, sync: last.sync } } : {}),
  });
}

/** QAI Cloud › Knowledge (D95): every knowledge item the team synced, read-only. */
export interface CloudKnowledgeItem {
  id: ID;
  name: string;
  fields: { label: string; value: string }[];
  changed: { by: string; at: string; sync: number };
}
export async function getCloudKnowledge(cloudProjectId: ID): Promise<CloudKnowledgeItem[]> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  const ctx = cloudNames(w, cloudProjectId);
  return structuredClone(
    [...cloudHeads(w, cloudProjectId).values()]
      .filter((r) => r.kind === 'knowledge' && r.content)
      .map((r) => ({
        id: r.itemId,
        name: (r.content as KnowledgeContent).name,
        fields: itemFields('knowledge', r.content!, ctx).filter((f) => f.label !== 'Name'),
        changed: { by: userName(w, r.by), at: r.at, sync: r.sync },
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
}

/** One entry of Sync history (D95, BR-SYNC-16): a sync that sent something. */
export interface SyncHistoryEntry {
  number: number;
  by: string;
  at: string;
  note?: string;
  changes: (SyncChange & { key: string })[];
  results: number;
  /** D99: result decisions this sync sent (BR-SYNC-19). */
  decisions?: number;
}
/** Sync history of a cloud project, newest first (QAI Desktop and QAI Cloud). */
export async function getSyncHistory(cloudProjectId: ID): Promise<SyncHistoryEntry[]> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  return structuredClone(
    w.cloud.syncs
      .filter((x) => x.cloudProjectId === cloudProjectId)
      .sort((a, b) => b.number - a.number)
      .map((x) => ({
        number: x.number,
        by: userName(w, x.by),
        at: x.at,
        ...(x.note ? { note: x.note } : {}),
        changes: x.changes.map((c) => ({ ...c, key: itemKey(c.kind, c.itemId) })),
        results: x.results,
      })),
  );
}

/** What one change in a sync did: the item before (its previous revision) and after (this sync's). */
export async function getSyncChange(cloudProjectId: ID, syncNumber: number, key: string): Promise<ItemDiff> {
  await delay();
  const w = getWorld();
  visibleProject(w, cloudProjectId);
  const revs = w.cloud.revisions.filter((r) => r.cloudProjectId === cloudProjectId && itemKey(r.kind, r.itemId) === key).sort((a, b) => a.number - b.number);
  const i = revs.findIndex((r) => r.sync === syncNumber);
  if (i < 0) throw new Error('That change is not in this sync.');
  const after = revs[i]!;
  const before = revs[i - 1];
  const kn: Record<ID, string> = {};
  for (const h of cloudHeads(w, cloudProjectId).values()) if (h.kind === 'knowledge' && h.content) kn[h.itemId] = (h.content as KnowledgeContent).name;
  return structuredClone(diffOf(after.kind, before?.content, after.content, ['Before', `After Sync #${syncNumber}`], cloudNames(w, cloudProjectId), kn));
}

/**
 * QAI Desktop › Sync history › Bring this version back: the item here becomes its state in that sync; the next Sync sends it.
 * D131: `changed` is false when the item was already as it was then (nothing added to send).
 */
export async function bringBackVersion(projectId: ID, syncNumber: number, key: string): Promise<{ changed: boolean }> {
  await delay();
  return { changed: mutateWorld((w) => bringBack(w, w.currentUserId, projectId, syncNumber, key, now())) };
}

/**
 * QAI Cloud › Open in QAI Desktop (D92): the local project connected to this cloud project on this person's computer, if
 * any. The real product opens the installed app with a deep link; the prototype opens that project's Suites.
 */
export async function findLocalProject(cloudProjectId: ID): Promise<{ projectId: ID; name: string } | null> {
  await delay();
  const w = getWorld();
  const p = desktopOf(w, w.currentUserId).projects.find((x) => x.cloud?.cloudProjectId === cloudProjectId);
  return p ? { projectId: p.id, name: p.name } : null;
}

// ---------- Dashboard (D93, 16-cloud.md § Dashboard, BR-DASH) ----------
export interface DashboardSuite {
  suiteId: ID;
  name: string;
  testIds: ID[];
  counts: StatusCounts;
}
/** QAI Cloud › project › Dashboard: what a team lead needs, computed from what the team pushed. */
export interface ProjectDashboard {
  project: { id: ID; name: string };
  /** The environment shown (null = All environments) and the ones to pick from (BR-DASH-03). */
  environment: string | null;
  environments: string[];
  rows: TestRow[];
  summary: DashSummary;
  suites: DashboardSuite[];
  trend: TrendWeek[];
  stale: StaleSuite[];
  /** BR-DASH-07: library tests run in the last 7 days (each once) and the runs they came from. */
  recent: { tests: number; runs: number };
  activity: ActivityItem[];
  /** When it was computed (Stale and "Today" are relative to it). */
  at: string;
}
/** Everything the dashboard reads from one cloud project: latest suites' tests, synced runs and results, syncs. */
function dashboardInputs(w: MockWorld, cloudProjectId: ID) {
  const latest = latestSuites(w, cloudProjectId).sort((a, b) => a.content.name.localeCompare(b.content.name, undefined, { numeric: true }));
  const suites = latest.map((r) => ({ suiteId: r.itemId, name: r.content.name }));
  const tests = latest.flatMap((r) =>
    r.content.tests.map((t) => ({ id: t.id, testId: t.testId, title: t.title, version: t.version, suiteId: r.itemId })),
  );
  const runs = w.cloud.runs.filter((r) => r.projectId === cloudProjectId);
  const runIds = new Set(runs.map((r) => r.id));
  const results = w.cloud.results.filter((r) => runIds.has(r.runId));
  const syncs = w.cloud.syncs.filter((x) => x.cloudProjectId === cloudProjectId).map((x) => ({ at: x.at, by: userName(w, x.by), number: x.number, ...(x.note ? { note: x.note } : {}), changes: x.changes }));
  return { suites, tests, runs, results, syncs };
}

/** BR-DASH-03: an environment name that exists in these runs (any case), else All environments. */
function pickEnvironment(options: string[], wanted: string | null | undefined): string | null {
  if (!wanted) return null;
  return options.find((o) => o.trim().toLowerCase() === wanted.trim().toLowerCase()) ?? null;
}

/** QAI Cloud › project › Dashboard (BR-DASH-01..09). `environment`: a name, or null / omitted for All environments. */
export async function getProjectDashboard(cloudProjectId: ID, opts: { environment?: string | null } = {}): Promise<ProjectDashboard> {
  await delay();
  const w = getWorld();
  const project = visibleProject(w, cloudProjectId);
  const at = new Date();
  const d = dashboardInputs(w, cloudProjectId);
  const environments = environmentOptions(d.runs.map((r) => r.environment.name));
  const environment = pickEnvironment(environments, opts.environment);
  const rows = testRows(d.tests, d.results, d.runs, environment, at);
  return structuredClone({
    project: { id: project.id, name: project.name },
    environment,
    environments,
    rows,
    summary: summarize(rows),
    suites: d.suites.map((s) => {
      const own = rows.filter((r) => r.test.suiteId === s.suiteId);
      return { ...s, testIds: own.map((r) => r.test.id), counts: countByStatus(own) };
    }),
    trend: weeklyTrend(
      d.tests.map((t) => t.id),
      d.results,
      d.runs,
      environment,
      at,
    ),
    stale: staleBySuite(rows, d.suites),
    recent: recentlyTested(
      d.tests.map((t) => t.id),
      d.results,
      d.runs,
      environment,
      at,
    ),
    activity: activityFeed(d.syncs, d.runs, d.results),
    at: at.toISOString(),
  });
}

// ---------- workspace, members, connecting projects ----------
export class LastAdminError extends Error {
  constructor(what: 'project' | 'workspace') {
    super(what === 'project' ? 'A project needs at least one Admin. Make someone else Admin first.' : 'The workspace needs at least one Workspace admin.');
    this.name = 'LastAdminError';
  }
}
function assertWorkspaceAdmin(w: MockWorld): void {
  if (!managesWorkspace(workspaceRoleOf(w))) throw new Error('Only a Workspace admin can do this.');
}
function manageable(w: MockWorld, cloudProjectId: ID): CloudProject {
  const p = visibleProject(w, cloudProjectId);
  if (!canManageMembers(workspaceRoleOf(w), roleIn(w, cloudProjectId, w.currentUserId))) throw new Error('Only an Admin of this project can manage its members.');
  return p;
}

/** Workspace › Users (Workspace admins only), with how many projects each person is in. */
export async function listWorkspaceUsers(): Promise<(User & { projects: number })[]> {
  await delay();
  const w = getWorld();
  return structuredClone(w.cloud.users.map((u) => ({ ...u, projects: w.cloud.projects.filter((p) => p.members.some((m) => m.userId === u.id)).length })));
}

export async function addWorkspaceUser(input: { name: string; email: string }): Promise<User> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      assertWorkspaceAdmin(w);
      const name = input.name.trim();
      const email = input.email.trim().toLowerCase();
      if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a name and a valid email address.');
      if (w.cloud.users.some((u) => u.email.toLowerCase() === email)) throw new Error('Someone with this email is already in the workspace.');
      // D131: the same email back restores the same person and run code (as Member, in no project); run codes are never reused.
      const removed = w.cloud.removedUsers ?? [];
      const back = removed.find((u) => u.email.toLowerCase() === email);
      if (back) w.cloud.removedUsers = removed.filter((u) => u !== back);
      const taken = [...w.cloud.users, ...removed].map((u) => u.runCode);
      const user: User = back ? { ...back, name, workspaceRole: 'member' } : { id: `u-${crypto.randomUUID().slice(0, 8)}`, name, email, workspaceRole: 'member', runCode: runCodeFor(name, taken) };
      w.cloud.users.push(user);
      audit(w, w.currentUserId, now(), { action: 'user_added', targetId: user.id, targetName: user.name });
      return user;
    }),
  );
}

/** Removing someone from the workspace removes them from every project (BR-SYNC-16: never the last admin). */
export async function removeWorkspaceUser(userId: ID): Promise<void> {
  await delay();
  mutateWorld((w) => {
    assertWorkspaceAdmin(w);
    const u = w.cloud.users.find((x) => x.id === userId);
    if (!u) return;
    if (userId === w.currentUserId) throw new Error("You can't remove yourself.");
    if (u.workspaceRole === 'admin' && w.cloud.users.filter((x) => x.workspaceRole === 'admin').length === 1) throw new LastAdminError('workspace');
    for (const p of w.cloud.projects) {
      const m = p.members.find((x) => x.userId === userId);
      if (m?.role === 'admin' && p.members.filter((x) => x.role === 'admin').length === 1) throw new Error(`${u.name} is the only Admin of ${p.name}. Make someone else Admin first.`);
    }
    for (const p of w.cloud.projects) p.members = p.members.filter((x) => x.userId !== userId);
    w.cloud.users = w.cloud.users.filter((x) => x.id !== userId);
    (w.cloud.removedUsers ??= []).push(u); // D131: keeps the run code taken
    audit(w, w.currentUserId, now(), { action: 'user_removed', targetId: u.id, targetName: u.name });
  });
}

/** D131: Users › Change name… (Workspace admins): required, at most 60 characters (BR-PEOPLE-02); desktops show it after their next cloud check. */
export async function renameWorkspaceUser(userId: ID, name: string): Promise<User> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      assertWorkspaceAdmin(w);
      const u = w.cloud.users.find((x) => x.id === userId);
      if (!u) throw new Error('This person is no longer in the workspace.');
      const n = name.trim();
      if (!n) throw new Error('Enter a name.');
      if (n.length > 60) throw new Error('Use 60 characters or fewer.');
      if (n === u.name) return u;
      audit(w, w.currentUserId, now(), { action: 'user_renamed', targetId: u.id, targetName: u.name, toName: n });
      u.name = n;
      return u;
    }),
  );
}

/** Workspace › Users: Workspace admin, Workspace viewer or Member (BR-SYNC-15/16, D97: never the last Workspace admin). */
export async function setWorkspaceRole(userId: ID, role: WorkspaceRole): Promise<void> {
  await delay();
  mutateWorld((w) => {
    assertWorkspaceAdmin(w);
    const u = w.cloud.users.find((x) => x.id === userId);
    if (!u) return;
    if (role !== 'admin' && u.workspaceRole === 'admin' && w.cloud.users.filter((x) => x.workspaceRole === 'admin').length === 1) throw new LastAdminError('workspace');
    if (u.workspaceRole === role) return;
    audit(w, w.currentUserId, now(), { action: 'workspace_role_changed', targetId: u.id, targetName: u.name, fromRole: u.workspaceRole, role });
    u.workspaceRole = role;
  });
}

/** A new, empty cloud project; the creator becomes its Admin (BR-SYNC-15, BR-SYNC-17). */
export async function createCloudProject(name: string): Promise<CloudProject> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      if (!canCreateProjects(workspaceRoleOf(w), w.cloud.settings?.projectCreation)) throw new Error('Only a Workspace admin can create cloud projects in this workspace.');
      const n = name.trim();
      if (!n) throw new Error('Enter a name.');
      if (n.length > CLOUD_PROJECT_NAME_MAX) throw new Error('Use 100 characters or fewer.'); // D131
      if (w.cloud.projects.some((p) => p.name.toLowerCase() === n.toLowerCase())) throw new Error('A cloud project with this name already exists.');
      const project: CloudProject = { id: `cp-${crypto.randomUUID().slice(0, 8)}`, name: n, createdAt: now(), createdBy: w.currentUserId, members: [{ userId: w.currentUserId, role: 'admin' }] };
      w.cloud.projects.push(project);
      audit(w, w.currentUserId, project.createdAt, { action: 'project_created', cloudProjectId: project.id, projectName: project.name });
      return project;
    }),
  );
}

export async function addProjectMember(cloudProjectId: ID, userId: ID, role: ProjectRole): Promise<void> {
  await delay();
  mutateWorld((w) => {
    const p = manageable(w, cloudProjectId);
    if (!w.cloud.users.some((u) => u.id === userId)) throw new Error('Unknown person.');
    if (p.members.some((m) => m.userId === userId)) throw new Error('Already a member.');
    p.members.push({ userId, role });
    audit(w, w.currentUserId, now(), { action: 'member_added', cloudProjectId: p.id, projectName: p.name, targetId: userId, targetName: userName(w, userId), role });
  });
}

/** BR-SYNC-16: a project keeps at least one Admin. */
export async function setProjectMemberRole(cloudProjectId: ID, userId: ID, role: ProjectRole): Promise<void> {
  await delay();
  mutateWorld((w) => {
    const p = manageable(w, cloudProjectId);
    const m = p.members.find((x) => x.userId === userId);
    if (!m) return;
    if (m.role === 'admin' && role !== 'admin' && p.members.filter((x) => x.role === 'admin').length === 1) throw new LastAdminError('project');
    if (m.role === role) return;
    audit(w, w.currentUserId, now(), { action: 'member_role_changed', cloudProjectId: p.id, projectName: p.name, targetId: userId, targetName: userName(w, userId), fromRole: m.role, role });
    m.role = role;
  });
}

/** BR-SYNC-16: never the last Admin. Changes they have not synced stay on their computer. */
export async function removeProjectMember(cloudProjectId: ID, userId: ID): Promise<void> {
  await delay();
  mutateWorld((w) => {
    const p = manageable(w, cloudProjectId);
    const m = p.members.find((x) => x.userId === userId);
    if (!m) return;
    if (m.role === 'admin' && p.members.filter((x) => x.role === 'admin').length === 1) throw new LastAdminError('project');
    p.members = p.members.filter((x) => x.userId !== userId);
    audit(w, w.currentUserId, now(), { action: 'member_removed', cloudProjectId: p.id, projectName: p.name, targetId: userId, targetName: userName(w, userId) });
  });
}

export interface ConnectableCloudProject {
  id: ID;
  name: string;
  role: ProjectRole;
  /** Connect is only allowed to an empty cloud project (BR-SYNC-17). */
  empty: boolean;
  /** The local project already connected to it on this computer, if any. */
  connectedHere?: string;
}

/** Cloud projects this person can sync with (Admin, Editor or Tester, D106), for Connect and Get project from cloud. */
export async function listConnectableCloudProjects(): Promise<ConnectableCloudProject[]> {
  await delay();
  const w = getWorld();
  const db = desktopOf(w, w.currentUserId);
  return structuredClone(
    w.cloud.projects
      .filter((p) => canSync(w, p.id, w.currentUserId))
      .map((p) => {
        const here = db.projects.find((x) => x.cloud?.cloudProjectId === p.id);
        return { id: p.id, name: p.name, role: roleIn(w, p.id, w.currentUserId)!, empty: !cloudProjectHasContent(w, p.id), ...(here ? { connectedHere: here.name } : {}) };
      }),
  );
}

/** Projects › ⋯ › Connect to cloud: only to an empty cloud project; everything goes up as the first sync (BR-SYNC-17). */
/** D110: who can create cloud projects in this workspace, and whether you can. */
export async function getProjectCreation(): Promise<{ setting: 'admins' | 'everyone'; youCan: boolean }> {
  await delay();
  const w = getWorld();
  const setting = w.cloud.settings?.projectCreation ?? 'everyone'; // D110: the default
  return { setting, youCan: canCreateProjects(workspaceRoleOf(w), setting) };
}

/** D110: Workspace admins choose who can create cloud projects (QAI Cloud › Users). */
export async function setProjectCreation(setting: 'admins' | 'everyone'): Promise<void> {
  await delay();
  mutateWorld((w) => {
    assertWorkspaceAdmin(w);
    if ((w.cloud.settings?.projectCreation ?? 'everyone') === setting) return;
    w.cloud.settings = { ...w.cloud.settings, projectCreation: setting };
    audit(w, w.currentUserId, now(), { action: 'project_creation_changed', setting });
  });
}

/**
 * D110 (BR-SYNC-17): Projects › ⋯ › Connect to cloud › Create a cloud project from this one: a new cloud project with this
 * project's name ("(2)" when taken), you as its Admin, and everything going up as Sync #1. Needs permission to create.
 */
export async function createCloudProjectFrom(projectId: ID): Promise<{ project: Project; cloudProjectId: ID }> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      if (!canCreateProjects(workspaceRoleOf(w), w.cloud.settings?.projectCreation)) throw new Error('Only a Workspace admin can create cloud projects in this workspace. Ask one to create it, then connect to it.');
      const db = desktopOf(w, w.currentUserId);
      const local = db.projects.find((p) => p.id === projectId);
      if (!local) throw new Error('Project not found.');
      if (local.cloud) throw new Error('This project is already connected. Disconnect it first.');
      assertCloudReachable(db, w);
      const names = w.cloud.projects.map((p) => p.name);
      const name = isProjectNameTaken(local.name, names) ? uniqueProjectName(local.name, names) : local.name;
      // D131: cloud project names have at most 100 characters.
      if (name.length > CLOUD_PROJECT_NAME_MAX) throw new Error('Cloud project names have at most 100 characters. Rename this project, then try again.');
      const cp: CloudProject = { id: `cp-${crypto.randomUUID().slice(0, 8)}`, name, createdAt: now(), createdBy: w.currentUserId, members: [{ userId: w.currentUserId, role: 'admin' }] };
      w.cloud.projects.push(cp);
      audit(w, w.currentUserId, cp.createdAt, { action: 'project_created', cloudProjectId: cp.id, projectName: cp.name });
      connectProject(w, w.currentUserId, projectId, cp.id, now());
      return { project: desktopOf(w, w.currentUserId).projects.find((p) => p.id === projectId)!, cloudProjectId: cp.id };
    }),
  );
}

export async function connectProjectToCloud(projectId: ID, cloudProjectId: ID): Promise<Project> {
  await delay();
  return structuredClone(
    mutateWorld((w) => {
      connectProject(w, w.currentUserId, projectId, cloudProjectId, now());
      return desktopOf(w, w.currentUserId).projects.find((p) => p.id === projectId)!;
    }),
  );
}

/** Projects › Get project from cloud: a new local project, connected, with suites, environments and knowledge. */
export async function getProjectFromCloud(cloudProjectId: ID): Promise<Project> {
  await delay();
  return structuredClone(mutateWorld((w) => getProjectIn(w, w.currentUserId, cloudProjectId, now(), () => `p-${crypto.randomUUID().slice(0, 8)}`)));
}

/** Projects › ⋯ › Disconnect: the local project stays; syncing stops. */
export async function disconnectProject(projectId: ID): Promise<void> {
  await delay();
  mutateWorld((w) => disconnectIn(w, w.currentUserId, projectId));
}

// ---------- D128: the workspace audit log (QAI Cloud › Audit log, Workspace admins) ----------
/** BR-AUDIT-02: every entry, oldest first; only a Workspace admin may read it. */
export async function listAuditEvents(): Promise<AuditEvent[]> {
  await delay();
  const w = getWorld();
  assertWorkspaceAdmin(w);
  return structuredClone(w.cloud.audit ?? []);
}

// ---------- Prototype controls (16-cloud.md § Prototype controls; developers remove these with the mock) ----------
export interface PrototypeState {
  /** Each demo user with what they are, e.g. "Editor", "Viewer", "Workspace admin". */
  users: (User & { roleLabel: string })[];
  currentUserId: ID;
  offline: boolean;
  /** D119: this desktop's QAI Cloud sign-in (absent = signed in). */
  session?: 'signed_out' | 'expired';
  /** D122: QAI Cloud needs a newer QAI than this desktop has. */
  outdated: boolean;
  scenarios: DemoScenario[];
}

export async function getPrototypeState(): Promise<PrototypeState> {
  const w = getWorld();
  const project = w.cloud.projects[0];
  const users = w.cloud.users.map((u) => {
    const role = project?.members.find((m) => m.userId === u.id)?.role;
    return { ...u, roleLabel: u.workspaceRole !== 'member' ? accessLabel(u.workspaceRole, null) : role ? projectRoleLabels[role] : 'No project' };
  });
  const db = desktopOf(w, w.currentUserId);
  return structuredClone({ users, currentUserId: w.currentUserId, offline: Boolean(db.offline), outdated: cloudBlock(db, w) === 'outdated', ...(db.session ? { session: db.session } : {}), scenarios: DEMO_SCENARIOS });
}

/**
 * Act as another demo user: their own desktop, as if on their own computer. Returns the projects on that desktop, so
 * the app can stay on the current project when it is there too. The app reloads after this.
 */
export async function switchUser(userId: ID): Promise<{ projectIds: ID[] }> {
  return mutateWorld((w) => {
    if (!w.cloud.users.some((u) => u.id === userId)) throw new Error('Unknown user');
    // Someone added in Workspace › Users gets a fresh desktop the first time.
    const next = (w.desktops[userId] ??= emptyDesktop());
    // A demo machine is already set up: one without an AI provider borrows the current one's, so it never opens on Welcome.
    const mine = desktopOf(w, w.currentUserId).globalSettings;
    if (next.globalSettings.providers.length === 0 && mine.providers.length > 0) next.globalSettings = { ...structuredClone(mine), theme: next.globalSettings.theme };
    w.currentUserId = userId;
    return { projectIds: next.projects.map((p) => p.id) };
  });
}

/** Simulate this machine going offline (BR-SYNC-03): Sync waits until back online. */
/**
 * D108 (BR-SYNC-21): a teammate's run arrives without its screenshots (statuses, steps, Expected and Found, logs only).
 * Opening it online downloads them and keeps them; offline it answers false and the screens say "not downloaded".
 * This computer's own runs always have theirs.
 */
export async function fetchRunScreenshots(runId: ID): Promise<boolean> {
  await delay();
  return mutateWorld((w) => {
    const db = desktopOf(w, w.currentUserId);
    const run = db.runs.find((r) => r.id === runId);
    if (!run?.pulledAt) return true;
    if (!run.screenshotsAt && cloudBlock(db, w)) return false;
    // D123 (BR-KEEP-02): screenshotsAt is when the run was last opened here; the cache drops the oldest-opened first.
    keepTeammateScreenshots(db, run.id, now());
    return true;
  });
}

/** D101: how each of this computer's runs in a connected project is uploading (Runs list, run header). Teammates' runs are absent. */
export type RunUpload = 'uploaded' | 'uploading' | 'waiting';
export async function listRunUploads(projectId: ID): Promise<Record<ID, RunUpload>> {
  await delay();
  {
    const w = getWorld();
    const db = desktopOf(w, w.currentUserId);
    if (!db.projects.find((p) => p.id === projectId)?.cloud) return {};
    const sync = localSyncOf(db, projectId);
    const sent = new Set(sync.pushedResultIds);
    const t = Date.now();
    const out: Record<ID, RunUpload> = {};
    for (const run of db.runs.filter((r) => r.projectId === projectId && !r.pulledAt)) {
      const u = sync.uploads?.[run.id];
      const allSent = db.results.filter((r) => r.runId === run.id).every((r) => sent.has(r.id));
      out[run.id] = u?.state === 'waiting' || !allSent ? 'waiting' : u?.screenshotsUntil && Date.parse(u.screenshotsUntil) > t ? 'uploading' : 'uploaded';
    }
    return out;
  }
}

/**
 * Prototype only (D122): QAI Cloud starts needing the next QAI version. Teammates have updated; this desktop has the
 * update downloaded and ready (Restart to update). Off: the minimum is lifted.
 */
export async function setDesktopOutdated(outdated: boolean): Promise<void> {
  mutateWorld((w) => {
    if (!outdated) {
      delete w.cloud.minDesktopVersion;
      return;
    }
    const mine = desktopOf(w, w.currentUserId);
    const next = nextMinorVersion(appVersionOf(mine));
    w.cloud.minDesktopVersion = next;
    for (const [userId, db] of Object.entries(w.desktops)) {
      db.app = userId === w.currentUserId ? { version: appVersionOf(db), updateReady: next } : { version: next };
    }
  });
}
/** True when the error means "update QAI to sync" (D122). */
export const isOutdatedError = (e: unknown): boolean => e instanceof Error && e.name === 'OutdatedAppError';

export async function setOffline(offline: boolean): Promise<void> {
  mutateWorld((w) => {
    desktopOf(w, w.currentUserId).offline = offline;
    if (!offline) flushUploads(w, w.currentUserId, now()); // D101: back online, what waited goes up
  });
}

/** Reset every desktop and the cloud to a demo scenario. Returns who it opens as and where. */
export async function applyDemoScenario(id: number): Promise<ScenarioOpen> {
  const current = getWorld();
  const keep = Object.fromEntries(Object.entries(current.desktops).map(([userId, db]) => [userId, db.globalSettings]));
  const { world, open } = buildScenario(id, new Date(), keep);
  setWorld(world);
  return open;
}

// ---------- D119: signing in to QAI Cloud ----------
export interface CloudSession {
  /** 'signed_in', 'signed_out', or 'expired' (the company ended the session: sign in again). */
  state: 'signed_in' | 'signed_out' | 'expired';
  /** Who this computer signs in as (the prototype's acting person) and their workspace; runCode tells their runs from other computers (D132). */
  user: Pick<User, 'id' | 'name' | 'email' | 'runCode'>;
  workspace: string;
  /** D122: QAI Cloud needs a newer QAI than this computer has (BR-UPDATE-04): update to sync. */
  needsUpdate?: { minimum: string };
}
/** D119: this computer's QAI Cloud sign-in. */
export async function getSession(): Promise<CloudSession> {
  await delay();
  const w = getWorld();
  const u = me(w);
  const db = desktopOf(w, w.currentUserId);
  const minimum = w.cloud.minDesktopVersion;
  return structuredClone({
    state: db.session ?? 'signed_in',
    user: { id: u.id, name: u.name, email: u.email, runCode: u.runCode },
    workspace: WORKSPACE_NAME,
    ...(minimum && needsUpdateToSync(appVersionOf(db), minimum) ? { needsUpdate: { minimum } } : {}),
  });
}
/**
 * D119: sign in (the real product opens the company's login page in the system browser and returns to QAI). The profile
 * is linked to the QAI Cloud account and takes its name (D118). What waited goes up.
 */
export async function signIn(): Promise<CloudSession> {
  mutateWorld((w) => {
    const db = desktopOf(w, w.currentUserId);
    // D131: the company's sign-in page can't open offline; nothing changes.
    if (db.offline) throw new Error("You're offline. Sign in when you're back online.");
    delete db.session;
    const u = me(w);
    db.globalSettings = { ...db.globalSettings, profile: { id: u.id, name: u.name } };
    audit(w, w.currentUserId, now(), { action: 'signed_in' });
    flushUploads(w, w.currentUserId, now());
  });
  return getSession();
}
/** D119: sign out. Every project stays on this computer and keeps working locally; syncing and uploads wait. */
export async function signOut(): Promise<void> {
  await delay();
  mutateWorld((w) => {
    desktopOf(w, w.currentUserId).session = 'signed_out';
    audit(w, w.currentUserId, now(), { action: 'signed_out' });
  });
}
/** Prototype only (D119): the company ends this person's session (time limit, password change, IT). */
export async function expireSession(): Promise<void> {
  mutateWorld((w) => {
    desktopOf(w, w.currentUserId).session = 'expired';
  });
}
/** D118: everyone this computer knows, with their current names (to show names on records). */
export async function listPeople(): Promise<{ id: ID; name: string }[]> {
  await delay();
  return structuredClone(getWorld().cloud.users.map((u) => ({ id: u.id, name: u.name })));
}
/** True when the error means "signed out", so screens can offer Sign in. */
export const isSignedOutError = (e: unknown): e is SignedOutError => e instanceof Error && e.name === 'SignedOutError';

/** True when the error means "offline", so screens can say so instead of a generic failure. */
export const isOfflineError = (e: unknown): e is OfflineError => e instanceof Error && e.name === 'OfflineError';
