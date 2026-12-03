/**
 * D91, D95, D98: the fake sync service (docs/16-cloud.md, BR-SYNC). One **Sync** per project sends this computer's
 * changes and gets the team's, for every module: suites (and Not in a suite), environments (environments, platforms,
 * accounts), knowledge and scripts, plus runs with their full results. Matching is item by item, so two people changing
 * different items never conflict (BR-SYNC-02); scripts never conflict at all (BR-SYNC-18).
 * Works on a world for a given user, so the api (current user) and the demo scenarios (any user) share one
 * implementation. No store access here.
 */
import type {
  AuditEvent,
  AccountContent,
  EnvironmentContent,
  ID,
  ItemRevision,
  KnowledgeContent,
  PlatformContent,
  Project,
  ProjectSyncStatus,
  Result,
  Run,
  ScriptContent,
  SettingsContent,
  SuiteItemContent,
  TestContent,
  SyncChange,
  SyncContent,
  SyncItem,
  SyncKind,
  TestCase,
} from '../types';
import { canChangeLibrary, canSyncAs } from '@/lib/accessRules';
import { changeEffect } from '@/lib/suiteRules';
import { decisionDiff, decisionKeys, mergeResultDecisions } from '@/lib/resultRules';
import { needsUpdateToSync } from '@/lib/versions';
import { TEAMMATE_SCREENSHOT_CACHE_BYTES, runsToEvict, screenshotIdsOf } from '@/lib/storageRules';
import { APP_VERSION } from './seed';
import {
  NO_SUITE_ID,
  NO_SUITE_NAME,
  changeOf,
  clashSuffix,
  contentHash,
  heldWithDependents,
  sendNeeds,
  itemKey,
  itemName,
  keepMineVersion,
  moduleOf,
  parseItemKey,
  resultForCloud,
  reviewToken,
  runForCloud,
  sameContent,
  sameTest,
  scriptBasis,
  scriptDirection,
  syncDirection,
  toScriptContent,
  toSettingsContent,
  SETTINGS_ID,
  toTestContent,
  toSyncedTest,
  type NameContext,
} from '@/lib/syncRules';
import { uniqueProjectName, isProjectNameTaken } from '@/lib/projectRules';
import type { CloudCheck, LocalSync, MockDb } from './seed';
import { userName, userRunCode, type MockWorld } from './world';

export class OfflineError extends Error {
  constructor() {
    super("You're offline. Sync works again when you're back online.");
    this.name = 'OfflineError';
  }
}
/** D119: signed out of QAI Cloud on this computer (or the company ended the session). */
export class SignedOutError extends Error {
  constructor(expired = false) {
    super(expired ? 'Your QAI Cloud sign-in ended. Sign in again to sync.' : 'Sign in to QAI Cloud to sync.');
    this.name = 'SignedOutError';
  }
}
/** Mock: an average step screenshot (150 KB), for the space used and the teammates' cache. Real: measured on disk. */
export const MOCK_SCREENSHOT_BYTES = 150 * 1024;
/**
 * D108, D123 (BR-KEEP-02): a teammate's run's screenshots are here now (opened, or fetched as a visual baseline, D126):
 * mark it opened, then keep teammates' screenshots under the cache limit, the runs opened longest ago going first.
 */
export function keepTeammateScreenshots(db: MockDb, runId: ID, now: string): void {
  const run = db.runs.find((r) => r.id === runId);
  if (!run?.pulledAt) return;
  run.screenshotsAt = now;
  const cached = db.runs
    .filter((r) => r.pulledAt && r.screenshotsAt)
    .map((r) => ({ runId: r.id, openedAt: r.screenshotsAt!, bytes: screenshotIdsOf(db.results.filter((x) => x.runId === r.id)).size * MOCK_SCREENSHOT_BYTES }));
  for (const id of runsToEvict(cached, TEAMMATE_SCREENSHOT_CACHE_BYTES, runId)) delete db.runs.find((r) => r.id === id)!.screenshotsAt;
}

/** D128 (BR-AUDIT-01): add an entry to the workspace audit log: who (their name now), when, what. */
export function audit(w: MockWorld, byId: ID, at: string, e: Omit<AuditEvent, 'id' | 'at' | 'byId' | 'by'>): void {
  const log = (w.cloud.audit ??= []);
  log.push({ id: `audit-${String(log.length + 1).padStart(6, '0')}`, at, byId, by: userName(w, byId), ...e });
}

/** D122: this desktop's QAI is older than QAI Cloud accepts (BR-UPDATE-04). Local work goes on; syncing waits. */
export class OutdatedAppError extends Error {
  constructor(version: string, minimum: string) {
    super(`Update QAI to sync. QAI Cloud needs QAI ${minimum} or newer; this computer has ${version}.`);
    this.name = 'OutdatedAppError';
  }
}
/** D122: this computer's QAI version. */
export const appVersionOf = (db: MockDb): string => db.app?.version ?? APP_VERSION;
/** D119, D122 (BR-SYNC-23, BR-UPDATE-04): why this computer can't reach QAI Cloud now, if it can't: offline, signed out, the sign-in ended, or QAI too old. */
export function cloudBlock(db: MockDb, w: MockWorld): 'offline' | 'signed_out' | 'expired' | 'outdated' | null {
  if (db.offline) return 'offline';
  if (db.session) return db.session;
  return needsUpdateToSync(appVersionOf(db), w.cloud.minDesktopVersion) ? 'outdated' : null;
}
/** Throws the right error when this computer can't reach QAI Cloud. */
export function assertCloudReachable(db: MockDb, w: MockWorld): void {
  const b = cloudBlock(db, w);
  if (b === 'offline') throw new OfflineError();
  if (b === 'outdated') throw new OutdatedAppError(appVersionOf(db), w.cloud.minDesktopVersion!);
  if (b) throw new SignedOutError(b === 'expired');
}
export class NotConnectedError extends Error {
  constructor() {
    super('This project is not connected to QAI Cloud.');
    this.name = 'NotConnectedError';
  }
}
export class NoSyncRoleError extends Error {
  constructor() {
    super('You can view this project in QAI Cloud only. Ask a project Admin to make you an Editor or Tester to sync.');
    this.name = 'NoSyncRoleError';
  }
}
/** D131: removed from the cloud project (no role at all): sync stops, the local copy stays. */
export class NoAccessError extends Error {
  constructor() {
    super('You no longer have access to this cloud project. It stays on this computer; ⋯ › Disconnect from cloud keeps it as a local project.');
    this.name = 'NoAccessError';
  }
}
export class CloudProjectNotEmptyError extends Error {
  constructor() {
    super("This cloud project already has content. Use 'Get project from cloud'.");
    this.name = 'CloudProjectNotEmptyError';
  }
}
/** BR-SYNC-06: the cloud or this computer changed after the review was opened. */
export class SyncChangedError extends Error {
  constructor() {
    super('Something changed since you opened this review. Review the changes again, then sync.');
    this.name = 'SyncChangedError';
  }
}

/** BR-SYNC-15: the person's role in a cloud project (undefined = not a member). */
export const roleIn = (w: MockWorld, cloudProjectId: ID, userId: ID) => w.cloud.projects.find((p) => p.id === cloudProjectId)?.members.find((m) => m.userId === userId)?.role;
/** D106: a change a Tester changed the library with can't be sent; scripts (recorded by runs) and Known issue marks can. */
export class RoleCannotSendError extends Error {
  constructor(names: string[]) {
    super(`Your role in this project is Tester, so these changes can't be sent: ${names.join(', ')}. Choose Take cloud for them, or ask a project Admin to make you an Editor.`);
    this.name = 'RoleCannotSendError';
  }
}
/** BR-SYNC-15: Admin, Editor and Tester sync; a Viewer only views in QAI Cloud. */
export const canSync = (w: MockWorld, cloudProjectId: ID, userId: ID) => canSyncAs(roleIn(w, cloudProjectId, userId));
function assertCanSync(w: MockWorld, cloudProjectId: ID, userId: ID): void {
  if (!roleIn(w, cloudProjectId, userId)) throw new NoAccessError(); // D131: not a member any more
  if (!canSync(w, cloudProjectId, userId)) throw new NoSyncRoleError();
}

export function desktopOf(w: MockWorld, userId: ID): MockDb {
  const db = w.desktops[userId];
  if (!db) throw new Error('There is no desktop for this user.');
  return db;
}

function projectOf(db: MockDb, projectId: ID): Project {
  const p = db.projects.find((x) => x.id === projectId);
  if (!p) throw new Error('Project not found.');
  return p;
}

function connection(db: MockDb, projectId: ID) {
  const cloud = projectOf(db, projectId).cloud;
  if (!cloud) throw new NotConnectedError();
  return cloud;
}

export function localSyncOf(db: MockDb, projectId: ID): LocalSync {
  db.sync ??= {};
  return (db.sync[projectId] ??= { items: {}, pushedResultIds: [] });
}

// ---------- items on this computer (BR-SYNC-01) ----------
export interface LocalItem {
  kind: SyncKind;
  itemId: ID;
  content: SyncContent;
}

/** Every item of a project on this computer as it would travel, by key ("<kind>:<itemId>"). */
export function localItems(db: MockDb, projectId: ID): Map<string, LocalItem> {
  const project = projectOf(db, projectId);
  const out = new Map<string, LocalItem>();
  const put = (kind: SyncKind, itemId: ID, content: SyncContent) => out.set(itemKey(kind, itemId), { kind, itemId, content });
  const library = db.tests.filter((t) => t.projectId === projectId && t.location === 'suites');
  // D102: a suite travels as its name and prefix; each library test travels on its own (with its suite, or none).
  for (const s of db.suites.filter((x) => x.projectId === projectId)) put('suite', s.id, { name: s.name, idPrefix: s.idPrefix } satisfies SuiteItemContent);
  for (const t of library) put('test', t.id, toTestContent(t));
  // BR-SYNC-18: one script item per test that has a script valid for its current version.
  for (const t of library) {
    const sc = toScriptContent(t);
    if (sc) put('script', t.id, sc);
  }
  put('settings', SETTINGS_ID, toSettingsContent(project.settings)); // D104: the shared part of Project settings
  project.environments.forEach((e, order) => put('environment', e.id, { name: e.name, order } satisfies EnvironmentContent));
  project.platforms.forEach((p, order) => put('platform', p.id, { name: p.name, urls: { ...p.urls }, order } satisfies PlatformContent));
  for (const a of db.accounts.filter((x) => x.projectId === projectId)) {
    put('account', a.id, { role: a.role, platformId: a.platformId, environmentId: a.environmentId, username: a.username } satisfies AccountContent); // D103: no password
  }
  for (const k of db.knowledge.filter((x) => x.projectId === projectId)) {
    const { id: _id, projectId: _p, ...content } = k;
    put('knowledge', k.id, structuredClone(content) satisfies KnowledgeContent);
  }
  return out;
}

/** Names inside items, from this computer. */
export function localNames(db: MockDb, projectId: ID): NameContext {
  const project = projectOf(db, projectId);
  return {
    environment: (id) => project.environments.find((e) => e.id === id)?.name,
    platform: (id) => project.platforms.find((p) => p.id === id)?.name,
    suite: (id) => (id === NO_SUITE_ID ? NO_SUITE_NAME : db.suites.find((s) => s.id === id)?.name),
    test: (id) => {
      const t = db.tests.find((x) => x.id === id);
      return t ? `${t.testId} ${t.title}` : undefined;
    },
    knowledge: (id) => db.knowledge.find((k) => k.id === id)?.name,
  };
}

// ---------- the cloud ----------
/** Latest revision of every item in a cloud project, by key. */
export function cloudHeads(w: MockWorld, cloudProjectId: ID): Map<string, ItemRevision> {
  const out = new Map<string, ItemRevision>();
  for (const r of w.cloud.revisions) {
    if (r.cloudProjectId !== cloudProjectId) continue;
    const key = itemKey(r.kind, r.itemId);
    const prev = out.get(key);
    if (!prev || r.number > prev.number) out.set(key, r);
  }
  return out;
}

/** Names inside items, from the cloud's latest revisions. */
export function cloudNames(w: MockWorld, cloudProjectId: ID): NameContext {
  const heads = cloudHeads(w, cloudProjectId);
  const content = (kind: SyncKind, id: ID) => heads.get(itemKey(kind, id))?.content;
  const tests = new Map<ID, string>();
  for (const h of heads.values()) if (h.kind === 'test' && h.content) tests.set(h.itemId, `${(h.content as TestContent).testId} ${(h.content as TestContent).title}`);
  return {
    environment: (id) => (content('environment', id) as EnvironmentContent | undefined)?.name,
    platform: (id) => (content('platform', id) as PlatformContent | undefined)?.name,
    suite: (id) => (id === NO_SUITE_ID ? NO_SUITE_NAME : (content('suite', id) as SuiteItemContent | undefined)?.name),
    test: (id) => tests.get(id),
    knowledge: (id) => (content('knowledge', id) as KnowledgeContent | undefined)?.name,
  };
}

/** An item's name in its newest revision that has content (a deleted revision has none). */
function lastCloudName(w: MockWorld, cloudProjectId: ID, kind: SyncKind, itemId: ID, ctx: NameContext): string {
  const named = w.cloud.revisions.filter((r) => r.cloudProjectId === cloudProjectId && r.kind === kind && r.itemId === itemId && r.content).sort((a, b) => b.number - a.number)[0];
  return named?.content ? itemName(kind, named.content, ctx) : 'An item';
}


/** BR-SYNC-03: read the cloud's state for this project (refused offline). Nothing on this computer changes. */
export function checkCloud(w: MockWorld, userId: ID, projectId: ID, now: string): CloudCheck {
  const db = desktopOf(w, userId);
  const cp = connection(db, projectId);
  assertCloudReachable(db, w);
  const ctx = cloudNames(w, cp.cloudProjectId);
  // BR-SYNC-11 (decision A, 2026-12-01): a teammate's run comes to other desktops once it has finished; QAI Cloud shows it live.
  const cloudRuns = new Set(w.cloud.runs.filter((r) => r.projectId === cp.cloudProjectId && r.state === 'completed').map((r) => r.id));
  // D106: the desktop keeps your role from the last check (it locks library editing for a Tester).
  const project = db.projects.find((p) => p.id === projectId);
  const role = roleIn(w, cp.cloudProjectId, userId);
  if (project?.cloud) project.cloud = { ...project.cloud, ...(role ? { role } : {}) };
  if (project?.cloud && !role) delete project.cloud.role;
  const check: CloudCheck = {
    at: now,
    heads: [...cloudHeads(w, cp.cloudProjectId).entries()].map(([key, r]) => ({
      key,
      kind: r.kind,
      itemId: r.itemId,
      name: r.content ? itemName(r.kind, r.content, ctx) : lastCloudName(w, cp.cloudProjectId, r.kind, r.itemId, ctx),
      revision: r.number,
      sync: r.sync,
      by: userName(w, r.by),
      at: r.at,
      ...(r.deleted ? { deleted: true } : { hash: contentHash(r.kind, r.content!) }),
      ...(r.kind === 'script' && r.content ? { recordedAt: (r.content as ScriptContent).at } : {}),
    })),
    resultIds: w.cloud.results.filter((r) => cloudRuns.has(r.runId)).map((r) => r.id),
    decisions: Object.fromEntries(
      w.cloud.results
        .filter((r) => cloudRuns.has(r.runId))
        .map((r) => [r.id, decisionKeys(r)] as const)
        .filter(([, keys]) => keys.length > 0),
    ),
  };
  localSyncOf(db, projectId).lastCheck = check;
  return check;
}

/** Results of this machine's runs not uploaded yet (D101: they upload as they finish; these wait for a connection). */
function resultsToSend(db: MockDb, projectId: ID): Result[] {
  const sent = new Set(localSyncOf(db, projectId).pushedResultIds);
  const runs = new Map(db.runs.filter((r) => r.projectId === projectId && !r.pulledAt).map((r) => [r.id, r]));
  return db.results.filter((r) => !sent.has(r.id) && runs.has(r.runId));
}

/** D101: how long the prototype takes to upload one result's screenshots in the background (low priority). */
export const SCREENSHOT_UPLOAD_MS = 1500;

/**
 * D101 (BR-SYNC-20): a run of this computer uploads as it goes. Each finished result goes up at once (the light part;
 * screenshots follow in the background), and the run's state, progress and "last seen" time are kept up to date in the
 * cloud. Offline, or without a role that syncs, it waits and goes up when possible. Never a numbered Sync.
 */
/** BR-SYNC-11 (D132): QAI Cloud renames a run on its first upload when this person's other computer already used its name. */
function nameOnUpload(w: MockWorld, cloudProjectId: ID, run: Run): void {
  if (!run.runCode || run.numberSuffix || w.cloud.runs.some((r) => r.id === run.id)) return;
  const same = w.cloud.runs.filter((r) => r.projectId === cloudProjectId && r.runCode === run.runCode && r.number === run.number);
  const suffix = clashSuffix(same.map((r) => r.numberSuffix));
  if (suffix) run.numberSuffix = suffix;
}

export function uploadRun(w: MockWorld, userId: ID, runId: ID, now: string): void {
  const db = desktopOf(w, userId);
  const run = db.runs.find((r) => r.id === runId);
  if (!run || run.pulledAt) return;
  const project = db.projects.find((p) => p.id === run.projectId);
  if (!project?.cloud) return;
  const sync = localSyncOf(db, project.id);
  sync.uploads ??= {};
  if (cloudBlock(db, w) || !canSync(w, project.cloud.cloudProjectId, userId)) {
    sync.uploads[runId] = { ...sync.uploads[runId], state: 'waiting', at: now };
    return;
  }
  nameOnUpload(w, project.cloud.cloudProjectId, run);
  const cloudRun: Run = { ...runForCloud(run, userName(w, userId)), projectId: project.cloud.cloudProjectId, lastSeenAt: now };
  const at = w.cloud.runs.findIndex((r) => r.id === runId);
  if (at >= 0) w.cloud.runs[at] = cloudRun;
  else w.cloud.runs.push(cloudRun);
  const sent = new Set(sync.pushedResultIds);
  const fresh = db.results.filter((r) => r.runId === runId && !sent.has(r.id));
  for (const r of fresh) {
    w.cloud.results.push(resultForCloud(r));
    sync.pushedResultIds.push(r.id);
  }
  // D113 (BR-MANUAL-03): a tester may save a test again until Finish; the cloud copy follows (results are frozen only after).
  if (run.manual) {
    for (const r of db.results.filter((x) => x.runId === runId && sent.has(x.id))) {
      const i = w.cloud.results.findIndex((c) => c.id === r.id);
      if (i >= 0) w.cloud.results[i] = resultForCloud(r);
    }
  }
  const prev = sync.uploads[runId]?.screenshotsUntil;
  const start = Math.max(Date.parse(now), prev ? Date.parse(prev) : 0);
  const screenshotsUntil = fresh.length ? new Date(start + fresh.length * SCREENSHOT_UPLOAD_MS).toISOString() : prev;
  sync.uploads[runId] = { state: 'uploaded', at: now, ...(screenshotsUntil ? { screenshotsUntil } : {}) };
}

/** D101: everything of this computer still waiting to upload (runs, results, result decisions), for every connected project. */
export function flushUploads(w: MockWorld, userId: ID, now: string): void {
  const db = desktopOf(w, userId);
  if (cloudBlock(db, w)) return;
  for (const project of db.projects.filter((p) => p.cloud)) {
    const waiting = new Set(resultsToSend(db, project.id).map((r) => r.runId));
    const uploads = localSyncOf(db, project.id).uploads ?? {};
    for (const [runId, u] of Object.entries(uploads)) if (u.state === 'waiting') waiting.add(runId);
    for (const runId of waiting) uploadRun(w, userId, runId, now);
    pushDecisions(w, userId, project.id);
  }
}

/** D101: result decisions made here on results already in the cloud go up at once (the cloud copy merges them, BR-SYNC-19). */
export function pushDecisions(w: MockWorld, userId: ID, projectId: ID): void {
  const db = desktopOf(w, userId);
  const project = db.projects.find((p) => p.id === projectId);
  if (!project?.cloud || cloudBlock(db, w) || !canSync(w, project.cloud.cloudProjectId, userId)) return;
  const cloudRuns = new Set(w.cloud.runs.filter((r) => r.projectId === project.cloud!.cloudProjectId).map((r) => r.id));
  const index = new Map(w.cloud.results.map((r, i) => [r.id, i]));
  for (const r of db.results) {
    const i = index.get(r.id);
    if (i === undefined || !cloudRuns.has(r.runId)) continue;
    const c = w.cloud.results[i]!;
    if (decisionDiff(decisionKeys(r), decisionKeys(c)).toSend === 0) continue;
    w.cloud.results[i] = resultForCloud(mergeResultDecisions(c, r));
  }
}

/** BR-SYNC-19 (D99): result decisions each way, for results both this computer and the cloud have (as of the last check). */
function decisionsToSync(db: MockDb, check: CloudCheck | undefined): { toSend: number; toGet: number } {
  const inCloud = new Set(check?.resultIds ?? []);
  let toSend = 0;
  let toGet = 0;
  for (const r of db.results) {
    if (!inCloud.has(r.id)) continue;
    const d = decisionDiff(decisionKeys(r), check?.decisions?.[r.id] ?? []);
    toSend += d.toSend;
    toGet += d.toGet;
  }
  return { toSend, toGet };
}

/** BR-SYNC-02 (D95): every item that differs, from this computer and the last check. Null when the project isn't connected. */
export function syncStatus(w: MockWorld, userId: ID, projectId: ID): ProjectSyncStatus | null {
  const db = desktopOf(w, userId);
  const project = db.projects.find((p) => p.id === projectId);
  if (!project?.cloud) return null;
  const sync = localSyncOf(db, projectId);
  const check = sync.lastCheck;
  const local = localItems(db, projectId);
  const heads = new Map((check?.heads ?? []).map((h) => [h.key, h]));
  const keys = [...new Set([...local.keys(), ...Object.keys(sync.items), ...heads.keys()])];
  const ctx = localNames(db, projectId);
  const tester = roleIn(w, project.cloud.cloudProjectId, userId) === 'tester';
  const items = keys.flatMap((key): SyncItem[] => {
    const { kind, itemId } = parseItemKey(key);
    const here = local.get(key)?.content;
    const entry = sync.items[key];
    const head = heads.get(key);
    const changedHere = !sameContent(kind, entry?.base, here);
    const cloudMovedOn = Boolean(head && head.revision > (entry?.basedOn ?? 0));
    const sameAsCloud = head ? (head.deleted ? !here : Boolean(here) && head.hash === contentHash(kind, here!)) : !here;
    let direction = syncDirection({ changedHere, cloudMovedOn, sameAsCloud });
    if (!direction || (direction === 'get' && sameAsCloud)) return []; // already as the cloud has it (e.g. a removal applied)
    // BR-SYNC-18: a script never conflicts: the newest recording wins; a removal (steps changed) wins over a recording.
    if (direction === 'conflict' && kind === 'script') direction = scriptDirection(here as ScriptContent | undefined, { removed: Boolean(head?.deleted), ...(head?.recordedAt ? { recordedAt: head.recordedAt } : {}) });
    if (kind === 'script' && direction === 'send' && !here) return []; // a computer never sends a script removal
    // D106: a Tester sends scripts and Known issue marks, never other library changes.
    // D106: a Tester's library changes can't go up, except a test whose only change is its Known issue mark; Keep mine on a
    // conflict would send the whole local copy over a teammate's edit, so it is never available to a Tester.
    // D106: a Tester's library changes can't go up, and Keep mine is never theirs (it would send the whole local copy over a
    // teammate's edit). D116: Known issue lives on results, so a Tester's marks never touch the library.
    const blocked = tester && kind !== 'script' && (direction === 'conflict' || direction === 'send');
    const cloudChange: SyncItem['change'] = head?.deleted ? 'removed' : entry ? 'changed' : 'added';
    const change = direction === 'get' ? cloudChange : (changeOf(kind, entry?.base, here) ?? 'changed');
    // A get reads by what is coming (the cloud's name); a send or conflict by this computer's.
    const name = direction === 'get' && head?.name ? head.name : here ? itemName(kind, here, ctx) : (head?.name ?? (entry ? itemName(kind, entry.base, ctx) : 'An item'));
    return [
      {
        key,
        kind,
        module: moduleOf[kind],
        itemId,
        name,
        direction,
        change,
        ...(direction === 'conflict' ? { cloudChange } : {}),
        ...(head && direction !== 'send' ? { cloud: { by: head.by, at: head.at, sync: head.sync } } : {}),
        ...(blocked ? { blocked: true } : {}),
      },
    ];
  });
  const have = new Set(db.results.map((r) => r.id));
  const decisions = decisionsToSync(db, check);
  return {
    projectId,
    cloudProjectId: project.cloud.cloudProjectId,
    cloudProjectName: project.cloud.name,
    offline: Boolean(db.offline),
    ...(db.session ? { session: db.session } : {}),
    ...(!db.offline && !db.session && needsUpdateToSync(appVersionOf(db), w.cloud.minDesktopVersion) ? { outdated: { minimum: w.cloud.minDesktopVersion! } } : {}),
    ...(roleIn(w, project.cloud.cloudProjectId, userId) ? {} : { noAccess: true }),
    ...(check ? { lastCheckedAt: check.at } : {}),
    ...(sync.lastSyncedAt ? { lastSyncedAt: sync.lastSyncedAt } : {}),
    canSync: canSync(w, project.cloud.cloudProjectId, userId),
    items,
    resultsToSend: resultsToSend(db, projectId).length,
    resultsToGet: (check?.resultIds ?? []).filter((id) => !have.has(id)).length,
    decisionsToSend: decisions.toSend,
    decisionsToGet: decisions.toGet,
  };
}

// ---------- applying the cloud's content here ----------
/** Fields a test keeps from this computer when the cloud's content replaces it (BR-SYNC-01). */
function localOnly(t: TestCase): Partial<TestCase> {
  const out: Partial<TestCase> = { projectId: t.projectId, isNew: t.isNew, script: t.script };
  if (t.locationChange) out.locationChange = t.locationChange;
  if (t.aiValidationStatus) out.aiValidationStatus = t.aiValidationStatus;
  if (t.aiOrigin) out.aiOrigin = t.aiOrigin;
  return out;
}

/**
 * Make these suites match the given content (undefined = deleted). Tests are matched across all of them, so a test the
 * cloud moved from one suite to another moves here too instead of being deleted and re-added (BR-SYNC-07).
 */
/**
 * D102: suites and tests here become the cloud's. New or renamed suites first, then each test (added, changed, moved or
 * removed), then removed suites; a test of this computer still in a removed suite moves to Not in a suite.
 */
export function applyLibrary(db: MockDb, projectId: ID, suites: Map<ID, SuiteItemContent | undefined>, tests: Map<ID, TestContent | undefined>): void {
  for (const [suiteId, content] of suites) {
    if (!content) continue;
    const suite = db.suites.find((s) => s.id === suiteId);
    if (suite) Object.assign(suite, { name: content.name, idPrefix: content.idPrefix });
    else db.suites.push({ id: suiteId, projectId, name: content.name, idPrefix: content.idPrefix });
  }
  for (const [testId, ct] of tests) {
    const local = db.tests.find((t) => t.id === testId);
    if (!ct) {
      db.tests = db.tests.filter((t) => t.id !== testId);
      continue;
    }
    const next = {
      ...(local ? localOnly(local) : { projectId, isNew: false, script: { state: 'none' as const } }),
      ...structuredClone(ct),
      projectId,
      suiteId: ct.suiteId,
      location: 'suites',
    } as TestCase;
    if (local && changeEffect(local, next).resetScript && local.script.state === 'recorded') next.script = { state: 'reset' }; // BR-SCRIPT-02
    db.tests = local ? db.tests.map((t) => (t.id === next.id ? next : t)) : [...db.tests, next];
  }
  for (const [suiteId, content] of suites) {
    if (content) continue;
    db.suites = db.suites.filter((s) => s.id !== suiteId);
    for (const t of db.tests) if (t.projectId === projectId && t.suiteId === suiteId) t.suiteId = null;
  }
}

/**
 * BR-SYNC-18: a script here becomes the cloud's. It is only taken while the test still has the steps it was recorded on
 * (same basis). A script the cloud dropped changes nothing here: the suite's own change resets it (BR-SCRIPT-02).
 */
function applyScript(db: MockDb, testId: ID, content: ScriptContent | undefined): void {
  const t = db.tests.find((x) => x.id === testId);
  if (!t || !content) return;
  if (content.basis !== scriptBasis(t)) return; // recorded on other steps: not valid here
  t.script = { state: 'recorded', at: content.at, ...(content.version !== undefined ? { version: content.version } : {}), ...(content.by ? { by: content.by } : {}), ...(content.fromRunId ? { fromRunId: content.fromRunId } : {}) };
}

/** Make one environment, platform, account or knowledge item here match the given content (undefined = deleted). */
function applyItem(db: MockDb, projectId: ID, kind: Exclude<SyncKind, 'suite' | 'script'>, itemId: ID, content: SyncContent | undefined, order: Map<ID, number>): void {
  const project = projectOf(db, projectId);
  switch (kind) {
    case 'settings': {
      // D104: only the shared settings change; default model, headless, parallel, workers and extension path stay.
      if (!content) return;
      const c = content as SettingsContent;
      project.settings = { ...project.settings, visualComparison: c.visualComparison, runDefaults: { ...project.settings.runDefaults, maxAiSteps: c.maxAiSteps, maxActionsPerStep: c.maxActionsPerStep } };
      return;
    }
    case 'environment': {
      project.environments = project.environments.filter((e) => e.id !== itemId);
      if (content) {
        const c = content as EnvironmentContent;
        project.environments.push({ id: itemId, name: c.name });
        order.set(itemId, c.order);
      }
      return;
    }
    case 'platform': {
      project.platforms = project.platforms.filter((p) => p.id !== itemId);
      if (content) {
        const c = content as PlatformContent;
        project.platforms.push({ id: itemId, name: c.name, urls: { ...c.urls } });
        order.set(itemId, c.order);
      }
      return;
    }
    case 'account': {
      // D103: the password never travels. A changed account keeps the password entered on this computer; a new one has none.
      db.accounts = db.accounts.filter((a) => a.id !== itemId);
      if (!content) delete db.accountPasswords[itemId];
      else {
        const c = content as AccountContent;
        db.accounts.push({ id: itemId, projectId, role: c.role, platformId: c.platformId, environmentId: c.environmentId, username: c.username, hasPassword: db.accountPasswords[itemId] !== undefined });
      }
      return;
    }
    case 'knowledge': {
      db.knowledge = db.knowledge.filter((k) => k.id !== itemId);
      if (content) db.knowledge.push({ id: itemId, projectId, ...structuredClone(content as KnowledgeContent) });
      return;
    }
  }
}

/** Apply many items at once: environments, platforms, accounts and knowledge, then suites, then scripts (they need the tests' versions); keep the stored order. */
function applyAll(db: MockDb, projectId: ID, items: { kind: SyncKind; itemId: ID; content: SyncContent | undefined }[]): void {
  const project = projectOf(db, projectId);
  const order = new Map<ID, number>();
  project.environments.forEach((e, i) => order.set(e.id, i));
  project.platforms.forEach((p, i) => order.set(p.id, i));
  for (const i of items) if (i.kind !== 'suite' && i.kind !== 'script') applyItem(db, projectId, i.kind, i.itemId, i.content, order);
  const byOrder = <T extends { id: ID }>(xs: T[]) => [...xs].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  project.environments = byOrder(project.environments);
  project.platforms = byOrder(project.platforms);
  const suites = items.filter((i) => i.kind === 'suite');
  const tests = items.filter((i) => i.kind === 'test');
  if (suites.length || tests.length) {
    applyLibrary(
      db,
      projectId,
      new Map(suites.map((i) => [i.itemId, i.content as SuiteItemContent | undefined])),
      new Map(tests.map((i) => [i.itemId, i.content as TestContent | undefined])),
    );
  }
  for (const i of items) if (i.kind === 'script') applyScript(db, i.itemId, i.content as ScriptContent | undefined);
}

/** Each cloud test's script basis, from the latest suites (BR-SYNC-18). */
function cloudBases(w: MockWorld, cloudProjectId: ID): Map<ID, string> {
  const bases = new Map<ID, string>();
  for (const h of cloudHeads(w, cloudProjectId).values()) if (h.kind === 'test' && h.content) bases.set(h.itemId, scriptBasis(h.content as TestContent));
  return bases;
}

/**
 * BR-SYNC-18 (D98): scripts on this computer that the cloud has none of, and that fit the cloud's tests after this sync
 * (e.g. Keep mine brought this computer's steps back), go up in the same Sync #n.
 */
function sendFittingScripts(w: MockWorld, cloudProjectId: ID, syncNumber: number, userId: ID, now: string, sync: LocalSync, local: Map<string, LocalItem>, held: Set<string>): SyncChange[] {
  const heads = cloudHeads(w, cloudProjectId);
  const bases = cloudBases(w, cloudProjectId);
  const ctx = cloudNames(w, cloudProjectId);
  const out: SyncChange[] = [];
  for (const [key, item] of local) {
    if (item.kind !== 'script' || held.has(key)) continue; // D114: a script held back stays on this computer
    const head = heads.get(key);
    const sc = item.content as ScriptContent;
    if (head?.content || bases.get(sc.testId) !== sc.basis) continue;
    const revision = (head?.number ?? 0) + 1;
    w.cloud.revisions.push({ id: `rev-${cloudProjectId}-${key}-${revision}`, cloudProjectId, kind: 'script', itemId: item.itemId, number: revision, sync: syncNumber, by: userId, at: now, content: structuredClone(sc) });
    sync.items[key] = { basedOn: revision, base: structuredClone(sc) };
    out.push({ kind: 'script', itemId: item.itemId, name: itemName('script', sc, ctx), change: 'added', revision });
  }
  return out;
}

/**
 * BR-SYNC-18 (D98): after a sync, the cloud drops scripts whose test no longer has the steps they were recorded on (or
 * was removed), as part of the same Sync #n. Returns the changes, for Sync history.
 */
function dropStaleScripts(w: MockWorld, cloudProjectId: ID, syncNumber: number, userId: ID, now: string, sync: LocalSync): SyncChange[] {
  const heads = cloudHeads(w, cloudProjectId);
  const bases = cloudBases(w, cloudProjectId);
  const ctx = cloudNames(w, cloudProjectId);
  const out: SyncChange[] = [];
  for (const [key, h] of heads) {
    if (h.kind !== 'script' || !h.content) continue;
    const sc = h.content as ScriptContent;
    if (bases.get(sc.testId) === sc.basis) continue;
    const revision = h.number + 1;
    w.cloud.revisions.push({ id: `rev-${cloudProjectId}-${key}-${revision}`, cloudProjectId, kind: 'script', itemId: h.itemId, number: revision, sync: syncNumber, by: userId, at: now, deleted: true });
    delete sync.items[key];
    out.push({ kind: 'script', itemId: h.itemId, name: itemName('script', sc, ctx), change: 'removed', revision });
  }
  return out;
}

/** Add the cloud's results this computer doesn't have, whole, with their runs as teammates' runs (BR-SYNC-09, BR-SYNC-11). */
function addCloudResults(w: MockWorld, db: MockDb, projectId: ID, cloudProjectId: ID, now: string): number {
  const have = new Set(db.results.map((r) => r.id));
  // Decision A (BR-SYNC-11): only finished runs come down; a teammate's run never arrives half done.
  const cloudRuns = new Map(w.cloud.runs.filter((r) => r.projectId === cloudProjectId && r.state === 'completed').map((r) => [r.id, r]));
  let added = 0;
  for (const r of w.cloud.results) {
    const run = cloudRuns.get(r.runId);
    if (!run || have.has(r.id)) continue;
    if (!db.runs.some((x) => x.id === run.id)) db.runs.push({ ...structuredClone(run), projectId, pulledAt: now });
    db.results.push(structuredClone(r));
    added++;
  }
  return added;
}

/**
 * BR-SYNC-19 (D99): result decisions follow their result. Every result this computer and the cloud both have takes the
 * other's overrides and newer Looks fine / Undo; both copies end the same. Never a conflict.
 */
function mergeDecisions(w: MockWorld, db: MockDb, cloudProjectId: ID): { sent: number; got: number } {
  const cloudRuns = new Set(w.cloud.runs.filter((r) => r.projectId === cloudProjectId).map((r) => r.id));
  const cloudIndex = new Map(w.cloud.results.map((r, i) => [r.id, i]));
  let sent = 0;
  let got = 0;
  db.results = db.results.map((r) => {
    const i = cloudIndex.get(r.id);
    const c = i === undefined ? undefined : w.cloud.results[i]!;
    if (!c || !cloudRuns.has(c.runId)) return r;
    const d = decisionDiff(decisionKeys(r), decisionKeys(c));
    if (!d.toSend && !d.toGet) return r;
    sent += d.toSend;
    got += d.toGet;
    const merged = mergeResultDecisions(r, c);
    w.cloud.results[i!] = resultForCloud(merged);
    return merged;
  });
  return { sent, got };
}

// ---------- Sync (BR-SYNC-04..06, BR-SYNC-13) ----------
export type Resolution = 'keep_mine' | 'take_cloud';
export interface SyncOutcome {
  sent: Pick<SyncItem, 'kind' | 'itemId' | 'name' | 'change'>[];
  got: Pick<SyncItem, 'kind' | 'itemId' | 'name' | 'change'>[];
  resultsSent: number;
  resultsGot: number;
  /** D99: result decisions sent and got (BR-SYNC-19). */
  decisionsSent: number;
  /** D114: items held back on this computer (BR-SYNC-22). */
  kept?: number;
  decisionsGot: number;
  /** The new Sync # when something was sent. */
  sync?: number;
}

/**
 * BR-SYNC-04..06 (D95): one Sync for the whole project. Items the cloud changed (and conflicts resolved Take cloud) come
 * here; items changed here (and conflicts resolved Keep mine) go up as one numbered sync with the note; results go both
 * ways. `expect`: the review's token; a different status refuses (SyncChangedError). Every conflict needs a choice.
 */
export function syncProject(
  w: MockWorld,
  userId: ID,
  projectId: ID,
  opts: { resolutions?: Record<string, Resolution>; note?: string; expect?: string; hold?: string[] },
  now: string,
): SyncOutcome {
  checkCloud(w, userId, projectId, now);
  const db = desktopOf(w, userId);
  const cp = connection(db, projectId);
  assertCanSync(w, cp.cloudProjectId, userId);
  const status = syncStatus(w, userId, projectId)!;
  if (opts.expect !== undefined && opts.expect !== reviewToken(status)) throw new SyncChangedError();
  const resolutions = opts.resolutions ?? {};
  if (status.items.some((i) => i.direction === 'conflict' && !resolutions[i.key])) throw new Error('Choose Keep mine or Take cloud for every conflict.');
  const sync = localSyncOf(db, projectId);
  const heads = cloudHeads(w, cp.cloudProjectId);
  let incoming = status.items.filter((i) => i.direction === 'get' || (i.direction === 'conflict' && resolutions[i.key] === 'take_cloud'));
  const localNow = localItems(db, projectId);
  // D114 (BR-SYNC-22): items held back stay on this computer, with everything that needs them; conflicts can't be held back.
  const sendKeys = new Set(status.items.filter((i) => i.direction === 'send').map((i) => i.key));
  const held = heldWithDependents(
    (opts.hold ?? []).filter((k) => sendKeys.has(k)),
    sendNeeds(status.items, (k) => localNow.get(k)?.content, (k) => sync.items[k]?.base),
  );
  const outgoing = status.items.filter((i) => (i.direction === 'send' && !held.has(i.key)) || (i.direction === 'conflict' && resolutions[i.key] === 'keep_mine'));
  // D102: a test kept or sent into a suite the cloud removed keeps that suite: the suite goes back up instead of going away here.
  const keptSuites = new Set(outgoing.filter((i) => i.kind === 'test').map((i) => (localNow.get(i.key)?.content as TestContent | undefined)?.suiteId).filter(Boolean));
  const restored = incoming.filter((i) => i.kind === 'suite' && keptSuites.has(i.itemId) && heads.get(i.key)?.deleted && localNow.has(i.key));
  if (restored.length) {
    incoming = incoming.filter((i) => !restored.includes(i));
    outgoing.push(...restored.map((i) => ({ ...i, direction: 'send' as const, change: 'added' as const })));
  }
  const refused = outgoing.filter((i) => i.blocked);
  if (refused.length) throw new RoleCannotSendError(refused.map((i) => i.name));

  // Get: the cloud's content here; this computer is then based on it.
  applyAll(
    db,
    projectId,
    incoming.map((i) => ({ kind: i.kind, itemId: i.itemId, content: heads.get(i.key)?.content })),
  );
  const applied = localItems(db, projectId);
  for (const i of incoming) {
    const head = heads.get(i.key)!;
    if (head.content) sync.items[i.key] = { basedOn: head.number, base: structuredClone(applied.get(i.key)?.content ?? head.content) };
    else delete sync.items[i.key];
  }

  // Keep mine on a test: it gets the next version above both sides (BR-SYNC-08).
  for (const i of outgoing) {
    if (i.kind !== 'test' || i.direction !== 'conflict') continue;
    const ct = heads.get(i.key)?.content as TestContent | undefined;
    const t = db.tests.find((x) => x.id === i.itemId);
    if (t && ct && !sameTest(toSyncedTest(t), ct)) t.version = keepMineVersion(t.version, ct.version);
  }

  // Send: one numbered sync with every item changed here.
  const local = localItems(db, projectId);
  const toSend = resultsToSend(db, projectId);
  // BR-SYNC-18: a script reset by a test this sync got doesn't go up (the cloud drops its own copy).
  const sending = outgoing.filter((i) => !(i.kind === 'script' && !local.get(i.key)?.content));
  // BR-SYNC-05 (D101, D117): only library changes make a numbered Sync; results and result decisions go up by themselves.
  const number = sending.length ? w.cloud.syncs.filter((s) => s.cloudProjectId === cp.cloudProjectId).reduce((n, s) => Math.max(n, s.number), 0) + 1 : undefined;
  const changes: SyncChange[] = [];
  for (const i of sending) {
    const here = local.get(i.key)?.content;
    const revision = (heads.get(i.key)?.number ?? 0) + 1;
    w.cloud.revisions.push({
      id: `rev-${cp.cloudProjectId}-${i.key}-${revision}`,
      cloudProjectId: cp.cloudProjectId,
      kind: i.kind,
      itemId: i.itemId,
      number: revision,
      sync: number!,
      by: userId,
      at: now,
      ...(here ? { content: structuredClone(here) } : { deleted: true }),
    });
    if (here) sync.items[i.key] = { basedOn: revision, base: structuredClone(here) };
    else delete sync.items[i.key];
    changes.push({ kind: i.kind, itemId: i.itemId, name: i.name, change: i.change, revision });
  }
  if (number && sending.some((i) => i.kind === 'test')) {
    changes.push(...sendFittingScripts(w, cp.cloudProjectId, number, userId, now, sync, local, held));
    changes.push(...dropStaleScripts(w, cp.cloudProjectId, number, userId, now, sync));
  }

  // Results both ways (BR-SYNC-09, BR-SYNC-11).
  const me = userName(w, userId);
  const runById = new Map(db.runs.map((r) => [r.id, r]));
  for (const r of toSend) {
    const run = runById.get(r.runId)!;
    if (!w.cloud.runs.some((x) => x.id === run.id)) {
      nameOnUpload(w, cp.cloudProjectId, run);
      w.cloud.runs.push({ ...runForCloud(run, me), projectId: cp.cloudProjectId });
    }
    w.cloud.results.push(resultForCloud(r));
    sync.pushedResultIds.push(r.id);
  }
  const resultsGot = addCloudResults(w, db, projectId, cp.cloudProjectId, now);
  const decided = mergeDecisions(w, db, cp.cloudProjectId);
  if (number) {
    w.cloud.syncs.push({
      id: `sync-${cp.cloudProjectId}-${number}`,
      cloudProjectId: cp.cloudProjectId,
      number,
      by: userId,
      at: now,
      ...(opts.note?.trim() ? { note: opts.note.trim() } : {}),
      changes,
      results: 0, // D101: results upload by themselves, never as part of a numbered Sync
      // D117: result decisions leave no record on a Sync either (it would depend on timing).
    });
    audit(w, userId, now, { action: 'synced', cloudProjectId: cp.cloudProjectId, projectName: w.cloud.projects.find((p) => p.id === cp.cloudProjectId)?.name, syncNumber: number });
  }
  // An item that already matches the cloud but has no base yet (e.g. a copied project) is now based on the cloud's version,
  // so a later change on either side is a send or a get, not a conflict.
  const after = localItems(db, projectId);
  for (const [key, h] of cloudHeads(w, cp.cloudProjectId)) {
    const here = after.get(key)?.content;
    if (sync.items[key] || !h.content || !here || contentHash(h.kind, here) !== contentHash(h.kind, h.content)) continue;
    sync.items[key] = { basedOn: h.number, base: structuredClone(here) };
  }
  sync.lastSyncedAt = now;
  checkCloud(w, userId, projectId, now);
  const pick = (i: SyncItem) => ({ kind: i.kind, itemId: i.itemId, name: i.name, change: i.change });
  return {
    sent: sending.map(pick),
    got: incoming.map(pick),
    resultsSent: toSend.length,
    resultsGot,
    decisionsSent: decided.sent,
    decisionsGot: decided.got,
    ...(number ? { sync: number } : {}),
    ...(held.size ? { kept: held.size } : {}),
  };
}

/** What the sync review compares for one item: this computer, the version it is based on, and the cloud's latest. */
export interface ItemStates {
  here?: SyncContent;
  base?: SyncContent;
  cloud?: SyncContent;
  /** People whose cloud changes after the version this computer is based on Keep mine would replace (user ids). */
  replacedBy: ID[];
}

/** The states of every item in the status (checks the cloud first). */
export function itemStates(w: MockWorld, userId: ID, projectId: ID): Map<string, ItemStates> {
  const db = desktopOf(w, userId);
  const cp = connection(db, projectId);
  const local = localItems(db, projectId);
  const heads = cloudHeads(w, cp.cloudProjectId);
  const sync = localSyncOf(db, projectId);
  const out = new Map<string, ItemStates>();
  for (const i of syncStatus(w, userId, projectId)?.items ?? []) {
    const entry = sync.items[i.key];
    const head = heads.get(i.key);
    const basedOn = entry?.basedOn ?? 0;
    const here = local.get(i.key)?.content;
    out.set(i.key, {
      ...(here ? { here } : {}),
      ...(entry ? { base: entry.base } : {}),
      ...(head?.content ? { cloud: head.content } : {}),
      replacedBy: [...new Set(w.cloud.revisions.filter((r) => r.cloudProjectId === cp.cloudProjectId && itemKey(r.kind, r.itemId) === i.key && r.number > basedOn).map((r) => r.by))],
    });
  }
  return out;
}

// ---------- Sync history (BR-SYNC-16) ----------
/**
 * Bring this version back: an item here becomes its state in an earlier sync, as a change on this computer, so the next
 * Sync sends it. A suite's tests that differ from the cloud's latest get the next version (BR-SYNC-08).
 */
/** Returns false when the item here is already as it was in that sync (D131: nothing to bring back, nothing to send). */
export function bringBack(w: MockWorld, userId: ID, projectId: ID, syncNumber: number, key: string, now: string): boolean {
  const db = desktopOf(w, userId);
  const cp = connection(db, projectId);
  assertCanSync(w, cp.cloudProjectId, userId);
  // BR-SYNC-15 (D106): bringing a version back changes the library, which a Tester can't.
  if (!canChangeLibrary(roleIn(w, cp.cloudProjectId, userId))) throw new Error("You're a Tester in this project, so you can't change the library. Ask a project Admin to make you an Editor.");
  const { kind, itemId } = parseItemKey(key);
  const rev = w.cloud.revisions.find((r) => r.cloudProjectId === cp.cloudProjectId && r.kind === kind && r.itemId === itemId && r.sync === syncNumber);
  if (!rev?.content) throw new Error('That sync removed it, so there is no version to bring back.');
  // D131: already as it was then (a test compared without its version number, which Bring back raises anyway).
  const here = localItems(db, projectId).get(key)?.content;
  const unversioned = (c: SyncContent | undefined) => (c && kind === 'test' ? ({ ...(c as TestContent), version: 0 } as SyncContent) : c);
  if (sameContent(kind, unversioned(here), unversioned(rev.content))) return false;
  const content = structuredClone(rev.content);
  if (kind === 'test') {
    const latest = cloudHeads(w, cp.cloudProjectId).get(key)?.content as TestContent | undefined;
    const t = content as TestContent;
    if (latest && !sameTest(t, latest)) t.version = keepMineVersion(t.version, latest.version);
  }
  applyAll(db, projectId, [{ kind, itemId, content }]);
  if (!cloudBlock(db, w)) checkCloud(w, userId, projectId, now);
  return true;
}

// ---------- connecting projects (BR-SYNC-17) ----------
/** A cloud project has content when anything was ever synced to it. */
export const cloudProjectHasContent = (w: MockWorld, cloudProjectId: ID) => w.cloud.revisions.some((r) => r.cloudProjectId === cloudProjectId);

/** Connect a local project to an empty cloud project and send everything as the first sync (with ended runs' results). */
export function connectProject(w: MockWorld, userId: ID, projectId: ID, cloudProjectId: ID, now: string): SyncOutcome {
  const db = desktopOf(w, userId);
  const project = db.projects.find((p) => p.id === projectId);
  const cp = w.cloud.projects.find((p) => p.id === cloudProjectId);
  if (!project || !cp) throw new Error('Project not found.');
  if (project.cloud) throw new Error('This project is already connected. Disconnect it first.');
  assertCanSync(w, cloudProjectId, userId);
  // BR-SYNC-17: connecting sends the whole library as Sync #1, so it needs a role that may change the library (D106: not a Tester).
  if (!canChangeLibrary(roleIn(w, cloudProjectId, userId))) throw new Error('Only an Admin or Editor of this cloud project can connect a project to it. As a Tester, use Get project from cloud.');
  assertCloudReachable(db, w);
  if (cloudProjectHasContent(w, cloudProjectId)) throw new CloudProjectNotEmptyError();
  if (db.projects.some((p) => p.cloud?.cloudProjectId === cloudProjectId)) throw new Error('Another project on this computer is already connected to it.');
  project.cloud = { cloudProjectId, name: cp.name, connectedAt: now };
  // D105: this computer's runs of the project take the person's run code ("Run #12" → "Run ST-12").
  for (const r of db.runs) if (r.projectId === projectId && !r.pulledAt && !r.runCode) r.runCode = userRunCode(w, userId);
  db.sync ??= {};
  db.sync[projectId] = { items: {}, pushedResultIds: [] };
  audit(w, userId, now, { action: 'project_connected', cloudProjectId, projectName: cp!.name });
  return syncProject(w, userId, projectId, { note: 'First sync' }, now);
}

/** Get project from cloud: a new local project, already connected, with everything at its latest (passwords are entered on this computer, D103). */
export function getProjectFromCloud(w: MockWorld, userId: ID, cloudProjectId: ID, now: string, newId: () => ID): Project {
  const db = desktopOf(w, userId);
  const cp = w.cloud.projects.find((p) => p.id === cloudProjectId);
  if (!cp) throw new Error('Cloud project not found.');
  assertCanSync(w, cloudProjectId, userId);
  assertCloudReachable(db, w);
  const existing = db.projects.find((p) => p.cloud?.cloudProjectId === cloudProjectId);
  if (existing) throw new Error(`"${existing.name}" on this computer is already connected to it.`);
  const names = db.projects.map((p) => p.name);
  const project: Project = {
    id: newId(),
    name: isProjectNameTaken(cp.name, names) ? uniqueProjectName(cp.name, names) : cp.name, // BR-PROJECT-01: "<name> (2)"
    createdAt: now,
    defaultModel: db.globalSettings.providers[0]?.defaultModel ?? '', // BR-PROVIDER-03 (D120): none yet; the first provider added sets it
    environments: [],
    platforms: [],
    settings: { visualComparison: true, runDefaults: { headless: false, parallel: false, workers: 2, maxAiSteps: 40, maxActionsPerStep: 10 } },
    cloud: { cloudProjectId, name: cp.name, connectedAt: now },
  };
  db.projects.push(project);
  db.sync ??= {};
  db.sync[project.id] = { items: {}, pushedResultIds: [] };
  syncProject(w, userId, project.id, {}, now);
  audit(w, userId, now, { action: 'project_connected', cloudProjectId, projectName: cp.name, got: true });
  return project;
}

/** Disconnect: the local project stays as it is and stops syncing. */
export function disconnectProject(w: MockWorld, userId: ID, projectId: ID): void {
  const db = desktopOf(w, userId);
  const project = db.projects.find((p) => p.id === projectId);
  if (!project?.cloud) return;
  audit(w, userId, new Date().toISOString(), { action: 'project_disconnected', cloudProjectId: project.cloud.cloudProjectId, projectName: w.cloud.projects.find((p) => p.id === project.cloud!.cloudProjectId)?.name ?? project.cloud.name });
  delete project.cloud;
  delete db.sync?.[projectId];
}
