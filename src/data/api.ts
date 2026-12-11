/**
 * Data layer: the ONLY functions screens may call (CLAUDE.md rule 1, docs/07-data-model.md § Data layer).
 * All functions are async and return domain types. Today they read a mock store; developers replace the bodies
 * with real calls and keep the signatures.
 *
 * Slice 0: read functions work against the seed. Functions a later slice needs reject with NotBuiltYetError
 * naming that slice. Parameter/return shapes not defined in 07 are marked "shape to confirm".
 */
import type {
  AiProvider,
  Account,
  Browser,
  CcReason,
  Chat,
  FailReason,
  GlobalSettings,
  ID,
  KnowledgeItem,
  Mode,
  Project,
  ProjectRole,
  Result,
  Run,
  Status,
  Suite,
  TestCase,
  TestData,
} from './types';
import { currentUserName, currentUserRunCode, delay, getDb, getWorld, mutate, mutateWorld, replaceDb } from './mock/store';
import { pushDecisions, uploadRun } from './mock/syncEngine';
import { createSeed, type MockDb } from './mock/seed';
import { copyName, isProjectNameTaken, uniqueProjectName } from '@/lib/projectRules';
import { projectsToSwitch } from '@/lib/providers';
import { duplicateAccount } from '@/lib/knowledge';
import { changeEffect, cloneTestCase, compareTestIds, idAfterMove, matchesFilters, nextTestId, NOT_IN_A_SUITE_PREFIX, prefixOf, validateSuite } from '@/lib/suiteRules';
import { suggestRows, type Technique } from './mock/suggestRows';
import { readImportFile, sampleImportFile } from './mock/importFile';
import * as engine from './mock/runEngine';
import type { EngineEvent, Narration } from './mock/runEngine';
import { planTest, preflight, scopeLabel, type PreflightCheck, type TestPlan } from '@/lib/runPlan';
import { frsForTest, snapshotEnvironment } from '@/lib/runRules';
export { UnsupportedImportFileError } from './mock/importFile';
import { contentToSteps, normaliseHeader, parseBrowserList, planImport, readTemplateCsv, recognisedColumns, templateCsv, updateFromRow, type ImportPlan, type TemplateRow } from '@/lib/importRules';
import { defaultTitle } from '@/lib/editorRules';
import { platformForStartPage, allBrowserSteps, applyOverride, browserEvidence, buildBugReportFor, canOverride, latestResultBefore, markResult, matchesResultFilters, unmarkResult, NO_RESULT_FILTERS, setVisualDismissed, validateOverride, type BugReport, type OverrideInput, type ResultFilterState } from '@/lib/resultRules';
import { isOwnRun, latestResultsByStart, nextRunNumber, runName, toSettingsContent } from '@/lib/syncRules';
import { canChangeLibrary, projectRoleLabels } from '@/lib/accessRules';
import { APP_VERSION, CURRENT_USER, LOCAL_PROFILE_ID, mockRunVersions } from './mock/seed';
import { canReadFormat, nextMinorVersion, runBlockingRestart } from '@/lib/versions';
import { TEAMMATE_SCREENSHOT_CACHE_BYTES, screenshotIdsOf } from '@/lib/storageRules';
import { validateProfileName } from '@/lib/people';
import { buildManualResult, nextUntested, validateManualResult, validateTestedOn, type ManualResultInput } from '@/lib/manualRules';
import { AI_CASE_FIELDS, isLibraryTest, moveBlockerLabels, moveBlockers, TRAY_INLINE_FIELDS } from '@/lib/exploreRules';
export type { BugReport };
export * from './cloud';

/**
 * D106: your role in this connected project can't change its library (a Tester). The real product's server refuses it;
 * here the data layer does. Known issue marks, overrides, Looks fine and your own account passwords stay allowed.
 */
export class LibraryLockedError extends Error {
  constructor(role: ProjectRole) {
    super(`Your role in this project is ${projectRoleLabels[role]}: you can run tests, review results, override and mark known issues, but not change suites, tests, environments or knowledge. Ask a project Admin to make you an Editor.`);
    this.name = 'LibraryLockedError';
  }
}
function assertCanChangeLibrary(db: MockDb, projectId: ID): void {
  const role = db.projects.find((p) => p.id === projectId)?.cloud?.role;
  if (!canChangeLibrary(role)) throw new LibraryLockedError(role!);
}

export class NotFoundError extends Error {
  constructor(what: string, id: ID) {
    super(`${what} not found: ${id}`);
    this.name = 'NotFoundError';
  }
}

export class NotBuiltYetError extends Error {
  constructor(fn: string, slice: number) {
    super(`${fn} is not built yet (Slice ${slice})`);
    this.name = 'NotBuiltYetError';
  }
}

/** Return a copy so screens can never mutate the store. */
async function respond<T>(value: () => T): Promise<T> {
  await delay();
  return structuredClone(value());
}


/** BR-EXPLORE-07: the project's library (tests in Suites). Tray and discarded AI cases are never part of it. */
function libraryOf(db: MockDb, projectId: ID): TestCase[] {
  return db.tests.filter((t) => t.projectId === projectId && isLibraryTest(t));
}
/** A library test by id; tray and discarded AI cases are "not found" here (BR-EXPLORE-07). */
function findLibraryTest(db: MockDb, id: ID): TestCase {
  const t = db.tests.find((x) => x.id === id && isLibraryTest(x));
  if (!t) throw new NotFoundError('Test', id);
  return t;
}

function find<T extends { id: ID }>(list: T[], id: ID, what: string): T {
  const item = list.find((x) => x.id === id);
  if (!item) throw new NotFoundError(what, id);
  return item;
}

// ---------- parameter types (shape to confirm in the slice that uses them) ----------
export interface TestListFilters { search?: string; latestStatus?: Status }
export type ImportDuplicateChoice = 'update' | 'skip' | 'import_as_new'; // BR-IMPORT-06
/** Import file check (3.3 step 2). Shape to confirm. */
export interface ImportCheck {
  fileName: string;
  /** Prototype: an Excel file was read as the sample test set (no spreadsheet library in the prototype). */
  simulatedExcel: boolean;
  rowsRead: number;
  recognised: string[];
  ignored: string[];
  /** No task_content column → blocking error (BR-IMPORT-03). */
  missingRequired: boolean;
  /** Test IDs that already exist in the project (BR-IMPORT-06). */
  duplicates: string[];
  repeatedInFile: string[];
  rowsWithoutSteps: number;
  /** What each duplicate choice would do (step 3 Review). */
  previews: Record<ImportDuplicateChoice, ImportPreview>;
}
export interface ImportPreview {
  /** One line per suite (new or existing), then Not in a suite (name null). */
  suites: { name: string | null; isNew: boolean; create: number; update: number }[];
  skipped: number;
  /** Update only: fields that have a value now and an empty cell in the file, so they will be cleared (D50). */
  fieldsCleared: number;
}
export interface ImportResult { created: number; updated: number; skipped: number; suitesCreated: number }
export interface RunOptions {
  projectId: ID;
  testIds: ID[];
  environmentId: ID;
  browsers: Browser[];
  model: string;
  forceAi: boolean;
  /** Run dialog › Advanced, prefilled from Project settings › Run defaults. */
  advanced: NonNullable<Run['advanced']>;
}
/** BR-RUN-02 + D53: mode, reason and browsers per test; notRunReason when the test won't run. Shape to confirm. */
export type PlannedTest = TestPlan;
export interface ResultFilters {
  status?: Status;
  reason?: FailReason | CcReason;
  mode?: Mode;
  search?: string;
  worthALook?: boolean;
}
export type { OverrideInput } from '@/lib/resultRules';
export type { ManualResultInput, ManualStatus } from '@/lib/manualRules';
export interface KnownIssueInput { note?: string; ticketRef?: string }
/** Live run events: progress (the run), narration (what the AI is doing now, 5.2), result (a test finished). */
export type RunEvent = EngineEvent;
export type { Narration };

// ---------- global ----------
/** Secrets go in, never come out (07: "secrets never exposed to UI"). The mock only records that one was given. Shape to confirm. */
export interface ProviderSecrets { apiKey?: string; accessKeyId?: string; secretAccessKey?: string }
export type ProviderInput = Omit<AiProvider, 'id' | 'hasSecret'> & { id?: ID };

export async function getGlobalSettings(): Promise<GlobalSettings> {
  return respond(() => getDb().globalSettings);
}
/**
 * Saves cost saving, theme and developer mode. Providers are saved with saveProvider (they carry secrets).
 * `typeSafeKey` (Browser Use + Jev) is write-only. Shape to confirm.
 */
export async function saveGlobalSettings(settings: GlobalSettings, secrets: { typeSafeKey?: string } = {}): Promise<GlobalSettings> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const hasKey = db.globalSettings.costSaving.hasKey || Boolean(secrets.typeSafeKey?.trim());
      db.globalSettings = {
        providers: db.globalSettings.providers,
        costSaving: { ...settings.costSaving, hasKey },
        theme: settings.theme,
        developerMode: settings.developerMode,
        ...(settings.setupSkipped || db.globalSettings.setupSkipped ? { setupSkipped: true } : {}), // D113
        profile: db.globalSettings.profile ?? structuredClone(DEFAULT_GLOBAL_SETTINGS.profile), // D118: changed only by saveProfile
      };
      return db.globalSettings;
    }),
  );
}
/**
 * D118 (BR-PEOPLE-02): change your name. Every screen shows it on your runs, overrides and marks, earlier ones too (records
 * keep who made them; the name is looked up).
 */
export async function saveProfile(input: { name: string }): Promise<GlobalSettings> {
  await delay();
  const error = validateProfileName(input.name);
  if (error) throw new Error(error);
  // D119: a profile linked to a QAI Cloud account takes its name from there (a Workspace admin changes it in QAI Cloud › Users).
  if (getWorld().cloud.users.some((u) => u.id === getDb().globalSettings.profile?.id)) throw new Error('Your name comes from your QAI Cloud account.');
  return structuredClone(
    mutate((db) => {
      db.globalSettings = { ...db.globalSettings, profile: { ...db.globalSettings.profile, name: input.name.trim() } };
      return db.globalSettings;
    }),
  );
}
/** Adds a provider (no id) or updates one. BR-PROVIDER-01: secrets are write-only; empty secrets keep the saved ones. Shape to confirm. */
export async function saveProvider(input: ProviderInput, secrets: ProviderSecrets): Promise<AiProvider> {
  await delay();
  const given = Object.values(secrets).some((s) => Boolean(s?.trim()));
  // Never save partial secrets: AWS Bedrock access key ID and secret access key are saved together or not at all.
  if (input.kind === 'aws_bedrock' && Boolean(secrets.accessKeyId?.trim()) !== Boolean(secrets.secretAccessKey?.trim())) {
    throw new Error('Enter both the access key ID and the secret access key.');
  }
  return structuredClone(
    mutate((db) => {
      const existing = input.id ? find(db.globalSettings.providers, input.id, 'Provider') : undefined;
      const provider: AiProvider = { ...input, id: existing?.id ?? newId('prov'), hasSecret: given || Boolean(existing?.hasSecret) };
      db.globalSettings.providers = existing
        ? db.globalSettings.providers.map((p) => (p.id === provider.id ? provider : p))
        : [...db.globalSettings.providers, provider];
      // D113: a project made without an AI provider has no default model yet; it takes this provider's.
      for (const p of db.projects) if (!p.defaultModel) p.defaultModel = provider.defaultModel;
      return provider;
    }),
  );
}
export interface ModelSwitch { projectId: ID; projectName: string; from: string; to: string }
/**
 * Removes a provider (with its secrets). BR-PROVIDER-02 (D120): the last one can be removed too.
 * BR-PROVIDER-03: projects whose default model only that provider offered switch to the first remaining provider's
 * default model; the switches are returned so the UI can tell the user. Shape to confirm.
 */
export async function removeProvider(providerId: ID): Promise<{ switched: ModelSwitch[] }> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const removed = find(db.globalSettings.providers, providerId, 'Provider');
      const remaining = db.globalSettings.providers.filter((p) => p.id !== providerId);
      const withModels = (p: AiProvider) => ({ provider: p, models: MOCK_MODELS[p.kind] });
      const switches = projectsToSwitch(db.projects, withModels(removed), remaining.map(withModels));
      const switched = switches.map(({ project, newModel }) => {
        const from = project.defaultModel;
        project.defaultModel = newModel;
        return { projectId: project.id, projectName: project.name, from, to: newModel };
      });
      db.globalSettings.providers = remaining;
      // D120: the last one can go (manual testing needs no AI); Welcome doesn't come back, as after Skip for now.
      if (remaining.length === 0) db.globalSettings.setupSkipped = true;
      return { switched };
    }),
  );
}
/**
 * Models offered by a provider. Real QAI: asked from the provider. Mock: a fixed list per provider.
 * AWS Bedrock uses a typed model id instead (1.1). Shape to confirm.
 */
export async function listModels(kind: AiProvider['kind']): Promise<string[]> {
  return respond(() => MOCK_MODELS[kind]);
}
const MOCK_MODELS: Record<AiProvider['kind'], string[]> = {
  openai: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o'],
  anthropic: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
  gemini: ['gemini-2.5-pro', 'gemini-2.5-flash'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  kimi: ['kimi-k2'],
  siraya: ['siraya-chat'],
  openai_compatible: ['gpt-4.1', 'llama-3.3-70b-instruct', 'qwen2.5-72b-instruct'],
  aws_bedrock: [],
};

// ---------- data on this computer (2.3 › Data) — shape to confirm ----------
const BACKUP_FORMAT = 'qai-backup';
/** D122: file format numbers this QAI reads and writes (raised only when a file's shape changes). */
const BACKUP_FORMAT_VERSION = 1;
const PROJECT_FORMAT_VERSION = 1;

// ---------- screenshots on this computer (D123) ----------
/** Mock: each screenshot counts as an average 1920×1080 step screenshot. Real: measured on disk. */
const MOCK_SCREENSHOT_BYTES = 150 * 1024;
export interface StorageUse {
  /** Screenshots of runs on this computer (BR-KEEP-01: every run's are kept). */
  screenshots: number;
  bytes: number;
  /** D123 (QAI Cloud, BR-KEEP-02): teammates' downloaded screenshots, a cache of at most `limit` bytes. */
  teammates?: { screenshots: number; bytes: number; limit: number };
}
export const screenshotBytes = (count: number): number => count * MOCK_SCREENSHOT_BYTES;
/** D123: how much space screenshots take on this computer (Global settings › Data on this computer). */
export async function getStorageUse(): Promise<StorageUse> {
  return respond(() => {
    const db = getDb();
    const resultsOf = (runs: Run[]) => {
      const ids = new Set(runs.map((r) => r.id));
      return db.results.filter((x) => ids.has(x.runId));
    };
    const own = screenshotIdsOf(resultsOf(db.runs.filter((r) => !r.pulledAt))).size;
    // A teammate's run has screenshots here only once opened (D108); not-downloaded ones take no space.
    const theirs = screenshotIdsOf(resultsOf(db.runs.filter((r) => r.pulledAt && r.screenshotsAt))).size;
    const anyTeammate = db.runs.some((r) => r.pulledAt);
    return {
      screenshots: own,
      bytes: screenshotBytes(own),
      ...(anyTeammate ? { teammates: { screenshots: theirs, bytes: screenshotBytes(theirs), limit: TEAMMATE_SCREENSHOT_CACHE_BYTES } } : {}),
    };
  });
}

// ---------- QAI version and updates (D122) ----------
export interface AppVersion {
  /** This computer's QAI version. */
  version: string;
  /** A newer version downloaded in the background, ready when QAI restarts. */
  updateReady?: string;
}
const appOf = (db: MockDb): AppVersion => db.app ?? { version: APP_VERSION };
/** D122: this computer's QAI version and whether an update is ready. */
export async function getAppVersion(): Promise<AppVersion> {
  return respond(() => appOf(getDb()));
}
/** QAI can't restart while an AI run is running (BR-UPDATE-03); a manual run is saved as you go. */
export class RunInProgressError extends Error {
  constructor(name: string) {
    // D131: the run's name ("Run ST-12" in a connected project, "Run #14" otherwise).
    super(`${name} is running. Restart QAI to update when it finishes.`);
    this.name = 'RunInProgressError';
  }
}
/**
 * D122: restart QAI to install the update that is ready. Real product: the updater installs it and relaunches the app.
 * Mock: the version moves on and the screen reloads.
 */
export async function restartToUpdate(): Promise<AppVersion> {
  return structuredClone(
    mutate((db) => {
      const app = appOf(db);
      if (!app.updateReady) return app;
      const running = runBlockingRestart(db.runs);
      if (running) throw new RunInProgressError(runName(running));
      db.app = { version: app.updateReady };
      return db.app;
    }),
  );
}
/** Prototype only (D122): an update finishes downloading in the background. */
export async function simulateUpdateReady(): Promise<AppVersion> {
  return structuredClone(
    mutate((db) => {
      const app = appOf(db);
      db.app = { ...app, updateReady: nextMinorVersion(app.updateReady ?? app.version) };
      return db.app;
    }),
  );
}
/** D118: the person writing (this computer's profile): their name as it is now, and who they are. */
function me(): { name: string; id: ID } {
  const p = getDb().globalSettings.profile;
  return { name: p?.name ?? CURRENT_USER, id: p?.id ?? LOCAL_PROFILE_ID };
}
const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  providers: [],
  costSaving: { enabled: false, typeSafeModel: 'jev-latest', reasoning: 'none', hasKey: false },
  theme: 'system',
  developerMode: false,
  profile: { id: LOCAL_PROFILE_ID, name: CURRENT_USER },
};

/** Everything on this computer: settings and all projects. */
export async function backUpEverything(): Promise<Blob> {
  await delay();
  const { seedVersion: _v, ...data } = getDb();
  return jsonBlob({ format: BACKUP_FORMAT, version: BACKUP_FORMAT_VERSION, qaiVersion: appOf(getDb()).version, createdAt: new Date().toISOString(), data });
}
/** Replaces everything with the backup's contents. */
export async function restoreFromBackup(file: File): Promise<void> {
  await delay();
  const parsed = upgradeLegacyFields(await readJson(file));
  if (!isRecord(parsed) || parsed.format !== BACKUP_FORMAT || !isRecord(parsed.data) || !Array.isArray(parsed.data.projects)) {
    throw new InvalidFileError('This file is not a QAI backup.');
  }
  if (!canReadFormat(parsed.version, BACKUP_FORMAT_VERSION)) throw new NewerFileError('backup', parsed.qaiVersion);
  const data = parsed.data as unknown as Omit<MockDb, 'seedVersion' | 'accountPasswords' | 'replacedTests' | 'simulatedTurns'> &
    Partial<Pick<MockDb, 'accountPasswords' | 'replacedTests' | 'simulatedTurns'>>;
  // Older backups have no password store, no Undo snapshots and no pending AI turns.
  replaceDb({ ...data, accountPasswords: data.accountPasswords ?? {}, replacedTests: data.replacedTests ?? {}, simulatedTurns: data.simulatedTurns ?? {} });
}
/** Global settings back to defaults (AI providers removed, so QAI shows Welcome). Projects are kept. */
export async function resetSettings(): Promise<GlobalSettings> {
  await delay();
  return structuredClone(
    mutate((db) => {
      // D118: your profile stays (records point to it); a factory reset starts a new one.
      db.globalSettings = { ...structuredClone(DEFAULT_GLOBAL_SETTINGS), profile: db.globalSettings.profile ?? structuredClone(DEFAULT_GLOBAL_SETTINGS.profile) };
      // BR-PROVIDER-03 (D120): with no provider every project has no default model; the first provider added sets it.
      for (const p of db.projects) p.defaultModel = '';
      return db.globalSettings;
    }),
  );
}
/** Removes all projects and settings, like a fresh install. */
export async function factoryReset(): Promise<void> {
  await delay();
  replaceDb({
    globalSettings: structuredClone(DEFAULT_GLOBAL_SETTINGS),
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
  });
}

// ---------- projects ----------
const PROJECT_FORMAT = 'qai-project';
const DEFAULT_PROJECT_SETTINGS: Project['settings'] = {
  visualComparison: true, // BR-VISUAL-01 default on
  runDefaults: { headless: false, parallel: false, workers: 2, maxAiSteps: 40, maxActionsPerStep: 10 }, // 2.2, BR-RUN-12
};

export async function listProjects(): Promise<Project[]> {
  return respond(() => getDb().projects);
}
export async function getProject(projectId: ID): Promise<Project> {
  return respond(() => find(getDb().projects, projectId, 'Project'));
}
export async function createProject(input: Pick<Project, 'name' | 'environments' | 'platforms' | 'defaultModel'>): Promise<Project> {
  await delay();
  return structuredClone(
    mutate((db) => {
      assertNameFree(db, input.name);
      const project: Project = {
        id: newId('p'),
        name: input.name.trim(),
        createdAt: new Date().toISOString(),
        defaultModel: input.defaultModel,
        environments: input.environments.map((e) => ({ ...e, name: e.name.trim() })),
        platforms: input.platforms.map((a) => ({ ...a, name: a.name.trim() })),
        settings: structuredClone(DEFAULT_PROJECT_SETTINGS),
      };
      db.projects.push(project);
      return project;
    }),
  );
}
export async function updateProject(project: Project): Promise<Project> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const before = find(db.projects, project.id, 'Project');
      // D106: environments, platforms and shared settings are library; the name, model and machine settings are yours.
      const shared = (p: Project) => JSON.stringify([p.environments, p.platforms, toSettingsContent(p.settings)]);
      if (shared(before) !== shared(project)) assertCanChangeLibrary(db, project.id);
      assertNameFree(db, project.name, project.id);
      const next = { ...structuredClone(project), name: project.name.trim() };
      const envIds = new Set(next.environments.map((e) => e.id));
      const platformIds = new Set(next.platforms.map((a) => a.id));
      next.platforms = next.platforms.map((a) => ({ ...a, urls: Object.fromEntries(Object.entries(a.urls).filter(([envId]) => envIds.has(envId))) }));
      // Removing an environment or platform removes its accounts (2.4 asks for confirmation first). Runs keep their record.
      const gone = db.accounts.filter((a) => a.projectId === project.id && (!envIds.has(a.environmentId) || !platformIds.has(a.platformId)));
      for (const a of gone) delete db.accountPasswords[a.id];
      db.accounts = db.accounts.filter((a) => !gone.includes(a));
      db.projects = db.projects.map((p) => (p.id === project.id ? next : p));
      return next;
    }),
  );
}
/** Deletes the project and everything in it. */
export async function deleteProject(projectId: ID): Promise<void> {
  await delay();
  mutate((db) => {
    find(db.projects, projectId, 'Project');
    removeProjectData(db, projectId);
  });
}
function removeProjectData(db: MockDb, projectId: ID): void {
  const runIds = new Set(db.runs.filter((r) => r.projectId === projectId).map((r) => r.id));
  for (const a of db.accounts) if (a.projectId === projectId) delete db.accountPasswords[a.id];
  db.projects = db.projects.filter((p) => p.id !== projectId);
  db.accounts = db.accounts.filter((x) => x.projectId !== projectId);
  db.knowledge = db.knowledge.filter((x) => x.projectId !== projectId);
  db.suites = db.suites.filter((x) => x.projectId !== projectId);
  db.tests = db.tests.filter((x) => x.projectId !== projectId);
  db.runs = db.runs.filter((x) => x.projectId !== projectId);
  db.results = db.results.filter((x) => !runIds.has(x.runId));
  db.chats = db.chats.filter((x) => x.projectId !== projectId);
}
/** BR-PROJECT-01: project names are unique on this computer (case-insensitive). */
function assertNameFree(db: MockDb, name: string, exceptProjectId?: ID): void {
  const others = db.projects.filter((p) => p.id !== exceptProjectId).map((p) => p.name);
  if (isProjectNameTaken(name, others)) throw new DuplicateProjectNameError(name.trim());
}
/**
 * One file with the project's suites, tests, scripts, knowledge, accounts, runs, results and AI chats (2.2 › Data).
 * includePasswords (default true, D37): account passwords in readable form; without them the accounts arrive with no password.
 */
export async function exportProject(projectId: ID, opts: { includePasswords?: boolean } = {}): Promise<Blob> {
  const includePasswords = opts.includePasswords ?? true;
  await delay();
  const db = getDb();
  const project = find(db.projects, projectId, 'Project');
  const runIds = new Set(db.runs.filter((r) => r.projectId === projectId).map((r) => r.id));
  return jsonBlob({
    format: PROJECT_FORMAT,
    version: PROJECT_FORMAT_VERSION,
    qaiVersion: appOf(db).version,
    exportedAt: new Date().toISOString(),
    project: { ...project, cloud: undefined }, // BR-SYNC-17: an exported copy is not connected
    accounts: db.accounts.filter((x) => x.projectId === projectId).map((a) => (includePasswords ? a : { ...a, hasPassword: false })),
    knowledge: db.knowledge.filter((x) => x.projectId === projectId),
    suites: db.suites.filter((x) => x.projectId === projectId),
    tests: db.tests.filter((x) => x.projectId === projectId),
    runs: db.runs.filter((x) => x.projectId === projectId),
    results: db.results.filter((x) => runIds.has(x.runId)),
    chats: db.chats.filter((x) => x.projectId === projectId),
    accountPasswords: db.accounts
      .filter((a) => includePasswords && a.projectId === projectId && db.accountPasswords[a.id] !== undefined)
      .map((a) => ({ accountId: a.id, password: db.accountPasswords[a.id]! })),
  });
}
/**
 * What to do when the exported project is already on this computer (BR-PROJECT-02):
 * 'replace' overwrites it (its local runs and changes are lost) · 'copy' adds it as "<name> (copy)" with new IDs.
 */
export type ExistingProjectChoice = 'replace' | 'copy';

/**
 * Adds an exported project (handover). If the project is already here and no choice is given, rejects with
 * ProjectExistsError so the UI can ask (BR-PROJECT-02). A different project whose name is taken gets "<name> (2)" (BR-PROJECT-01).
 */
export async function importProject(file: File, onExisting?: ExistingProjectChoice): Promise<Project> {
  await delay();
  const parsed = upgradeLegacyFields(await readJson(file));
  if (!isRecord(parsed) || parsed.format !== PROJECT_FORMAT || !isRecord(parsed.project) || typeof parsed.project.id !== 'string') {
    throw new InvalidFileError('This file is not a QAI project export.');
  }
  if (!canReadFormat(parsed.version, PROJECT_FORMAT_VERSION)) throw new NewerFileError('project file', parsed.qaiVersion);
  let x = parsed as unknown as ProjectExport;
  return structuredClone(
    mutate((db) => {
      const existing = db.projects.find((p) => p.id === x.project.id);
      if (existing && !onExisting) throw new ProjectExistsError(existing.name);
      if (existing && onExisting === 'replace') {
        removeProjectData(db, existing.id);
      } else if (existing && onExisting === 'copy') {
        x = withNewIds(x);
        x.project.name = copyName(x.project.name, db.projects.map((p) => p.name));
      }
      const names = db.projects.map((p) => p.name);
      if (isProjectNameTaken(x.project.name, names)) x.project.name = uniqueProjectName(x.project.name, names);
      delete x.project.cloud; // BR-SYNC-17: an imported project is not connected
      db.projects.push(x.project);
      db.accounts.push(...(x.accounts ?? []));
      db.knowledge.push(...(x.knowledge ?? []));
      db.suites.push(...(x.suites ?? []));
      db.tests.push(...(x.tests ?? []));
      db.runs.push(...(x.runs ?? []));
      db.results.push(...(x.results ?? []));
      db.chats.push(...(x.chats ?? []));
      for (const ap of x.accountPasswords ?? []) db.accountPasswords[ap.accountId] = ap.password;
      return x.project;
    }),
  );
}
interface ProjectExport {
  project: Project;
  accounts: Account[];
  knowledge: KnowledgeItem[];
  suites: Suite[];
  tests: TestCase[];
  runs: Run[];
  results: Result[];
  chats: Chat[];
  accountPasswords?: { accountId: ID; password: string }[];
}
/** A copy needs its own IDs: every entity ID is replaced everywhere it is referenced. */
function withNewIds(x: ProjectExport): ProjectExport {
  const suffix = crypto.randomUUID().slice(0, 6);
  const ids = new Map<string, string>();
  const entities = [[x.project], x.accounts ?? [], x.knowledge ?? [], x.suites ?? [], x.tests ?? [], x.runs ?? [], x.results ?? [], x.chats ?? []].flat() as { id: ID }[];
  for (const e of entities) ids.set(e.id, `${e.id}-${suffix}`);
  const remap = (v: unknown): unknown => {
    if (typeof v === 'string') return ids.get(v) ?? v;
    if (Array.isArray(v)) return v.map(remap);
    if (isRecord(v)) return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, remap(val)]));
    return v;
  };
  return remap(x) as ProjectExport;
}

/**
 * Prototype only (Global settings > Advanced, developer mode on): replaces all projects with the sample data.
 * Keeps global settings (AI providers etc.). Developers remove this together with the mock.
 */
export async function loadSampleData(): Promise<void> {
  await delay();
  const { seedVersion: _v, globalSettings: _g, ...sample } = createSeed();
  replaceDb({ ...sample, globalSettings: structuredClone(getDb().globalSettings) });
}

// ---------- file helpers ----------
export class InvalidFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidFileError';
  }
}
/** BR-UPDATE-02: a file from a newer QAI, in a format this one doesn't know. */
export class NewerFileError extends InvalidFileError {
  constructor(what: string, madeWith: unknown) {
    super(`This ${what} is from a newer QAI${typeof madeWith === 'string' ? ` (${madeWith})` : ''}. Update QAI to import it.`);
    this.name = 'NewerFileError';
  }
}
export class DuplicateProjectNameError extends Error {
  constructor(public projectName: string) {
    super('A project with this name already exists. Choose another name.');
    this.name = 'DuplicateProjectNameError';
  }
}
export class ProjectExistsError extends Error {
  constructor(public projectName: string) {
    super(`"${projectName}" is already on this computer.`);
    this.name = 'ProjectExistsError';
  }
}
function jsonBlob(value: unknown): Blob {
  return new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
}
async function readJson(file: File): Promise<unknown> {
  try {
    return JSON.parse(await file.text()) as unknown;
  } catch {
    throw new InvalidFileError('This file could not be read.');
  }
}
/**
 * Files saved before D73 call platforms "apps" (`Project.apps`, `Account.appId`, `EnvironmentSnapshot.apps[].appId`).
 * Renames those keys so older project exports and backups still open.
 */
function upgradeLegacyFields(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(upgradeLegacyFields);
  if (!isRecord(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, val]) => [k === 'apps' ? 'platforms' : k === 'appId' ? 'platformId' : k, upgradeLegacyFields(val)]));
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function newId(prefix: string): ID {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

// ---------- accounts and knowledge ----------
export async function listAccounts(projectId: ID): Promise<Account[]> {
  return respond(() => getDb().accounts.filter((a) => a.projectId === projectId));
}
export type AccountInput = Omit<Account, 'id' | 'hasPassword'> & { id?: ID };
/**
 * Adds (no id) or updates an account. `password` is write-only; empty keeps the saved one.
 * BR-ENV-03: role + platform + environment must be unique (DuplicateAccountError). Shape to confirm.
 */
export async function saveAccount(input: AccountInput, password?: string): Promise<Account> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const existing = input.id ? find(db.accounts, input.id, 'Account') : undefined;
      // D106: entering your own password is always allowed; changing the account itself is library.
      const sameAccount = existing && existing.role === input.role.trim() && existing.platformId === input.platformId && existing.environmentId === input.environmentId && existing.username === input.username.trim();
      if (!sameAccount) assertCanChangeLibrary(db, input.projectId);
      const clash = duplicateAccount(db.accounts.filter((a) => a.projectId === input.projectId), { ...input, id: existing?.id });
      if (clash) throw new DuplicateAccountError();
      const id = existing?.id ?? newId('acc');
      if (password?.trim()) db.accountPasswords[id] = password;
      const account: Account = { ...input, role: input.role.trim(), username: input.username.trim(), id, hasPassword: db.accountPasswords[id] !== undefined };
      db.accounts = existing ? db.accounts.map((a) => (a.id === id ? account : a)) : [...db.accounts, account];
      return account;
    }),
  );
}
export async function deleteAccount(accountId: ID): Promise<void> {
  await delay();
  mutate((db) => {
    assertCanChangeLibrary(db, find(db.accounts, accountId, 'Account').projectId);
    db.accounts = db.accounts.filter((a) => a.id !== accountId);
    delete db.accountPasswords[accountId];
  });
}
/** Password shown on an explicit "Show password" click only (2.1); never part of listAccounts. Shape to confirm. */
export async function revealAccountPassword(accountId: ID): Promise<string> {
  await delay();
  find(getDb().accounts, accountId, 'Account');
  return getDb().accountPasswords[accountId] ?? '';
}
export class DuplicateAccountError extends Error {
  constructor() {
    super('An account for this role, platform and environment already exists.');
    this.name = 'DuplicateAccountError';
  }
}
export async function listKnowledge(projectId: ID): Promise<KnowledgeItem[]> {
  return respond(() => getDb().knowledge.filter((k) => k.projectId === projectId));
}
export type KnowledgeInput = Omit<KnowledgeItem, 'id' | 'uploadedAt'> & { id?: ID };
/**
 * Adds (no id) or updates a document or skill. A new `file` (upload, Replace, Load skill) sets uploadedAt to now;
 * the mock keeps metadata only. Shape to confirm.
 */
export async function saveKnowledge(input: KnowledgeInput, file?: File | { name: string }): Promise<KnowledgeItem> {
  await delay();
  return structuredClone(
    mutate((db) => {
      assertCanChangeLibrary(db, input.projectId);
      const existing = input.id ? find(db.knowledge, input.id, 'Knowledge item') : undefined;
      const item: KnowledgeItem = {
        ...input,
        name: input.name.trim(),
        id: existing?.id ?? newId('k'),
        uploadedAt: file || !existing ? new Date().toISOString() : existing.uploadedAt,
      };
      db.knowledge = existing ? db.knowledge.map((k) => (k.id === item.id ? item : k)) : [...db.knowledge, item];
      return item;
    }),
  );
}
/** Deletes a document or skill and unlinks it from tests. */
export async function deleteKnowledge(itemId: ID): Promise<void> {
  await delay();
  mutate((db) => {
    assertCanChangeLibrary(db, find(db.knowledge, itemId, 'Knowledge item').projectId);
    db.knowledge = db.knowledge.filter((k) => k.id !== itemId);
    for (const t of db.tests) t.linkedKnowledge = t.linkedKnowledge.filter((id) => id !== itemId);
  });
}

// ---------- suites and tests ----------
export async function listSuites(projectId: ID): Promise<Suite[]> {
  return respond(() => getDb().suites.filter((s) => s.projectId === projectId));
}
/** BR-SUITE-01: name and ID prefix validated (unique; prefix 1–6 capitals/digits, not "T"). Shape to confirm. */
export async function createSuite(projectId: ID, name: string, idPrefix: string): Promise<Suite> {
  await delay();
  return structuredClone(
    mutate((db) => {
      assertCanChangeLibrary(db, projectId);
      const errors = validateSuite({ name, idPrefix }, db.suites.filter((s) => s.projectId === projectId));
      if (errors.name || errors.idPrefix) throw new InvalidSuiteError(errors);
      const suite: Suite = { id: newId('suite'), projectId, name: name.trim(), idPrefix: idPrefix.trim() };
      db.suites.push(suite);
      return suite;
    }),
  );
}
/** Rename a suite and/or change its prefix. Existing test IDs are kept; the prefix applies to new IDs (D43). */
export async function renameSuite(suiteId: ID, name: string, idPrefix: string): Promise<Suite> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const suite = find(db.suites, suiteId, 'Suite');
      assertCanChangeLibrary(db, suite.projectId);
      const errors = validateSuite({ name, idPrefix }, db.suites.filter((s) => s.projectId === suite.projectId), suiteId);
      if (errors.name || errors.idPrefix) throw new InvalidSuiteError(errors);
      suite.name = name.trim();
      suite.idPrefix = idPrefix.trim();
      return suite;
    }),
  );
}
/** BR-SUITE-02: only an empty suite can be deleted ("Move or delete its tests first."). */
export async function deleteSuite(suiteId: ID): Promise<void> {
  await delay();
  mutate((db) => {
    assertCanChangeLibrary(db, find(db.suites, suiteId, 'Suite').projectId);
    if (db.tests.some((t) => t.suiteId === suiteId && isLibraryTest(t))) throw new SuiteNotEmptyError();
    db.suites = db.suites.filter((s) => s.id !== suiteId);
  });
}
export class InvalidSuiteError extends Error {
  constructor(public errors: { name?: string; idPrefix?: string }) {
    super(errors.name ?? errors.idPrefix ?? 'Invalid suite');
    this.name = 'InvalidSuiteError';
  }
}
export class SuiteNotEmptyError extends Error {
  constructor() {
    super('Move or delete its tests first.');
    this.name = 'SuiteNotEmptyError';
  }
}

/**
 * BR-EXPLORE-07: the ONE function for library tests (location 'suites'). Every Suites list, filter, run picker, run scope,
 * count and Overview card uses it; AI cases in Ready for Suites or discarded never appear (D65).
 */
export async function listLibraryTests(projectId: ID, filters: TestListFilters = {}): Promise<TestCase[]> {
  await delay();
  const db = getDb();
  const latest = latestResultsOf(db, projectId);
  const f = { search: filters.search ?? '', status: filters.latestStatus ?? ('all' as const) };
  return structuredClone(libraryOf(db, projectId).filter((t) => matchesFilters(t, latest[t.id]?.status ?? 'not_run', f)));
}
export async function getTest(testId: ID): Promise<TestCase> {
  return respond(() => find(getDb().tests, testId, 'Test'));
}
/**
 * Saves a test. The data layer decides version and script from what changed (BR-VERSION-01, BR-SCRIPT-02, BR-DATA-07):
 * callers never set `version` or `script`. Test ID unique within the project (BR-TEST-01); steps required (BR-TEST-02).
 */
export async function saveTest(test: TestCase): Promise<TestCase> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const before = find(db.tests, test.id, 'Test');
      // BR-SYNC-01, BR-TEST-04: the New badge stays on this computer, so clearing it isn't a library change (a Tester can too).
      const { isNew: _a, ...was } = before;
      const { isNew: _b, ...now } = test;
      if (JSON.stringify(was) === JSON.stringify(now)) {
        before.isNew = test.isNew;
        return before;
      }
      assertCanChangeLibrary(db, before.projectId);
      return applySave(db, test);
    }),
  );
}
/** Version and script follow from what changed (shared by saveTest and import Update). */
function applySave(db: MockDb, test: TestCase): TestCase {
  const before = find(db.tests, test.id, 'Test');
  if (test.steps.every((s) => !s.trim())) throw new Error('A test needs at least one step.');
  assertTestIdFree(db, test.projectId, test.testId, test.id);
  const effect = changeEffect(before, test);
  const next: TestCase = {
    ...structuredClone(test),
    testId: test.testId.trim(),
    title: test.title.trim() || defaultTitle(test.steps), // BR-TEST-02
    version: before.version + (effect.bumpVersion ? 1 : 0),
    script: effect.resetScript && before.script.state === 'recorded' ? { state: 'reset' } : before.script,
    updatedAt: effect.bumpVersion ? new Date().toISOString() : before.updatedAt,
  };
  db.tests = db.tests.map((t) => (t.id === next.id ? next : t));
  return next;
}
function assertTestIdFree(db: MockDb, projectId: ID, testId: string, exceptId?: ID): void {
  if (libraryOf(db, projectId).some((t) => t.id !== exceptId && t.testId.toLowerCase() === testId.trim().toLowerCase())) {
    throw new DuplicateTestIdError(testId.trim());
  }
}
export type NewTestInput = Pick<TestCase, 'projectId' | 'suiteId' | 'testId' | 'title' | 'steps' | 'linkedKnowledge'> &
  Partial<Pick<TestCase, 'description' | 'preconditions' | 'expectedResult' | 'expectedKeywords' | 'startPage' | 'browserPreference' | 'testData'>>;
/** New test written in QAI (3.2): v1, source Written, no script. ID unique (BR-TEST-01), steps required (BR-TEST-02). Shape to confirm. */
export async function createTest(input: NewTestInput): Promise<TestCase> {
  await delay();
  return structuredClone(
    mutate((db) => {
      assertCanChangeLibrary(db, input.projectId);
      if (input.steps.every((s) => !s.trim())) throw new Error('A test needs at least one step.');
      assertTestIdFree(db, input.projectId, input.testId);
      const now = new Date().toISOString();
      const test: TestCase = {
        ...structuredClone(input),
        id: newId('t'),
        location: 'suites',
        testId: input.testId.trim(),
        title: input.title.trim() || defaultTitle(input.steps),
        steps: input.steps.map((x) => x.trim()).filter(Boolean),
        version: 1,
        source: 'written',
        isNew: false,
        script: { state: 'none' },
        visual: { excluded: false, ignoreAreas: [] },
        createdAt: now,
        updatedAt: now,
      };
      db.tests.push(test);
      return test;
    }),
  );
}
export class DuplicateTestIdError extends Error {
  constructor(public testId: string) {
    super(`Another test already uses the ID ${testId}.`);
    this.name = 'DuplicateTestIdError';
  }
}
/** BR-CLONE: copies get the next IDs of their suite's prefix and the same title. Returned in the order given. */
export async function cloneTests(testIds: ID[]): Promise<TestCase[]> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const now = new Date().toISOString();
      return testIds.map((id) => {
        const original = findLibraryTest(db, id);
        assertCanChangeLibrary(db, original.projectId);
        const suite = original.suiteId ? find(db.suites, original.suiteId, 'Suite') : null;
        const taken = libraryOf(db, original.projectId).map((t) => t.testId);
        const copy = cloneTestCase(original, newId('t'), nextTestId(prefixOf(suite), taken), now);
        db.tests.push(copy);
        return copy;
      });
    }),
  );
}
/** Moves tests to a suite or to Not in a suite (null). T- tests get the destination prefix (BR-TEST-05). No version change. */
export async function moveTests(testIds: ID[], suiteId: ID | null): Promise<TestCase[]> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const suite = suiteId ? find(db.suites, suiteId, 'Suite') : null;
      return testIds.map((id) => {
        const t = findLibraryTest(db, id);
        assertCanChangeLibrary(db, t.projectId);
        const taken = libraryOf(db, t.projectId).filter((x) => x.id !== t.id).map((x) => x.testId);
        t.testId = idAfterMove(t, suite, taken);
        t.suiteId = suiteId;
        return t;
      });
    }),
  );
}
/**
 * Deletes tests and returns them (for Undo). Their past results stay in their runs and keep showing the test through
 * the result's snapshot (BR-TEST-06). Knowledge scoped to a deleted test keeps its scope, so Undo restores everything.
 */
export async function deleteTests(testIds: ID[]): Promise<TestCase[]> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const ids = new Set(testIds);
      const removed = db.tests.filter((t) => ids.has(t.id));
      for (const t of removed) assertCanChangeLibrary(db, t.projectId);
      db.tests = db.tests.filter((t) => !ids.has(t.id));
      return removed;
    }),
  );
}
/** Undo of deleteTests: puts the tests back as they were. A display ID taken meanwhile gets the next free one. Shape to confirm. */
export async function restoreTests(tests: TestCase[]): Promise<TestCase[]> {
  await delay();
  return structuredClone(
    mutate((db) =>
      tests.map((t) => {
        if (db.tests.some((x) => x.id === t.id)) return find(db.tests, t.id, 'Test');
        assertCanChangeLibrary(db, t.projectId);
        const suite = t.suiteId ? (db.suites.find((x) => x.id === t.suiteId) ?? null) : null;
        const taken = libraryOf(db, t.projectId).map((x) => x.testId);
        const restored: TestCase = {
          ...structuredClone(t),
          suiteId: suite ? suite.id : null,
          testId: taken.some((id) => id.toLowerCase() === t.testId.toLowerCase()) ? nextTestId(prefixOf(suite), taken) : t.testId,
        };
        db.tests.push(restored);
        return restored;
      }),
    ),
  );
}
/** Latest result of every test in the project, by test id (BR-STATUS-01: the newest run; on one computer run numbers follow start order). Tests never run are absent. Shape to confirm. */
export async function listLatestResults(projectId: ID): Promise<Record<ID, Result>> {
  return respond(() => latestResultsOf(getDb(), projectId));
}
export async function getLatestResult(testId: ID): Promise<Result | null> {
  return respond(() => {
    const db = getDb();
    const t = find(db.tests, testId, 'Test');
    return latestResultsOf(db, t.projectId)[testId] ?? null;
  });
}
/** Every result of a test (this machine's and teammates' pulled runs), newest run start first (BR-SYNC-10). */
export async function getTestHistory(testId: ID): Promise<Result[]> {
  return respond(() => {
    const db = getDb();
    const start = new Map(db.runs.map((r) => [r.id, r.startedAt]));
    return db.results.filter((r) => r.testId === testId).sort((a, b) => ((start.get(b.runId) ?? '') > (start.get(a.runId) ?? '') ? 1 : -1));
  });
}
/** BR-STATUS-01 / BR-SYNC-10: each test's latest result, by the newest run start (teammates' pulled runs included). */
function latestResultsOf(db: MockDb, projectId: ID): Record<ID, Result> {
  return latestResultsByStart(db.results, new Map(db.runs.filter((r) => r.projectId === projectId).map((r) => [r.id, r.startedAt])));
}
/**
 * Suggest test data rows (BR-DATA-06), simulated AI. Uses the linked FRS if the test has one in scope, else the hint.
 * Returns new rows (generated: true) for the caller's draft; nothing is saved. Shape to confirm.
 */
export async function suggestTestDataRows(testId: ID, techniques: Technique[], hint?: string): Promise<{ rows: Omit<TestData['rows'][number], 'index'>[]; basedOn: string | null }> {
  await delay();
  await delay(); // AI takes a moment
  const db = getDb();
  const test = find(db.tests, testId, 'Test');
  if (!test.testData) return { rows: [], basedOn: null };
  const frs = frsForTest(test, db.knowledge.filter((k) => k.projectId === test.projectId));
  return structuredClone({ rows: suggestRows(test.testData, techniques, () => newId('row')), basedOn: frs?.name ?? (hint?.trim() ? 'your hint' : null) });
}

// ---------- import (BR-IMPORT) ----------
async function readPlanInput(projectId: ID, file: File) {
  const { text, simulatedExcel } = await readImportFile(file);
  const parsed = readTemplateCsv(text);
  const db = getDb();
  return {
    parsed,
    simulatedExcel,
    tests: libraryOf(db, projectId), // duplicates are found among library tests
    suites: db.suites.filter((x) => x.projectId === projectId),
  };
}
/** Fields an Update clears: empty cells over existing values, and an empty category cell over a suite (D50). */
function clearedBy(plan: ImportPlan, tests: TestCase[]): number {
  let n = 0;
  for (const r of plan.rows) {
    if (r.action !== 'update') continue;
    const current = tests.find((t) => t.id === r.existingId);
    if (!current) continue;
    n += updateFromRow(current, r.row).cleared.length;
    if (r.categoryInFile && r.suite === null && current.suiteId !== null) n++;
  }
  return n;
}
function previewOf(plan: ImportPlan, suites: Suite[], tests: TestCase[] = []): ImportPreview {
  const lines = new Map<string, ImportPreview['suites'][number]>();
  const key = (name: string | null) => (name === null ? '' : name.toLowerCase());
  for (const r of plan.rows) {
    if (r.action === 'skip') continue;
    const k = key(r.suite);
    const existing = r.suite ? suites.find((x) => x.name.toLowerCase() === k) : undefined;
    const line = lines.get(k) ?? { name: existing?.name ?? r.suite, isNew: r.suite !== null && !existing, create: 0, update: 0 };
    if (r.action === 'create') line.create++;
    else line.update++;
    lines.set(k, line);
  }
  const sorted = [...lines.values()].sort((a, b) => (a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name, undefined, { numeric: true })));
  return { suites: sorted, skipped: plan.rows.filter((r) => r.action === 'skip').length, fieldsCleared: clearedBy(plan, tests) };
}
/** Step 2 file check: columns, rows, duplicates, and what each duplicate choice would do. Wrong type → UnsupportedImportFileError. */
export async function importCheck(projectId: ID, file: File): Promise<ImportCheck> {
  await delay();
  const { parsed, simulatedExcel, tests, suites } = await readPlanInput(projectId, file);
  const recognised = recognisedColumns(parsed.header);
  const missingRequired = !parsed.header.some((h) => normaliseHeader(h) === 'task_content');
  const plan = (choice: ImportDuplicateChoice) => planImport(parsed.rows, tests, suites, choice);
  const base = plan('update');
  return {
    fileName: file.name,
    simulatedExcel,
    rowsRead: parsed.rowsRead,
    recognised,
    ignored: parsed.ignoredColumns,
    missingRequired,
    duplicates: [...new Set(base.duplicates)],
    repeatedInFile: base.repeatedInFile,
    rowsWithoutSteps: base.rowsWithoutSteps,
    previews: {
      update: previewOf(base, suites, tests),
      skip: previewOf(plan('skip'), suites),
      import_as_new: previewOf(plan('import_as_new'), suites),
    },
  };
}
/** Step 3 Import: creates suites from categories, creates / updates / skips tests per the duplicate choice (BR-IMPORT-05/06). */
export async function importCommit(projectId: ID, file: File, duplicateChoice: ImportDuplicateChoice): Promise<ImportResult> {
  await delay();
  const { parsed } = await readPlanInput(projectId, file);
  if (!parsed.header.some((h) => normaliseHeader(h) === 'task_content')) throw new InvalidFileError('The file has no task_content column.');
  return mutate((db) => {
    assertCanChangeLibrary(db, projectId);
    const suites = db.suites.filter((x) => x.projectId === projectId);
    const plan = planImport(parsed.rows, libraryOf(db, projectId), suites, duplicateChoice);
    const suiteIdByName = new Map(suites.map((x) => [x.name.toLowerCase(), x.id]));
    for (const ns of plan.newSuites) {
      const suite: Suite = { id: newId('suite'), projectId, name: ns.name, idPrefix: ns.idPrefix };
      db.suites.push(suite);
      suiteIdByName.set(ns.name.toLowerCase(), suite.id);
    }
    const suiteIdOf = (name: string | null) => (name ? (suiteIdByName.get(name.toLowerCase()) ?? null) : null);
    const fields = (row: TemplateRow) => {
      const steps = contentToSteps(row.task_content ?? '');
      const browsers = parseBrowserList(row.browser_type);
      return {
        steps,
        ...(row.title ? { title: row.title } : {}),
        ...(row.description ? { description: row.description } : {}),
        ...(row.preconditions ? { preconditions: row.preconditions } : {}),
        ...(row.expected_result ? { expectedResult: row.expected_result } : {}),
        ...(row.expected_keywords ? { expectedKeywords: row.expected_keywords } : {}),
        ...(row.base_url ? { startPage: row.base_url } : {}),
        ...(browsers ? { browserPreference: browsers } : {}),
      };
    };
    let created = 0;
    let updated = 0;
    const now = new Date().toISOString();
    for (const r of plan.rows) {
      if (r.action === 'create') {
        const f = fields(r.row);
        db.tests.push({
          id: newId('t'),
          projectId,
          suiteId: suiteIdOf(r.suite),
          location: 'suites',
          testId: r.testId,
          title: f.title ?? defaultTitle(f.steps),
          ...f,
          linkedKnowledge: [],
          version: 1,
          source: 'import',
          isNew: false,
          script: { state: 'none' },
          visual: { excluded: false, ignoreAreas: [] },
          createdAt: now,
          updatedAt: now,
        });
        created++;
      } else if (r.action === 'update') {
        const current = find(db.tests, r.existingId, 'Test');
        // Update (D50): a missing column keeps the value, an empty cell clears it; same for the category (→ Not in a suite).
        const { next } = updateFromRow(current, r.row);
        const suiteId = r.suite ? suiteIdOf(r.suite) : r.categoryInFile ? null : current.suiteId;
        applySave(db, { ...next, steps: contentToSteps(r.row.task_content ?? ''), suiteId });
        updated++;
      }
    }
    return { created, updated, skipped: plan.rows.filter((r) => r.action === 'skip').length, suitesCreated: plan.newSuites.length };
  });
}
/** The import template as a CSV file (BR-IMPORT-01). */
export async function importTemplate(): Promise<Blob> {
  return new Blob([templateCsv()], { type: 'text/csv' });
}
/** Prototype only: the sample CSV, to try Import without a file of your own. */
export function sampleImportFileForPrototype(): File {
  return sampleImportFile();
}

// ---------- runs ----------
/** How each test will run (BR-RUN-02, D53). Shape to confirm. */
export async function planRun(testIds: ID[], options: { forceAi: boolean; browsers: Browser[] }): Promise<PlannedTest[]> {
  return respond(() => {
    const db = getDb();
    const number = (id: ID) => db.runs.find((r) => r.id === id)?.number;
    return testIds.map((id) => planTest(findLibraryTest(db, id), { forceAi: options.forceAi, browsers: options.browsers, runNumber: number }));
  });
}
/** Pre-flight check after Start run (BR-RUN-09) [DEV-CONFIRM]. Simulated; shape to confirm. */
export async function runPreflight(projectId: ID, environmentId: ID, model: string): Promise<PreflightCheck[]> {
  await delay();
  await delay();
  const db = getDb();
  const project = find(db.projects, projectId, 'Project');
  const providers = db.globalSettings.providers;
  const offered = providers.flatMap((p) => [p.defaultModel, ...MOCK_MODELS[p.kind]]);
  return structuredClone(preflight(project, environmentId, model, providers, offered, db.accounts.filter((a) => a.projectId === projectId)));
}
/** Starts a run: new run number, frozen test list, environment snapshot, versions (BR-RUN-01, BR-ENV-04, BR-RUN-16). */
export async function startRun(options: RunOptions): Promise<Run> {
  await delay();
  const run = mutate((db) => {
    const project = find(db.projects, options.projectId, 'Project');
    if (options.testIds.length === 0) throw new Error('Select at least one test.');
    if (options.browsers.length === 0) throw new Error('Select at least one browser.');
    // BR-SYNC-11 (D132): one above the highest of this person's runs this computer knows.
    const number = nextRunNumber(db.runs.filter((r) => r.projectId === options.projectId), project.cloud ? currentUserRunCode() : undefined);
    const tests = libraryOf(db, options.projectId);
    // BR-EXPLORE-07: only library tests can run (an AI case must be moved to Suites first).
    for (const id of options.testIds) if (!tests.some((t) => t.id === id)) throw new NotFoundError('Test', id);
    const suites = db.suites.filter((x) => x.projectId === options.projectId);
    const r: Run = {
      id: newId('run'),
      projectId: options.projectId,
      number,
      environmentId: options.environmentId,
      browsers: [...options.browsers],
      viewport: { width: 1920, height: 1080 }, // D27
      environment: snapshotEnvironment(project, options.environmentId),
      model: options.model,
      forceAi: options.forceAi,
      state: 'running',
      scopeLabel: scopeLabel(options.testIds, tests, suites),
      testIds: [...options.testIds],
      progress: { done: 0, total: options.testIds.length },
      advanced: { ...options.advanced },
      // D135 (BR-RUN-16): what it runs on, written now and never changed (a resumed run keeps it). Real: this computer's
      // QAI version and operating system, and each browser's version as the engine reports it (10 #36).
      versions: mockRunVersions(options.browsers, appOf(db).version),
      startedAt: new Date().toISOString(),
      durationMs: 0,
      cost: 0,
      ranBy: currentUserName(),
      ...(project.cloud ? { runCode: currentUserRunCode() } : {}), // D105: "Run ST-12" in a connected project
    };
    db.runs.push(r);
    return r;
  });
  engine.ensureEngine();
  return structuredClone(run);
}
/**
 * D113 (BR-MANUAL-01/02): starts a manual run: a new run number, frozen test list and environment snapshot like any run,
 * no model or browsers; "Tested on" is what the tester uses. In progress ('running') until finishManualRun; the engine never
 * drives it, and closing QAI never interrupts it.
 */
/** D101: send a manual run's progress to QAI Cloud (a project that is not connected does nothing). */
function uploadManual(runId: ID): void {
  mutateWorld((w) => uploadRun(w, w.currentUserId, runId, new Date().toISOString()));
}
export async function startManualRun(options: { projectId: ID; testIds: ID[]; environmentId: ID; testedOn: string }): Promise<Run> {
  await delay();
  const started = structuredClone(
    mutate((db) => {
      const project = find(db.projects, options.projectId, 'Project');
      if (options.testIds.length === 0) throw new Error('Select at least one test.');
      const testedOnError = validateTestedOn(options.testedOn);
      if (testedOnError) throw new Error(testedOnError);
      const tests = libraryOf(db, options.projectId);
      for (const id of options.testIds) if (!tests.some((t) => t.id === id)) throw new NotFoundError('Test', id);
      const suites = db.suites.filter((x) => x.projectId === options.projectId);
      const r: Run = {
        id: newId('run'),
        projectId: options.projectId,
        number: nextRunNumber(db.runs.filter((x) => x.projectId === options.projectId), project.cloud ? currentUserRunCode() : undefined), // BR-SYNC-11, D132
        environmentId: options.environmentId,
        browsers: [],
        viewport: { width: 1920, height: 1080 },
        environment: snapshotEnvironment(project, options.environmentId),
        model: '',
        forceAi: false,
        state: 'running',
        scopeLabel: scopeLabel(options.testIds, tests, suites),
        testIds: [...options.testIds],
        progress: { done: 0, total: options.testIds.length, currentTestId: options.testIds[0]! },
        manual: { testedOn: options.testedOn.trim() },
        ranBy: currentUserName(),
        ...(project.cloud ? { runCode: currentUserRunCode() } : {}), // D105
        startedAt: new Date().toISOString(),
        durationMs: 0,
        cost: 0,
      };
      db.runs.push(r);
      return r;
    }),
  );
  uploadManual(started.id); // D101: a manual run uploads as it goes, like any run
  return started;
}
/**
 * D113 (BR-MANUAL-03..05): records the tester's result for one test of a manual run that is in progress. Saving again
 * before Finish replaces it (the tester is still testing); after Finish results are frozen and change only by override.
 */
export async function saveManualResult(runId: ID, testId: ID, input: ManualResultInput): Promise<Result> {
  await delay();
  const saved = structuredClone(
    mutate((db) => {
      const run = find(db.runs, runId, 'Run');
      if (!run.manual) throw new Error('This run is not a manual run.');
      if (run.pulledAt) throw new Error("This is a teammate's run. Only the person who started it can change it.");
      if (run.state !== 'running') throw new Error('This run is finished. Results can only be overridden now.');
      if (!run.testIds.includes(testId)) throw new NotFoundError('Test', testId);
      const errors = validateManualResult(input);
      if (errors.found || errors.reason) throw new Error(errors.found ?? errors.reason);
      const test = findLibraryTest(db, testId);
      const existing = db.results.find((r) => r.runId === runId && r.testId === testId);
      const previous = latestResultBefore(db.results, db.runs, testId, run); // D116: its Known issue carries
      const result = buildManualResult(run, test, input, me().name, new Date().toISOString(), existing?.id, previous, me().id);
      db.results = existing ? db.results.map((r) => (r === existing ? result : r)) : [...db.results, result];
      const tested = new Set(db.results.filter((r) => r.runId === runId).map((r) => r.testId));
      run.progress.done = tested.size;
      const next = nextUntested(run.testIds, tested, testId);
      if (next) run.progress.currentTestId = next;
      else delete run.progress.currentTestId;
      run.durationMs = db.results.filter((r) => r.runId === runId).reduce((n, r) => n + r.durationMs, 0);
      return result;
    }),
  );
  uploadManual(saved.runId); // D101: a manual run uploads as it goes, like any run
  return saved;
}
/** D113 (BR-MANUAL-06): Finish: the run is Completed; tests without a result are Not run ("Not tested"). */
export async function finishManualRun(runId: ID): Promise<Run> {
  await delay();
  const finished = structuredClone(
    mutate((db) => {
      const run = find(db.runs, runId, 'Run');
      if (!run.manual) throw new Error('This run is not a manual run.');
      if (run.pulledAt) throw new Error("This is a teammate's run. Only the person who started it can change it.");
      if (run.state === 'running') {
        run.state = 'completed';
        run.finishedAt = new Date().toISOString();
        delete run.progress.currentTestId;
      }
      return run;
    }),
  );
  uploadManual(finished.id); // D101: a manual run uploads as it goes, like any run
  return finished;
}
/** BR-SYNC-11 (D98): a teammate's run is read-only here: it can't be paused, resumed, stopped, skipped or tested on. */
function assertOwnRun(runId: ID): void {
  if (find(getDb().runs, runId, 'Run').pulledAt) throw new Error("This is a teammate's run. Only the person who started it can change it.");
}
export async function pauseRun(runId: ID): Promise<Run> {
  await delay();
  assertOwnRun(runId);
  engine.pause(runId);
  return structuredClone(find(getDb().runs, runId, 'Run'));
}
/** Resume a paused or interrupted run from the next test (BR-RUN-10). A stopped run cannot be resumed (D55). */
export async function resumeRun(runId: ID): Promise<Run> {
  await delay();
  assertOwnRun(runId);
  engine.resume(runId);
  return structuredClone(find(getDb().runs, runId, 'Run'));
}
/** Stop: Completed with stoppedAt; remaining tests Not run (D55). */
export async function stopRun(runId: ID): Promise<Run> {
  await delay();
  assertOwnRun(runId);
  engine.stop(runId);
  return structuredClone(find(getDb().runs, runId, 'Run'));
}
/** Skip the running test: Not run, "Skipped by user"; the run continues (D54). */
export async function skipTest(runId: ID, testId: ID): Promise<Run> {
  await delay();
  assertOwnRun(runId);
  engine.skip(runId, testId);
  return structuredClone(find(getDb().runs, runId, 'Run'));
}
/** Live progress + narration + result events. Returns an unsubscribe function. */
export function subscribeRun(runId: ID, cb: (event: RunEvent) => void): () => void {
  return engine.subscribe(runId, cb);
}
/** Tests only: speed of the simulated run. */
export function setRunSpeedForTests(ms: number): void {
  engine.setMockRunSpeed(ms);
}
/**
 * This machine's runs, newest first by start time. BR-SYNC-11 (D98): `includeTeammates` adds teammates' runs that came
 * with a sync (Runs, Run results, Suites: History, latest result, Visual check); the Projects list and Environments
 * count only this machine's.
 */
export async function listRuns(projectId: ID, opts: { includeTeammates?: boolean } = {}): Promise<Run[]> {
  engine.ensureEngine(); // a run that was running keeps going after a reload
  return respond(() =>
    getDb()
      .runs.filter((r) => r.projectId === projectId && (opts.includeTeammates || !r.pulledAt))
      .sort((a, b) => (b.startedAt < a.startedAt ? -1 : b.startedAt > a.startedAt ? 1 : b.number - a.number)),
  );
}
/** A run on this machine: one of its own, or a teammate's that came with a sync (D98: whole, read-only, BR-SYNC-11). */
export async function getRun(runId: ID): Promise<Run> {
  engine.ensureEngine();
  return respond(() => find(getDb().runs, runId, 'Run'));
}
/**
 * Results of a run (one per test that ended). Tests of the run without a result are Not run (BR-STATUS-01, D55);
 * the screen adds them. Filters follow BR-LIST-03 (status, reason, mode, search by ID/title, Worth a look).
 */
export async function listResults(runId: ID, filters: ResultFilters = {}): Promise<Result[]> {
  return respond(() => {
    const db = getDb();
    const f: ResultFilterState = { ...NO_RESULT_FILTERS, ...filters };
    return db.results
      .filter((r) => r.runId === runId)
      .filter((r) => {
        const t = db.tests.find((x) => x.id === r.testId);
        const name = t ? { displayId: t.testId, title: t.title } : { displayId: r.testSnapshot.testId, title: r.testSnapshot.title };
        return matchesResultFilters({ status: r.status, reason: r.reason, mode: r.mode, worthALook: r.flags.worthALook, ...name }, f);
      });
  });
}
export async function getResult(resultId: ID): Promise<Result> {
  return respond(() => find(getDb().results, resultId, 'Result'));
}

// ---------- result actions ----------
/**
 * BR-ACTION-01 / BR-STATUS-05: new status with reason + proof (a file, a link, or both, D99); the AI verdict is kept; who
 * and when are stored. Only the runner overrides (D117: a teammate's result is changed by re-running); it goes to the team at
 * once (D101, BR-SYNC-19).
 */
export async function overrideResult(resultId: ID, input: OverrideInput): Promise<Result> {
  await delay();
  const errors = validateOverride(input);
  const error = errors.reason ?? errors.proof ?? errors.link;
  if (error) throw new Error(error);
  const saved = structuredClone(
    mutate((db) => {
      const r = find(db.results, resultId, 'Result');
      if (!canOverride(r)) throw new Error('A Not run result has no verdict to override.');
      // D117: a result is its runner's record; to change a teammate's result, re-run the test.
      // D132: the person, not the computer: their own result from another of their computers can be overridden here.
      const run = db.runs.find((x) => x.id === r.runId);
      if (run && !isOwnRun(run, currentUserRunCode())) throw new Error("Only the person who ran this test can override it. Re-run the test to record a new result.");
      const next = applyOverride(r, input, me().name, new Date().toISOString(), me().id);
      db.results = db.results.map((x) => (x.id === resultId ? next : x));
      return next;
    }),
  );
  shareDecision(resultId); // D101: a result already in the cloud gets the decision at once
  return saved;
}
/** D101 (BR-SYNC-19): a decision on a result that is already in the cloud goes up at once (offline: with the next upload). */
function shareDecision(resultId: ID): void {
  const db = getDb();
  const r = db.results.find((x) => x.id === resultId);
  const run = r && db.runs.find((x) => x.id === r.runId);
  if (run) mutateWorld((w) => pushDecisions(w, w.currentUserId, run.projectId));
}
/**
 * BR-ACTION-02 / BR-STATUS-06 (D116): mark or update the Known issue on results (Run results, single or bulk), with an optional
 * note and ticket reference, stored with who and when. Only failed and couldn't-complete results take it; others are left as
 * they are. Later failures of the test carry the mark until a run passes.
 */
export async function markKnownIssue(resultIds: ID[], input: KnownIssueInput): Promise<Result[]> {
  await delay();
  const at = new Date().toISOString();
  const out = structuredClone(
    mutate((db) => {
      // screens/07: results of deleted tests are left out.
      const picked = new Set(resultIds.filter((id) => db.tests.some((t) => t.id === db.results.find((r) => r.id === id)?.testId)));
      db.results = db.results.map((r) => (picked.has(r.id) ? markResult(r, input, me().name, at, me().id) : r));
      return db.results.filter((r) => picked.has(r.id));
    }),
  );
  if (resultIds[0]) shareDecision(resultIds[0]); // D101: a mark on a result already in the cloud goes up at once
  return out;
}
/** BR-ACTION-02 (D116): remove the Known issue from results; each keeps the change in its history. */
export async function removeKnownIssue(resultIds: ID[]): Promise<Result[]> {
  await delay();
  const at = new Date().toISOString();
  const out = structuredClone(
    mutate((db) => {
      const picked = new Set(resultIds);
      db.results = db.results.map((r) => (picked.has(r.id) ? unmarkResult(r, me().name, at, me().id) : r));
      return db.results.filter((r) => picked.has(r.id));
    }),
  );
  if (resultIds[0]) shareDecision(resultIds[0]); // D101
  return out;
}
/**
 * BR-ACTION-03: the bug report of a result, as editable fields (the dialog formats them for Copy with formatBugReport).
 * `visualStepIndex`: a report of the visual change at that step (6.2 Mark as bug). `browser`: whose evidence (D86; default
 * the lead browser). Shape to confirm (D60).
 */
export async function buildBugReport(resultId: ID, opts: { visualStepIndex?: number; browser?: Browser } = {}): Promise<BugReport> {
  return respond(() => {
    const db = getDb();
    const result = find(db.results, resultId, 'Result');
    const run = find(db.runs, result.runId, 'Run');
    const test = db.tests.find((t) => t.id === result.testId);
    const project = db.projects.find((p) => p.id === run.projectId);
    const platform = platformForStartPage(test?.startPage, project?.platforms ?? []);
    const steps = browserEvidence(result, opts.browser).steps ?? result.steps;
    const step = opts.visualStepIndex !== undefined ? steps.find((s) => s.index === opts.visualStepIndex) : undefined;
    const previous = step?.visual?.previousScreenshotId ? db.results.find((r) => allBrowserSteps(r).some((s) => s.screenshotId === step.visual!.previousScreenshotId)) : undefined;
    return buildBugReportFor({
      result,
      test: test ? { testId: test.testId, title: test.title, ...(test.expectedResult ? { expectedResult: test.expectedResult } : {}) } : result.testSnapshot,
      ...(platform ? { platformName: platform.name } : {}),
      run,
      ...(opts.browser ? { browser: opts.browser } : {}),
      ...(opts.visualStepIndex !== undefined
        ? { visualStep: { index: opts.visualStepIndex, ...(previous ? { previousRunName: (() => { const pr = db.runs.find((x) => x.id === previous.runId); return pr ? runName(pr) : undefined; })() } : {}) } }
        : {}),
    });
  });
}
/**
 * 6.2 Looks fine (dismissed = true) or its Undo (false). The flag stays on the step with who and when; flag counts
 * leave it out (D59). `browser`: whose step (D86; default the lead browser). Shape to confirm.
 */
export async function dismissVisualFlag(resultId: ID, stepIndex: number, dismissed: boolean, browser?: Browser): Promise<Result> {
  await delay();
  const saved = structuredClone(
    mutate((db) => {
      const r = find(db.results, resultId, 'Result');
      const next = setVisualDismissed(r, stepIndex, dismissed, { by: me().name, byId: me().id, at: new Date().toISOString() }, browser);
      db.results = db.results.map((x) => (x.id === resultId ? next : x));
      return next;
    }),
  );
  shareDecision(resultId); // D101
  return saved;
}

// ---------- AI explore ----------
/** This project's chats, newest first (BR-EXPLORE-01). */
export async function listChats(projectId: ID): Promise<Chat[]> {
  settleSimulatedTurns();
  return respond(() => getDb().chats.filter((c) => c.projectId === projectId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
}
export async function getChat(chatId: ID): Promise<Chat> {
  settleSimulatedTurns();
  return respond(() => find(getDb().chats, chatId, 'Chat'));
}
export class AiTurnRunningError extends Error {
  constructor() {
    super('The AI is still working on this chat. Wait for its reply before sending another message.');
    this.name = 'AiTurnRunningError';
  }
}
/** New chat with its first message; the AI turn starts at once (prototype: simulated, D66). Shape to confirm. */
/** BR-MANUAL-08 (D113): AI explore needs an AI provider (QAI itself works without one, for manual testing). */
function assertAiProvider(): void {
  if (getDb().globalSettings.providers.length === 0) throw new Error('Add an AI provider in Global settings to use AI explore.');
}
export async function createChat(projectId: ID, text: string): Promise<Chat> {
  assertAiProvider();
  await delay();
  const chat = mutate((db) => {
    find(db.projects, projectId, 'Project');
    const words = text.trim().replace(/\s+/g, ' ');
    const c: Chat = { id: newId('chat'), projectId, title: words.length > 48 ? `${words.slice(0, 48)}…` : words, updatedAt: new Date().toISOString(), running: false, messages: [] };
    db.chats.push(c);
    return c;
  });
  return sendChatMessage(chat.id, text);
}
/**
 * Sends a message; the AI turn runs on (leaving the chat does not stop it, BR-EXPLORE-02). One turn at a time per chat.
 * Prototype (D66): the turn is simulated and labelled as such: "Exploring…", then a reply and a cases card with 3 AI cases
 * in Ready for Suites (Not checked with steps · Needs fixing without steps · a possible duplicate of a library test).
 */
export async function sendChatMessage(chatId: ID, text: string): Promise<Chat> {
  assertAiProvider();
  await delay();
  if (!text.trim()) throw new Error('Write a message first.');
  const chat = mutate((db) => {
    const c = find(db.chats, chatId, 'Chat');
    if (c.running) throw new AiTurnRunningError();
    c.messages.push({ kind: 'user', text: text.trim() });
    c.running = true;
    c.updatedAt = new Date().toISOString();
    db.simulatedTurns[c.id] = new Date(Date.now() + aiTurnMs).toISOString();
    return c;
  });
  if (typeof setTimeout !== 'undefined') setTimeout(settleSimulatedTurns, aiTurnMs + 20);
  return structuredClone(chat);
}
let aiTurnMs = 4000;
/** Tests only: how long a simulated AI turn takes. */
export function setAiTurnDelayForTests(ms: number): void {
  aiTurnMs = ms;
}
/** Finish simulated turns that are due (also after a reload: the turn kept running, BR-EXPLORE-02). */
function settleSimulatedTurns(): void {
  const now = Date.now();
  const due = Object.entries(getDb().simulatedTurns).filter(([, at]) => Date.parse(at) <= now);
  if (due.length === 0) return;
  mutate((db) => {
    for (const [chatId] of due) {
      delete db.simulatedTurns[chatId];
      const chat = db.chats.find((c) => c.id === chatId);
      if (!chat) continue;
      chat.messages.push({ kind: 'ai', simulated: true, text: 'Simulated reply (prototype, no AI connected): I explored the pages and wrote 3 test cases. They are waiting in Ready for Suites.' });
      const messageIndex = chat.messages.length;
      const cases = simulatedCases(db, chat.projectId, { chatId, messageIndex });
      db.tests.push(...cases);
      chat.messages.push({ kind: 'cases', simulated: true, testIds: cases.map((c) => c.id) });
      chat.running = false;
      chat.updatedAt = new Date().toISOString();
    }
  });
}
/** D66: three canned cases that show the tray rules. */
function simulatedCases(db: MockDb, projectId: ID, aiOrigin: NonNullable<TestCase['aiOrigin']>): TestCase[] {
  const now = new Date().toISOString();
  const base = (title: string, extra: Partial<TestCase>): TestCase => ({
    id: newId('t'),
    projectId,
    suiteId: null,
    location: 'tray',
    testId: '',
    title,
    steps: [],
    linkedKnowledge: [],
    version: 1,
    source: 'ai_explore',
    isNew: false,
    aiOrigin,
    script: { state: 'none' },
    visual: { excluded: false, ignoreAreas: [] },
    createdAt: now,
    updatedAt: now,
    ...extra,
  });
  const library = libraryOf(db, projectId).sort((a, b) => compareTestIds(a.testId, b.testId));
  const similar = library[0];
  return [
    base('Search returns matching results', {
      steps: ['Open the homepage.', "Type 'design' into the search box and press Enter.", 'Report the results shown.'],
      expectedResult: 'Results that match the search term are listed.',
      aiValidationStatus: 'not_checked',
    }),
    // No steps yet → "Missing: steps", cannot be moved (BR-EXPLORE-05).
    base('Newsletter sign-up confirms the email', { expectedResult: 'A confirmation message is shown after signing up.', aiValidationStatus: 'needs_fixing' }),
    ...(similar
      ? [
          base(similar.title, {
            steps: [...similar.steps],
            ...(similar.expectedResult ? { expectedResult: similar.expectedResult } : {}),
            ...(similar.startPage ? { startPage: similar.startPage } : {}),
            aiValidationStatus: 'checked' as const,
            script: { state: 'recorded' as const }, // BR-EXPLORE-06
            duplicateOf: similar.id, // BR-EXPLORE-04
          }),
        ]
      : []),
  ];
}

// ---------- Ready for Suites (D65, BR-EXPLORE-03…09) ----------
function findCase(db: MockDb, id: ID, location: TestCase['location']): TestCase {
  const t = db.tests.find((x) => x.id === id && x.source === 'ai_explore' && x.location === location);
  if (!t) throw new NotFoundError(location === 'tray' ? 'Case in Ready for Suites' : 'Discarded case', id);
  return t;
}
/** Ready for Suites: AI cases in the tray, from all chats of the project. */
export async function listTrayCases(projectId: ID): Promise<TestCase[]> {
  settleSimulatedTurns();
  return respond(() => getDb().tests.filter((t) => t.projectId === projectId && t.location === 'tray'));
}
/** Tray › Show discarded (BR-EXPLORE-09). Cases that replaced a library test are not listed (their Undo is the move's Undo). */
export async function listDiscardedCases(projectId: ID): Promise<TestCase[]> {
  return respond(() => getDb().tests.filter((t) => t.projectId === projectId && t.location === 'discarded' && !t.locationChange?.replacedTestId));
}
/** BR-EXPLORE-08: inline edit of the small fields; no version while in the tray. Shape to confirm. */
export async function updateTrayCase(input: TestCase): Promise<TestCase> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const c = findCase(db, input.id, 'tray');
      for (const f of TRAY_INLINE_FIELDS) {
        const v = input[f];
        if (v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0)) delete c[f];
        else (c as unknown as Record<string, unknown>)[f] = typeof v === 'string' ? v.trim() : structuredClone(v);
      }
      if (!c.title) c.title = defaultTitle(c.steps.length ? c.steps : [input.title || 'Untitled case']);
      c.updatedAt = new Date().toISOString();
      return c;
    }),
  );
}
/** BR-EXPLORE-04: Keep both · Replace existing · Discard (Discard applies at once, BR-EXPLORE-09). */
export async function resolveDuplicate(testId: ID, choice: NonNullable<TestCase['duplicateChoice']>): Promise<TestCase> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const c = findCase(db, testId, 'tray');
      if (!c.duplicateOf) throw new Error('This case has no possible duplicate.');
      c.duplicateChoice = choice;
      if (choice === 'discard') discardIn(db, [c]);
      return c;
    }),
  );
}
function discardIn(db: MockDb, cases: TestCase[]): void {
  const at = new Date().toISOString();
  for (const c of cases) {
    c.location = 'discarded';
    c.locationChange = { by: me().name, byId: me().id, at };
  }
  void db;
}
/** BR-EXPLORE-09: Discard any AI case, single or bulk; the record is kept with who and when. */
export async function discardCases(testIds: ID[]): Promise<TestCase[]> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const cases = testIds.map((id) => findCase(db, id, 'tray'));
      discardIn(db, cases);
      return cases;
    }),
  );
}
/**
 * Restore to tray (Show discarded) and the Undo of Discard / Move to Suites: the cases go back to Ready for Suites with
 * their validation status; a replaced library test gets its previous version back. Shape to confirm.
 */
export async function restoreToTray(testIds: ID[]): Promise<TestCase[]> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const at = new Date().toISOString();
      return testIds.map((id) => {
        const c = db.tests.find((x) => x.id === id && x.source === 'ai_explore' && x.location !== 'tray');
        if (!c) throw new NotFoundError('Case', id);
        const replaced = c.locationChange?.replacedTestId;
        if (replaced) {
          const before = db.replacedTests[c.id];
          if (before) db.tests = db.tests.map((t) => (t.id === replaced ? before : t));
          delete db.replacedTests[c.id];
        } else if (c.location === 'suites') {
          if (db.results.some((r) => r.testId === c.id)) throw new Error(`${c.testId} has run since it was moved, so it stays in Suites.`);
          c.testId = '';
          c.suiteId = null;
          c.isNew = false;
        }
        if (c.duplicateChoice === 'discard') delete c.duplicateChoice; // a duplicate needs a choice again
        c.location = 'tray';
        c.locationChange = { by: me().name, byId: me().id, at };
        return c;
      });
    }),
  );
}
export interface MoveToSuitesResult {
  /** Cases now in Suites › Not in a suite, with a T- ID and the New badge. */
  moved: TestCase[];
  /** Library tests updated by a case resolved with Replace existing. */
  replaced: TestCase[];
  /** Cases that could not move, with the reasons (missing steps, unresolved duplicate). */
  blocked: { testId: ID; title: string; reasons: string[] }[];
}
/**
 * BR-EXPLORE-05: Move to Suites (bulk). Any validation status; steps required; duplicates resolved first. Moved cases go
 * to Not in a suite with a T- ID (BR-TEST-01) and New (BR-TEST-04). Replace existing updates that library test like an
 * import Update (new version; script reset per BR-SCRIPT-02). Who and when are stored. Shape to confirm.
 */
export async function moveToSuites(testIds: ID[]): Promise<MoveToSuitesResult> {
  await delay();
  return structuredClone(
    mutate((db) => {
      const out: MoveToSuitesResult = { moved: [], replaced: [], blocked: [] };
      const at = new Date().toISOString();
      for (const id of testIds) {
        const c = findCase(db, id, 'tray');
        assertCanChangeLibrary(db, c.projectId);
        const reasons = moveBlockers(c);
        if (reasons.length) {
          out.blocked.push({ testId: c.id, title: c.title, reasons: reasons.map((r) => moveBlockerLabels[r]) });
          continue;
        }
        const existing = c.duplicateChoice === 'replace' && c.duplicateOf ? db.tests.find((t) => t.id === c.duplicateOf && isLibraryTest(t)) : undefined;
        if (existing) {
          db.replacedTests[c.id] = structuredClone(existing);
          const fields = Object.fromEntries(AI_CASE_FIELDS.map((f) => [f, c[f]])) as Partial<TestCase>;
          const updated = applySave(db, { ...existing, ...fields, title: c.title });
          out.replaced.push(updated);
          c.location = 'discarded';
          c.locationChange = { by: me().name, byId: me().id, at, replacedTestId: existing.id };
          continue;
        }
        c.location = 'suites';
        c.suiteId = null;
        c.testId = nextTestId(NOT_IN_A_SUITE_PREFIX, libraryOf(db, c.projectId).map((t) => t.testId));
        c.isNew = true;
        c.locationChange = { by: me().name, byId: me().id, at };
        out.moved.push(c);
      }
      return out;
    }),
  );
}
