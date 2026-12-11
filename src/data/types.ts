/**
 * Domain types. Implemented exactly as docs/07-data-model.md § Entities.
 * Engine developers map their output into these types. Do not change without updating 07 and the decision log.
 * IDs are strings. Dates are ISO strings. Money is a number in USD.
 */

export type ID = string;

export interface AiProvider { id: ID; kind: 'openai'|'anthropic'|'gemini'|'deepseek'|'kimi'|'siraya'|'openai_compatible'|'aws_bedrock';
  label: string; defaultModel: string; baseUrl?: string; region?: string; hasSecret: boolean } // secrets never exposed to UI
export interface CostSaving { enabled: boolean; typeSafeModel: string; reasoning: 'none'|'low'|'medium'|'high'; hasKey: boolean } // Browser Use + Jev
/** D118: the person using QAI on this computer. Records store `byId` next to the name; screens show the person's current name. */
export interface Profile { id: ID; name: string }
export interface GlobalSettings { providers: AiProvider[]; costSaving: CostSaving; theme: 'system'|'light'|'dark'; developerMode: boolean;
  profile: Profile;          // D118: created at first launch from the computer's user name; editable in Global settings › Account
  setupSkipped?: boolean }   // D113: Welcome › "Skip for now": QAI opens without an AI provider (manual testing only until one is added)

export interface Project { id: ID; name: string; createdAt: string; defaultModel: string;
  environments: Environment[];            // ordered, user-named
  platforms: Platform[];
  settings: ProjectSettings;
  cloud?: { cloudProjectId: ID; name: string; connectedAt: string;   // D91: connected to this cloud project (BR-SYNC-01, BR-SYNC-17)
    role?: ProjectRole } }              // D106: your role in it, as of the last check of the cloud
export interface Environment { id: ID; name: string }                 // "Dev", "UAT", "SIT"...
export interface Platform { id: ID; name: string; urls: Record<ID /*environmentId*/, string | null> }
export interface ProjectSettings { visualComparison: boolean; browserExtensionPath?: string;
  runDefaults: { headless: boolean; parallel: boolean; workers: number; maxAiSteps: number; maxActionsPerStep: number } }

export interface Account { id: ID; projectId: ID; role: string; platformId: ID; environmentId: ID; username: string; hasPassword: boolean }
export type Scope = { kind: 'project' } | { kind: 'suite'; suiteId: ID } | { kind: 'test'; testId: ID };
export interface KnowledgeItem { id: ID; projectId: ID; kind: 'document'|'skill';
  docType?: 'frs'|'user_stories'|'other'; skillKind?: 'instructions'|'codebase'|'reference';
  name: string; scope: Scope; usedBy?: ('runs'|'ai_explore')[]; uploadedAt: string }

export interface Suite { id: ID; projectId: ID; name: string; idPrefix: string }        // "09 Contact Us", "CNT"
export interface TestCase { id: ID; projectId: ID; suiteId: ID | null;                   // null = Not in a suite
  location: 'tray'|'suites'|'discarded';   // D65: 'suites' = the library; AI cases start in 'tray' (Ready for Suites); 'discarded' via Discard (BR-EXPLORE-09)
  locationChange?: { by: string; byId?: ID; at: string; replacedTestId?: ID };   // last move / discard / replace / restore: who and when (rule 10)
  testId: string;                // display ID, e.g. "CNT-04"; AI cases get a T- ID when moved (empty while in the tray or discarded)
  title: string; description?: string; preconditions?: string;
  steps: string[]; expectedResult?: string; expectedKeywords?: string; startPage?: string; browserPreference?: Browser[];
  linkedKnowledge: ID[];
  testData?: TestData;
  version: number; source: 'import'|'written'|'ai_explore'|'clone';
  clonedFromId?: ID;             // source 'clone': the original (internal id), shown as "Clone of <ID>"; not used for ordering (D41)
  isNew: boolean;                // BR-TEST-04
  aiValidationStatus?: 'not_checked'|'checked'|'needs_fixing';   // AI cases only (BR-EXPLORE-03); 'needs_fixing' → badge in Suites until the first run
  aiOrigin?: { chatId: ID; messageIndex: number };                // AI cases: the chat and its cases card (Open in chat / View in AI explore)
  duplicateOf?: ID; duplicateChoice?: 'keep_both'|'replace'|'discard';   // tray: possible duplicate of a library test (BR-EXPLORE-04)
  script: { state: 'none'|'recorded'|'reset'|'failed_ai'; fromRunId?: ID;
    version?: number; at?: string; by?: string };   // D98: the test version it was recorded on, when and by whom (written when recorded; absent on older scripts)
  visual: { excluded: boolean; ignoreAreas: { id: ID; stepIndex: number; label: string;
    rect?: { x: number; y: number; width: number; height: number } }[] };   // rect: share of the screenshot (0–1); absent = "Not drawn yet" (D45)
  createdAt: string; updatedAt: string }
export interface TestData { fields: { name: string; type: 'text'|'select'|'checkbox'|'date'; options?: string[] }[];
  rows: { id: ID; index: number; values: Record<string, string>; expected: 'accepted'|'rejected'; pageShows?: string; note?: string;
          use: boolean; generated: boolean; variedField?: string }[] }   // index 1 = recorded row

export type Browser = 'chrome'|'firefox'|'webkit';
export type RunState = 'running'|'paused'|'interrupted'|'completed';
export type Status = 'passed'|'failed'|'couldnt_complete'|'not_run';
export type FailReason = 'product_bug'|'needs_confirmation'|'test_data_problem'|'test_case_unclear'|'blocked';
export type CcReason = 'environment_down'|'service_problem'|'ai_couldnt_finish';
/** BR-VISUAL-01/02 (D88): why a step's screenshot was not compared with an earlier replay. */
export type NotComparedReason = 'ai_run'|'no_previous'|'test_excluded'|'comparison_off';
export type Mode = 'ai'|'script'|'data_rows'|'manual';   // 'manual': a person tested it in a manual run (D113)

export interface Viewport { width: number; height: number }
/**
 * D135 (BR-RUN-16): what a run ran on, written when it starts and never changed (a resumed run keeps it). `os`: the
 * operating system with its version ("Windows 11"); `browsers`: each of the run's browsers with the version it reported.
 */
export interface RunVersions { qai: string; os: string; browsers: Partial<Record<Browser, string>> }
/** What the run's environment was when the run started (BR-ENV-04). */
export interface EnvironmentSnapshot { name: string; platforms: { platformId: ID; name: string; url: string | null }[] }
export interface Run { id: ID; projectId: ID; number: number; environmentId: ID; browsers: Browser[];
  viewport: Viewport;                   // default 1920×1080; target = browser + viewport (BR-VISUAL-02)
  environment: EnvironmentSnapshot;     // name + platform URLs as used by this run; history shows it even after a rename/delete (BR-ENV-04, D36)
  model: string; forceAi: boolean;
  state: RunState; scopeLabel: string; testIds: ID[];
  progress: { done: number; total: number; currentTestId?: ID };
  pauseReason?: 'app_closed'|'provider_unavailable'|'environment_unresponsive'|'preflight_blocked';
  advanced?: { headless: boolean; parallel: boolean; workers: number; maxAiSteps: number; maxActionsPerStep: number }; // run dialog › Advanced
  stoppedAt?: { done: number; total: number; at: string };   // Stop: state Completed, shown "Stopped at done/total"; cannot resume (D55)
  manual?: { testedOn: string };        // D113: a manual run (a person tests and records each result); absent = a run with AI.
                                        // A manual run has model '' and browsers []; it is 'running' ("In progress") until Finish, never paused or interrupted
  versions?: RunVersions;               // D135 (BR-RUN-16): QAI version, operating system and browser versions when the run started;
                                        // absent on older runs ("Not recorded") and on manual runs ("Tested on" covers them)
  startedAt: string; finishedAt?: string; durationMs?: number; cost: number;   // durationMs: active time (pauses excluded)
  ranBy?: string;                       // D91: who ran it (written when the run starts; absent on older runs = this machine)
  runCode?: string;                     // D105: the run code of who ran it, in a connected project ("Run ST-12"); written when the run
                                        // starts, or when its project connects; absent = not connected ("Run #12")
  numberSuffix?: string;                // D132: a letter QAI Cloud adds on upload when this person's other computer already uploaded a run
                                        // with the same number ("b" → "Run ST-12b"); written once; absent = the number was free
  pulledAt?: string;                    // D91, D98: a teammate's run that came with a sync (when it arrived); read-only here (BR-SYNC-11)
  screenshotsAt?: string;               // D108 (this computer): a teammate's run whose screenshots are here, last opened when; D123: the 2 GB cache drops the oldest first
  lastSeenAt?: string }                 // D101 (QAI Cloud copy): when the computer running it last reported; a running run that stops
                                        // reporting reads "Interrupted · last seen <time>"
export interface Result { id: ID; runId: ID; testId: ID; testVersion: number; mode: Mode;
  testSnapshot: { testId: string; title: string };   // display ID + title when it ran; shown if the test is deleted (D46)
  status: Status;                       // effective status (after the latest override)
  reason?: FailReason | CcReason;
  aiVerdict: { status: Status; reason?: FailReason | CcReason; confidence: 'high'|'medium'|'low' };
  perBrowser: { browser: Browser; status: Status;
    // D86: on a multi-browser result, each browser that ran keeps its own evidence (written when the result is created).
    // The result-level steps / failure / reason are the lead browser's: the one the status comes from (BR-STATUS-03).
    reason?: FailReason|CcReason; failure?: { stepIndex: number; expected: string; found: string };
    steps?: ResultStep[]; durationMs?: number }[];
  dataRows?: { rowId: ID; status: Status }[];
  failure?: { stepIndex: number; expected: string; found: string };
  steps: ResultStep[]; cost: number; durationMs: number;
  flags: { worthALook?: string; scriptReRecorded?: boolean; visualChanges?: number };
  note?: string;                        // e.g. "Skipped by user", "No allowed browser selected (test allows Chrome, Safari)"
  knownIssue?: { note?: string; ticketRef?: string; markedAt: string; by?: string; byId?: ID; carriedFrom?: ID };   // D116: the result's Known
                                        // issue mark (failed / couldn't complete only). Marked in Run results, or carried from the test's previous
                                        // result when that one was marked (carriedFrom). A test is a known issue while its latest result has one
  knownIssueHistory?: { note?: string; ticketRef?: string; at: string; by: string; byId?: ID; removed?: boolean; carriedFrom?: ID }[];   // D116: every
                                        // change of this result's mark, oldest first (rule 10: nothing is lost)
  overrides?: ResultOverride[];         // history, oldest first; the newest applies (D62); syncs as a result decision (D99, BR-SYNC-19)
  // Optional evidence, written when the result is created; empty → "Not recorded" (D58, CLAUDE.md rule 10)
  stepsSource?: 'test'|'ai_derived';    // the test's own numbered steps, or derived by the AI from a single paragraph
  usage?: { inputTokens: number; outputTokens: number };
  knowledgeUsed?: ID[];                 // knowledge items the run gave the AI for this test
  logs?: { at: string; level: 'info'|'warn'|'error'; text: string }[];
  // D113: a manual result. aiVerdict then holds the tester's verdict (confidence 'high'), perBrowser is [], cost 0, steps carry
  // the step marks (not_run = not marked), failure.stepIndex 0 = no step marked.
  recordedBy?: { by: string; byId?: ID; at: string };   // who recorded the verdict and when
  evidence?: { name: string; type: string; size: number; data?: string }[] }   // screenshots or files the tester added (optional)
/**
 * BR-ACTION-01 (D62, D99): one override of a result, with its proof: a file, a link, or both (at least one).
 * `proofName`: the file's name. `proofFile`: written when saved (D99); absent on older overrides → "File not stored".
 * `proofFile.data`: the file as a data URL (an image is scaled down first); absent when it was too large for the prototype.
 */
export interface ResultOverride { status: 'passed'|'failed'; reason: string;
  proofName?: string; proofFile?: { type: string; size: number; data?: string }; proofLink?: string;
  by: string; byId?: ID; at: string }   // D118: byId = who (the name is as it was then)
export interface ResultStep { index: number; text: string; status: Status; durationMs: number; screenshotId?: ID;
  actions: { text: string; raw: string; locator?: string }[]; check?: { expected: string; found: string; ok: boolean };
  aiReasoning?: string;                 // one line, always shown
  aiThought?: string;                   // full AI thought, shown with "Show raw actions and locators" (D58, D83)
  url?: string;                         // page URL at the end of the step (D58)
  visual?: { previousScreenshotId?: ID; changedAreas: number;
    changedRegions?: { x: number; y: number; w: number; h: number }[];   // where they changed (share of the screenshot, 0–1); absent → placeholder outlines (D64)
    ignoredAreas?: number;              // drawn ignore areas on this step left out of this comparison, written when compared (D89)
    dismissed?: { by: string; byId?: ID; at: string };     // "Looks fine" in Visual compare: kept, not counted as a flag (D59)
    reopened?: { by: string; byId?: ID; at: string } };    // its Undo, with who and when (D99, D130); both kept, the newer of the two applies (also when results merge)
  notCompared?: NotComparedReason }     // a step with a screenshot and no `visual`: why it was not compared, written when the result
                                        // is created (D88); absent on older results → "reason not recorded"

export interface Chat { id: ID; projectId: ID; title: string; updatedAt: string; running: boolean; messages: ChatMessage[] }
export type ChatMessage =
  | { kind: 'user'; text: string }
  | { kind: 'ai'; text: string; simulated?: boolean }   // simulated: prototype turn, labelled in the UI (D66)
  | { kind: 'plan'; suites: number; scenarios: number; pagesExplored: number; usedKnowledge: ID[] }
  | { kind: 'cases'; testIds: ID[]; simulated?: boolean };   // AI cases this turn wrote (TestCase ids); D65. simulated: prototype turn (D66)

// ---------- QAI Cloud and project sync (D91, D95, docs/16-cloud.md) ----------
/** A person in the workspace (BR-SYNC-15, D97): Workspace admins manage users and create cloud projects; Workspace viewers see every project read-only; Members see the projects they are in. */
export type WorkspaceRole = 'admin'|'viewer'|'member';
export interface User { id: ID; name: string; email: string; workspaceRole: WorkspaceRole;
  runCode: string }   // D105: the prefix of this person's run names in connected projects ("ST" → "Run ST-12"); unique in the workspace
/** D106: Admin (members, roles, everything) · Editor (changes the library, syncs) · Tester (runs, reviews, overrides, known issues; no library changes) · Viewer (QAI Cloud only). */
export type ProjectRole = 'admin'|'editor'|'tester'|'viewer';
export interface CloudProject { id: ID; name: string; createdAt: string; createdBy: ID; members: { userId: ID; role: ProjectRole }[] }
/** A test as it travels: synced fields only (BR-SYNC-01). Linked knowledge by id: knowledge syncs too (D95). */
export type SyncedTest = Pick<TestCase, 'id'|'testId'|'title'|'description'|'preconditions'|'steps'|'expectedResult'|'expectedKeywords'
  |'startPage'|'browserPreference'|'testData'|'version'|'source'|'clonedFromId'|'visual'|'linkedKnowledge'|'createdAt'|'updatedAt'>;
/** A suite with its tests, as QAI Cloud and comparisons show it (assembled from the suite item and its test items, D102). */
export interface SuiteContent { name: string; idPrefix: string; tests: SyncedTest[] }   // tests sorted by internal id
/** D102: a suite as it travels: its name and ID prefix only. Each test travels on its own. */
export interface SuiteItemContent { name: string; idPrefix: string }
/** D102: a library test as it travels: its synced fields and its suite (null = Not in a suite). */
export type TestContent = SyncedTest & { suiteId: ID | null };

/**
 * D95, D98: what one sync carries, item by item, so two people changing different items never conflict (BR-SYNC-02).
 * Modules: Suites (one item per suite, and Not in a suite as one more) · Environments (each environment, platform and
 * account) · Knowledge (each item) · Scripts (one per test; never a conflict, BR-SYNC-18). Runs travel with their results.
 */
export type SyncKind = 'suite'|'test'|'environment'|'platform'|'account'|'knowledge'|'script'|'settings';
export type SyncModule = 'suites'|'environments'|'knowledge'|'scripts'|'settings';
export interface EnvironmentContent { name: string; order: number }
export interface PlatformContent { name: string; urls: Record<ID /*environmentId*/, string | null>; order: number }
/** D103: an account as it travels: no password. Passwords stay on each computer (entered once per account). */
export interface AccountContent { role: string; platformId: ID; environmentId: ID; username: string }
export type KnowledgeContent = Omit<KnowledgeItem, 'id'|'projectId'>;
/**
 * D98: a test's recorded script as it travels (BR-SYNC-18). `basis`: a fingerprint of the fields a script depends on
 * (BR-SCRIPT-02); a computer takes the script only while its test still has them. `version`: the test version it was
 * recorded on (shown as "v3"; absent on older scripts).
 */
export interface ScriptContent { testId: ID; version?: number; basis: string; at: string; by?: string; fromRunId?: ID }
/**
 * D104: the project settings shared with the team (one item per project, id "project"): they change what results mean.
 * Default model, headless, parallel, workers and the extension path stay on each computer.
 */
export interface SettingsContent { visualComparison: boolean; maxAiSteps: number; maxActionsPerStep: number }
export type SyncContent = SuiteItemContent | TestContent | EnvironmentContent | PlatformContent | AccountContent | KnowledgeContent | ScriptContent | SettingsContent;
/** One stored state of an item in the cloud. `number` counts per item; `sync` is the project sync it came with. */
export interface ItemRevision { id: ID; cloudProjectId: ID; kind: SyncKind; itemId: ID; number: number; sync: number; by: ID; at: string;
  deleted?: boolean; content?: SyncContent }
/** One change a sync sent (Sync history). */
export interface SyncChange { kind: SyncKind; itemId: ID; name: string; change: 'added'|'changed'|'removed'; revision: number }
/** One sync that sent something: "Sync #12" (D95). */
export interface SyncRecord { id: ID; cloudProjectId: ID; number: number; by: ID; at: string; note?: string; changes: SyncChange[];
  results: number }   // always 0: results and result decisions upload by themselves, never with a numbered Sync (D101, D117)

/** D95: one item that differs between this computer and the cloud (BR-SYNC-02). Names, not user ids: ready to show. */
export interface SyncItem {
  key: string;                                   // "<kind>:<itemId>"
  kind: SyncKind; module: SyncModule; itemId: ID; name: string;
  direction: 'send'|'get'|'conflict';
  /** send / conflict: what changed on this computer; get: what changed in the cloud. */
  change: 'added'|'changed'|'removed';
  /** conflict: what the cloud did. */
  cloudChange?: 'added'|'changed'|'removed';
  /** get / conflict: the newest cloud change of this item. */
  cloud?: { by: string; at: string; sync: number };
  /** D106: a change your role can't send (a Tester changed the library here); only Take cloud resolves it. */
  blocked?: boolean;
}
/** D95: sync status of a connected project, as of the last check (offline: the last known one). */
export interface ProjectSyncStatus {
  projectId: ID; cloudProjectId: ID; cloudProjectName: string;
  offline: boolean; lastCheckedAt?: string; lastSyncedAt?: string;
  /** Admin, Editor and Tester sync (a Tester gets changes and sends results and decisions); a Viewer only views in QAI Cloud (BR-SYNC-15, D106). */
  canSync: boolean;
  /** D119: not signed in to QAI Cloud on this computer ('expired': sign in again). Local work goes on; syncing waits. */
  session?: 'signed_out' | 'expired';
  /** D119: you are no longer a member of this cloud project (sync stops; the local copy stays; Disconnect makes it local). */
  noAccess?: boolean;
  /** D122: this computer's QAI is older than QAI Cloud accepts (BR-UPDATE-04): update to sync; local work goes on. */
  outdated?: { minimum: string };
  items: SyncItem[];
  resultsToSend: number; resultsToGet: number;
  /** D99: result decisions made on results already in the cloud, each way (BR-SYNC-19). */
  decisionsToSend: number; decisionsToGet: number;
}

/** D128: what an audit log entry records (BR-AUDIT-01). */
export type AuditAction =
  | 'user_added' | 'user_removed' | 'workspace_role_changed' | 'user_renamed'
  | 'project_created' | 'member_added' | 'member_removed' | 'member_role_changed'
  | 'project_creation_changed' | 'project_connected' | 'project_disconnected'
  | 'synced' | 'signed_in' | 'signed_out';
/**
 * D128: one entry of the workspace audit log (QAI Cloud › Audit log). Written when it happens and never changed (rule 10):
 * who (`byId`, `by` = the name then), when, what, and what it was about. Content changes are in each project's Sync history.
 */
export interface AuditEvent { id: ID; at: string; byId: ID; by: string; action: AuditAction;
  cloudProjectId?: ID; projectName?: string;    // the cloud project it was about (its name then)
  targetId?: ID; targetName?: string;           // the person it was about (their name then)
  toName?: string;                              // user_renamed: the new name (D131)
  role?: string; fromRole?: string;             // roles given / changed (project or workspace role ids)
  setting?: 'admins' | 'everyone';              // project_creation_changed
  syncNumber?: number;                          // synced
  got?: boolean }                               // project_connected: got from QAI Cloud (not connected from a local project)
