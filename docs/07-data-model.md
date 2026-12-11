# 07 · Data model, data layer and sample data

Designed for QAI's concepts, **not** for any engine or report format. Engine developers map their output into these types.
Implement exactly in `src/data/types.ts`. IDs are strings. Dates are ISO strings. Money is a number in USD.

## Entities
```ts
type ID = string;

interface AiProvider { id: ID; kind: 'openai'|'anthropic'|'gemini'|'deepseek'|'kimi'|'siraya'|'openai_compatible'|'aws_bedrock';
  label: string; defaultModel: string; baseUrl?: string; region?: string; hasSecret: boolean } // secrets never exposed to UI
interface CostSaving { enabled: boolean; typeSafeModel: string; reasoning: 'none'|'low'|'medium'|'high'; hasKey: boolean } // Browser Use + Jev
interface Profile { id: ID; name: string }   // D118: the person using QAI on this computer
interface GlobalSettings { providers: AiProvider[]; costSaving: CostSaving; theme: 'system'|'light'|'dark'; developerMode: boolean;
  profile: Profile;   // D118; with QAI Cloud, linked on sign-in: id = the QAI Cloud user id, name from QAI Cloud (D119)
  setupSkipped?: boolean }   // D113: Welcome › Skip for now (QAI without an AI provider)

interface Project { id: ID; name: string; createdAt: string; defaultModel: string;
  environments: Environment[];            // ordered, user-named
  platforms: Platform[];
  settings: ProjectSettings }
interface Environment { id: ID; name: string }                 // "Dev", "UAT", "SIT"...
interface Platform { id: ID; name: string; urls: Record<ID /*environmentId*/, string | null> }
interface ProjectSettings { visualComparison: boolean; browserExtensionPath?: string;
  runDefaults: { headless: boolean; parallel: boolean; workers: number; maxAiSteps: number; maxActionsPerStep: number } }

interface Account { id: ID; projectId: ID; role: string; platformId: ID; environmentId: ID; username: string; hasPassword: boolean }
type Scope = { kind: 'project' } | { kind: 'suite'; suiteId: ID } | { kind: 'test'; testId: ID };
interface KnowledgeItem { id: ID; projectId: ID; kind: 'document'|'skill';
  docType?: 'frs'|'user_stories'|'other'; skillKind?: 'instructions'|'codebase'|'reference';
  name: string; scope: Scope; usedBy?: ('runs'|'ai_explore')[]; uploadedAt: string }

interface Suite { id: ID; projectId: ID; name: string; idPrefix: string }        // "09 Contact Us", "CNT"
interface TestCase { id: ID; projectId: ID; suiteId: ID | null;                   // null = Not in a suite
  location: 'tray'|'suites'|'discarded';   // D65: 'suites' = the library; AI cases start in 'tray' (Ready for Suites); 'discarded' via Discard (any AI case, BR-EXPLORE-09)
  locationChange?: { by: string; at: string; replacedTestId?: ID };   // last move / discard / replace: who and when (rule 10); Undo puts it back
  testId: string;                // display ID, e.g. "CNT-04"; AI cases get a T- ID when moved (empty while in the tray or discarded)
  title: string; description?: string; preconditions?: string;
  steps: string[]; expectedResult?: string; expectedKeywords?: string; startPage?: string; browserPreference?: Browser[];
  linkedKnowledge: ID[];
  testData?: TestData;
  version: number; source: 'import'|'written'|'ai_explore'|'clone';
  clonedFromId?: ID;             // source 'clone': the original (internal id), shown as "Clone of <ID>"; not used for ordering (D41)
  isNew: boolean;                // BR-TEST-04
  aiValidationStatus?: 'not_checked'|'checked'|'needs_fixing';   // AI cases only (BR-EXPLORE-03); 'needs_fixing' → badge in Suites until the first run (BR-EXPLORE-05)
  aiOrigin?: { chatId: ID; messageIndex: number };                // AI cases: the chat and its cases card (Open in chat / View in AI explore)
  duplicateOf?: ID; duplicateChoice?: 'keep_both'|'replace'|'discard';   // tray: possible duplicate of a library test; must be chosen before moving (BR-EXPLORE-04)
  script: { state: 'none'|'recorded'|'reset'|'failed_ai'; fromRunId?: ID;
    version?: number; at?: string; by?: string };   // D98: written when recorded (test version, when, who); absent on older scripts
  visual: { excluded: boolean; ignoreAreas: { id: ID; stepIndex: number; label: string;
    rect?: { x: number; y: number; width: number; height: number } }[] };   // rect: share of the screenshot (0–1); absent = "Not drawn yet" (D45)
  createdAt: string; updatedAt: string }
interface TestData { fields: { name: string; type: 'text'|'select'|'checkbox'|'date'; options?: string[] }[];
  rows: { id: ID; index: number; values: Record<string, string>; expected: 'accepted'|'rejected'; pageShows?: string; note?: string;
          use: boolean; generated: boolean; variedField?: string }[] }   // index 1 = recorded row

type Browser = 'chrome'|'firefox'|'webkit';
type RunState = 'running'|'paused'|'interrupted'|'completed';
type Status = 'passed'|'failed'|'couldnt_complete'|'not_run';
type FailReason = 'product_bug'|'needs_confirmation'|'test_data_problem'|'test_case_unclear'|'blocked';
type CcReason = 'environment_down'|'service_problem'|'ai_couldnt_finish';
/** BR-VISUAL-01/02 (D88): why a step's screenshot was not compared with an earlier replay. */
type NotComparedReason = 'ai_run'|'no_previous'|'test_excluded'|'comparison_off';
type Mode = 'ai'|'script'|'data_rows'|'manual';   // 'manual': a person tested it in a manual run (D113)

interface Viewport { width: number; height: number }
interface RunVersions { qai: string; os: string; browsers: Partial<Record<Browser, string>> }   // D135 (BR-RUN-16): os = name and version ("Windows 11"); one version per browser of the run
interface EnvironmentSnapshot { name: string; platforms: { platformId: ID; name: string; url: string | null }[] }   // BR-ENV-04
interface Run { id: ID; projectId: ID; number: number; environmentId: ID; browsers: Browser[];
  viewport: Viewport;                   // default 1920×1080; target = browser + viewport (BR-VISUAL-02)
  environment: EnvironmentSnapshot;     // name + platform URLs as used by this run; history shows it even after a rename/delete (BR-ENV-04, D36)
  model: string; forceAi: boolean;
  state: RunState; scopeLabel: string; testIds: ID[];
  progress: { done: number; total: number; currentTestId?: ID };
  pauseReason?: 'app_closed'|'provider_unavailable'|'environment_unresponsive'|'preflight_blocked';
  advanced?: { headless: boolean; parallel: boolean; workers: number; maxAiSteps: number; maxActionsPerStep: number }; // run dialog › Advanced
  stoppedAt?: { done: number; total: number; at: string };   // Stop: state Completed, shown "Stopped at done/total"; cannot resume (D55)
  manual?: { testedOn: string };        // D113: a manual run; model '' and browsers []; 'running' ("In progress") until Finish
  versions?: RunVersions;               // D135 (BR-RUN-16): written when the run starts, never changed (a resumed run keeps them);
                                        // absent on older runs ("Not recorded") and on manual runs. No computer name (privacy)
  startedAt: string; finishedAt?: string; durationMs?: number; cost: number }   // durationMs: active time (pauses excluded)
interface Result { id: ID; runId: ID; testId: ID; testVersion: number; mode: Mode;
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
  knownIssue?: { note?: string; ticketRef?: string; markedAt: string; by?: string; carriedFrom?: ID };   // D116: the result's Known issue (failed / couldn't complete only), marked in Run results or carried from the test's previous result (carriedFrom); a test is a known issue while its latest result has one
  knownIssueHistory?: { note?: string; ticketRef?: string; at: string; by: string; removed?: boolean; carriedFrom?: ID }[];   // D116: every change of the mark, oldest first
  overrides?: ResultOverride[];         // history, oldest first; the newest applies (D62); a result decision (BR-SYNC-19, D99)
  // Optional evidence, written when the result is created; empty → "Not recorded" (D58, CLAUDE.md rule 10)
  stepsSource?: 'test'|'ai_derived';    // the test's own numbered steps, or derived by the AI from a single paragraph
  usage?: { inputTokens: number; outputTokens: number };
  knowledgeUsed?: ID[];                 // knowledge items the run gave the AI for this test
  logs?: { at: string; level: 'info'|'warn'|'error'; text: string }[];
  // D113: a manual result: aiVerdict holds the tester's verdict; perBrowser []; cost 0; step status not_run = "Not marked";
  // failure.stepIndex 0 = no step marked
  recordedBy?: { by: string; at: string };
  evidence?: { name: string; type: string; size: number; data?: string }[] }
// BR-ACTION-01 (D99): proof is a file, a link, or both. proofFile is written when saved; absent on older overrides → "File not stored".
// proofFile.data: the file as a data URL (an image scaled down); absent when too large for the prototype (the real product stores every file).
// D118: every `by` on a record has an optional `byId` next to it (who); screens show that person's current name.
interface ResultOverride { status: 'passed'|'failed'; reason: string;
  proofName?: string; proofFile?: { type: string; size: number; data?: string }; proofLink?: string; by: string; at: string }
interface ResultStep { index: number; text: string; status: Status; durationMs: number; screenshotId?: ID;
  actions: { text: string; raw: string; locator?: string }[]; check?: { expected: string; found: string; ok: boolean };
  aiReasoning?: string;                 // one line, always shown
  aiThought?: string;                   // full AI thought, shown with "Show raw actions and locators" (D58, D83)
  url?: string;                         // page URL at the end of the step (D58)
  visual?: { previousScreenshotId?: ID; changedAreas: number;
    changedRegions?: { x: number; y: number; w: number; h: number }[];   // where they changed (share of the screenshot, 0–1); absent → placeholder outlines (D64, open question 23)
    ignoredAreas?: number;              // drawn ignore areas on this step left out of this comparison, written when compared (D89)
    dismissed?: { by: string; at: string };     // "Looks fine" in Visual compare: kept, not counted as a flag (D59)
    reopened?: { by: string; at: string } };    // its Undo, with who and when (D99, D130); both kept, the newer of the two applies (also when copies merge, BR-SYNC-19)
  notCompared?: NotComparedReason }     // a step with a screenshot and no `visual`: why it was not compared, written when the result
                                        // is created (D88); absent on older results → "reason not recorded"

interface Chat { id: ID; projectId: ID; title: string; updatedAt: string; running: boolean; messages: ChatMessage[] }
type ChatMessage =
  | { kind: 'user'; text: string }
  | { kind: 'ai'; text: string; simulated?: boolean }   // simulated: prototype turn, labelled in the UI (D66)
  | { kind: 'plan'; suites: number; scenarios: number; pagesExplored: number; usedKnowledge: ID[] }
  | { kind: 'cases'; testIds: ID[]; simulated?: boolean };   // simulated: prototype turn (D66); the AI cases this turn wrote (TestCase ids); each shows its status and location (D65; replaces tests_ready + Proposal)
```

### QAI Cloud and project sync (D91, D95, `16-cloud.md`)
Additions to the entities above (all optional, so older data stays valid):
- `Project.cloud?: { cloudProjectId; name; connectedAt; role? }` (role: your project role from the last check, D106): connected to this cloud project (BR-SYNC-01, BR-SYNC-17). Never exported or imported.
- `Run.screenshotsAt?: string` (D108, this computer: a teammate's run whose screenshots are here, and when it was last opened; D123: the teammates' screenshot cache of 2 GB drops the runs opened longest ago first) · `Run.lastSeenAt?: string` (D101, QAI Cloud copy: when the computer running it last reported) · `Run.ranBy?: string` (who ran it, written when the run starts) · `Run.runCode?: string` (D105: the person's run code in a connected project, written when the run starts or when its project connects; absent = "Run #12") · `Run.numberSuffix?: string` (D132: a letter QAI Cloud adds on the first upload when this person's other computer already uploaded a run with that number, "b" → "Run ST-12b"; written once) · `Run.pulledAt?: string` (a run that came with a sync; in Runs and openable with every action except Override, BR-SYNC-11, D98, D117; Override too when it is the person's own run from another of their computers, D132).
```ts
type WorkspaceRole = 'admin'|'viewer'|'member';   // D97: Workspace admin · Workspace viewer · Member (BR-SYNC-15)
interface User { id: ID; name: string; email: string; workspaceRole: WorkspaceRole; runCode: string }   // runCode: "ST" → "Run ST-12" (D105)
type ProjectRole = 'admin'|'editor'|'tester'|'viewer';   // D106 (was 'qa' = Editor)
interface CloudProject { id: ID; name: string; createdAt: string; createdBy: ID; members: { userId: ID; role: ProjectRole }[] }
type SyncedTest = /* TestCase's synced fields, linkedKnowledge by id */;   // never script (its own item, D98), badges, location
interface SuiteContent { name: string; idPrefix: string; tests: SyncedTest[] }               // a suite with its tests as QAI Cloud assembles it for display (D102: not what travels)
// D95: what a sync carries, item by item
type SyncKind = 'suite'|'test'|'environment'|'platform'|'account'|'knowledge'|'script'|'settings';   // D98 script, D102 test (Not in a suite = a test with no suite), D104 settings
type SyncModule = 'suites'|'environments'|'knowledge'|'scripts'|'settings';
interface EnvironmentContent { name; order }
interface PlatformContent { name; urls: Record<environmentId, string | null>; order }
interface AccountContent { role; platformId; environmentId; username }          // D103: no password; passwords stay on each computer
interface SuiteItemContent { name; idPrefix }                                  // D102: kind 'suite': a suite travels as its name and prefix
type TestContent = SyncedTest & { suiteId: ID | null }                         // D102: kind 'test': each library test travels on its own
interface SettingsContent { visualComparison; maxAiSteps; maxActionsPerStep }   // D104: kind 'settings', id "project": the shared project settings
type KnowledgeContent = Omit<KnowledgeItem, 'id'|'projectId'>;
interface ScriptContent { testId; version?; basis /* fingerprint of the BR-SCRIPT-02 fields */; at; by?; fromRunId? }   // D98, BR-SYNC-18
interface ItemRevision { id; cloudProjectId; kind: SyncKind; itemId; number; sync: number; by: ID; at; deleted?: boolean; content? }
interface SyncChange { kind; itemId; name; change: 'added'|'changed'|'removed'; revision }
interface SyncRecord { id; cloudProjectId; number; by: ID; at; note?; changes: SyncChange[]; results: number }   // "Sync #n"; only library changes: results always 0 since D101, result decisions never recorded (D117, D130)
interface SyncItem { key /* "<kind>:<itemId>" */; kind; module; itemId; name; direction: 'send'|'get'|'conflict';
  change; cloudChange?; cloud?: { by; at; sync }; blocked?: boolean }   // blocked: your role can't send it (D106)
interface ProjectSyncStatus { projectId; cloudProjectId; cloudProjectName; offline; lastCheckedAt?; lastSyncedAt?; canSync;
  items: SyncItem[]; resultsToSend: number; resultsToGet: number;
  decisionsToSend: number; decisionsToGet: number;   // D99: result decisions on results both sides have (BR-SYNC-19)
  session?: 'signed_out' | 'expired';   // D119: not signed in to QAI Cloud here ('expired': the company ended it); syncing waits
  noAccess?: boolean;                   // D119: no longer a member of this cloud project (sync stops; the local copy stays)
  outdated?: { minimum: string } }      // D122: this QAI is older than QAI Cloud accepts (BR-UPDATE-04): update to sync
type AuditAction = 'user_added'|'user_removed'|'workspace_role_changed'|'project_created'|'member_added'|'member_removed'|'member_role_changed'
  |'project_creation_changed'|'project_connected'|'project_disconnected'|'synced'|'signed_in'|'signed_out';   // D128, BR-AUDIT-01
interface AuditEvent { id; at; byId: ID; by /* name then */; action: AuditAction; cloudProjectId?; projectName?; targetId?; targetName?;
  role?; fromRole?; setting?: 'admins'|'everyone'; syncNumber?; got? }   // D128: append-only; QAI Cloud › Audit log
interface CloudSession { state: 'signed_in'|'signed_out'|'expired'; user: { id; name; email; runCode }; workspace: string; needsUpdate?: { minimum } }   // D119, D122; runCode tells the person's runs from their other computers (D132)
```
Sent results travel whole (steps, actions, locators, AI reasoning and thoughts, token usage, logs and screenshots; BR-SYNC-09, D98, D108) with their run's summary.

## Data layer (`src/data/api.ts`) — the only functions screens use
```
getGlobalSettings / saveGlobalSettings(settings, { typeSafeKey? })   // secrets are write-only (BR-PROVIDER-01)
saveProfile({ name }) → GlobalSettings                               // D118: your name (Global settings › Account); refused once linked to QAI Cloud (D119)
saveProvider(provider, { apiKey?, accessKeyId?, secretAccessKey? }) / removeProvider(id) → { switched[] } / listModels(providerKind)
                                                                     // Slice 2, shape to confirm (BR-PROVIDER-02/03; D120: the last one too, `to` = '' when none is left)
getStorageUse() → { screenshots, bytes, teammates? }   // D123: space screenshots use on this computer (mock: 150 KB each); teammates: the 2 GB cache of teammates' screenshots
getAppVersion() → { version, updateReady? } / restartToUpdate() / simulateUpdateReady()   // D122; files carry { format, version (format number), qaiVersion }
backUpEverything / restoreFromBackup(file) / resetSettings / factoryReset                         // Slice 2, shape to confirm (2.3 › Data)
listProjects / getProject / createProject / updateProject / deleteProject
exportProject(projectId, { includePasswords = true })               // D37: passwords in readable form unless excluded
importProject(file, onExisting?: 'replace' | 'copy')                 // rejects ProjectExistsError when no choice given (BR-PROJECT-02)
                                                                     // create/update/import reject DuplicateProjectNameError (BR-PROJECT-01)
loadSampleData()                                                     // PROTOTYPE ONLY (Global settings › Advanced, developer mode); remove with the mock
listAccounts / saveAccount(account, password?) / deleteAccount     // password write-only; empty keeps it; BR-ENV-03 unique role+platform+env
revealAccountPassword(accountId)                                    // Slice 3, shape to confirm: only on an explicit "Show password" click (2.4)
listKnowledge / saveKnowledge(item, file?) / deleteKnowledge        // a new file sets uploadedAt; delete unlinks it from tests
updateProject(project)                                              // removing an environment or platform deletes its accounts; runs keep their record
listSuites / createSuite(projectId, name, idPrefix) / renameSuite(suiteId, name, idPrefix) / deleteSuite(suiteId)   // BR-SUITE; deleteSuite only when empty
listLibraryTests(projectId, { search?, latestStatus? })              // BR-EXPLORE-07: the ONE function for library tests (location 'suites'); replaces listTests.
                                                                     // Every Suites list, filter, run picker, run scope, count and Overview card uses it
getTest / cloneTests(ids) / moveTests(ids, suiteId|null)
deleteTests(ids) → deleted tests / restoreTests(tests)                // Undo (BR-TEST-06); restoreTests: shape to confirm
saveTest(test)                                                      // the data layer sets version + script from what changed (BR-VERSION-01, BR-SCRIPT-02, BR-DATA-07)
getLatestResult(testId) / getTestHistory(testId) / listLatestResults(projectId) → { testId: Result }   // listLatestResults: Slice 4, shape to confirm
suggestTestDataRows(testId, techniques, hint?) → { rows, basedOn }  // simulated AI (BR-DATA-06), rows go to the caller's draft; shape to confirm
importCheck(projectId, file) → { fileName, rowsRead, recognised[], ignored[], missingRequired, duplicates[], repeatedInFile[],
                                 rowsWithoutSteps, previews: { update | skip | import_as_new → per-suite create/update counts } }
importCommit(projectId, file, duplicateChoice) → { created, updated, skipped, suitesCreated }   // BR-IMPORT-05/06; Slice 5, shape to confirm
importTemplate() → CSV file (BR-IMPORT-01)
createTest(input) → TestCase                                         // 3.2 New test: v1, source Written, no script; Slice 5, shape to confirm
planRun(testIds, { forceAi, browsers }) → per-test { testId, mode, reason, browsers, notRunReason? }   // BR-RUN-02, BR-RUN-13; run dialog
runPreflight(projectId, environmentId, model) → [{ id, label, status: pass | warn | block, detail? }]  // BR-RUN-09, D57
startRun({ projectId, testIds, environmentId, browsers, model, forceAi, advanced }) → Run   // new number, environment snapshot
pauseRun / resumeRun / stopRun(runId) → Run · skipTest(runId, testId) → Run   // BR-RUN-10/14/15
listRuns / getRun / listResults(runId, filters?) / getResult     // filters: status, reason, mode, search, worthALook (BR-LIST-03);
                                                                     // tests of the run without a result are Not run (the screen adds them, D55)
overrideResult(resultId, { status, reason, proofName?, proofFile?, proofLink? }) → Result   // proof: a file, a link, or both (D99); adds to Result.overrides
                                                                     // with by + at; the newest applies; AI verdict kept (BR-ACTION-01, BR-STATUS-05, D62)
markKnownIssue(resultIds, { note?, ticketRef? }) → Result[]   // D116: on failed / couldn't-complete results only; by + at; history kept (BR-ACTION-02)
removeKnownIssue(resultIds) → Result[]                       // D116: removal kept in the result's history
startManualRun({ projectId, testIds, environmentId, testedOn }) → Run   // D113: a manual run, In progress until finishManualRun
saveManualResult(runId, testId, { status, reason?, found?, steps?, dataRows?, evidence?, note?, durationMs }) → Result   // D113: replaces the tester's result until Finish
finishManualRun(runId) → Run                                            // D113: Completed; tests without a result are Not run
buildBugReport(resultId, { visualStepIndex?, browser? }) → BugReport          // { title, environment, steps[], expected, actual, screenshot?, earlierScreenshots[] } (D90),
                                                                     // editable; formatBugReport (lib) makes the Copy text (BR-ACTION-03, D60)
dismissVisualFlag(resultId, stepIndex, dismissed, browser?) → Result // 6.2 Looks fine / Undo, each stored with by + at (D59, D99, D130); shape to confirm
listChats(projectId) (newest first) / getChat
createChat(projectId, firstMessage) → Chat                           // New chat: the first Send creates it; shape to confirm
sendChatMessage(chatId, text) → Chat                                 // one AI turn at a time (AiTurnRunningError, BR-EXPLORE-02); mock: simulated turn,
                                                                     // 3 canned AI cases in the tray after a few seconds, labelled simulated (D66)
listTrayCases(projectId) → TestCase[]                                // Ready for Suites: location 'tray', from all chats (D65)
updateTrayCase(test) → TestCase                                      // inline edit of small fields; no version (BR-EXPLORE-08)
resolveDuplicate(testId, 'keep_both'|'replace'|'discard') → TestCase // 'discard' = discardCases([testId]) (BR-EXPLORE-04)
discardCases(testIds) → TestCase[]                                   // any AI case, single or bulk: location 'discarded', by + at (BR-EXPLORE-09)
listDiscardedCases(projectId) → TestCase[]                           // tray › Show discarded
restoreToTray(testIds) → TestCase[]                                  // Restore to tray, and Undo of Discard or Move to Suites (replaced tests get their previous version back)
moveToSuites(testIds) → { moved: TestCase[]; replaced: TestCase[]; blocked: { testId, reason }[] }   // BR-EXPLORE-05; shape to confirm
subscribeRun(runId, cb)   // live progress + narration events (mock: timer-driven)
listRuns(projectId, { includeTeammates? })                           // this machine's runs; includeTeammates adds teammates' runs (Runs, Run results, Suites; BR-SYNC-11, D98)
listCloudRuns(cloudProjectId) → { run, counts }[] · getCloudRun(cloudProjectId, runId) → { run, results, tests, suites, knowledge, runs }   // D98: QAI Cloud › Runs, read-only
fetchRunScreenshots(runId) → boolean   // D108: a teammate's run downloads its screenshots when opened online; false offline
listRunUploads(projectId) → { runId: 'uploaded'|'uploading'|'waiting' }   // D101: this computer's runs in a connected project
listSyncStatuses({ refresh? }) → ProjectSyncStatus[]                 // D95: every connected project (Projects); refresh checks the cloud (not offline)
getSyncStatus(projectId, { refresh? }) → ProjectSyncStatus | null    // BR-SYNC-02/03; null = not connected
getSyncReview(projectId) → { status, items: SyncReviewItem[], token } // BR-SYNC-06: every item to send / get / in conflict, with its comparison (ItemDiff); needs: what an item to send can't go without (D114)
syncProject(projectId, { resolutions?, note?, token?, hold? }) → SyncOutcome  // { sent, got, resultsSent, resultsGot, decisionsSent, decisionsGot, sync?, kept? } (D99); hold: keys of items to send kept here (D114); BR-SYNC-04/05: one Sync; every conflict needs a resolution; a stale token → SyncChangedError; OfflineError offline
getSyncHistory(cloudProjectId) → SyncHistoryEntry[] · getSyncChange(cloudProjectId, syncNumber, key) → ItemDiff · bringBackVersion(projectId, syncNumber, key)   // BR-SYNC-16
getCurrentUser() → User                                              // who is using this machine
listCloudProjects() · getCloudProjectView(cloudProjectId) · getCloudTestHistory(cloudProjectId, testId)   // QAI Cloud, read-only
getCloudEnvironments(cloudProjectId) · getCloudKnowledge(cloudProjectId)      // D95: QAI Cloud, read-only; passwords never returned
getProjectDashboard(cloudProjectId, { environment? }) → ProjectDashboard     // D93, BR-DASH: rows per test, tiles, trend, status by suite, stale, activity
findLocalProject(cloudProjectId) → { projectId, name } | null                 // D92: Open in QAI Desktop
listWorkspaceUsers · addWorkspaceUser · removeWorkspaceUser · setWorkspaceRole(userId, role)               // Workspace admins (BR-SYNC-15/16, D97)
createCloudProject (as the workspace setting allows, D110) · addProjectMember · setProjectMemberRole · removeProjectMember   // members: project Admin or Workspace admin
getProjectCreation · setProjectCreation('everyone'|'admins') · createCloudProjectFrom(projectId)             // D110: workspace setting; create from a local project (you become Admin, Sync #1)
listConnectableCloudProjects · connectProjectToCloud(projectId, cloudProjectId) · getProjectFromCloud(cloudProjectId) · disconnectProject(projectId)   // BR-SYNC-17
getSession() → CloudSession · signIn() → CloudSession · signOut()   // D119: QAI Cloud sign-in on this computer; signIn links the profile and sends what waited
listPeople() → { id, name }[]                                        // D118: the workspace's people with their current names (names on records)
listAuditEvents() → AuditEvent[]                                     // D128: Workspace admins only (BR-AUDIT-02)
// Prototype only (go with the mock): getPrototypeState · switchUser(userId) · setOffline(on) · applyDemoScenario(n) · expireSession() (D119) · setDesktopOutdated(on) (D122)
```
`data/cloud.ts` holds the cloud functions and is re-exported by `api.ts`; screens still import only `data/api`. The mock keeps a
**world** (`mock/world.ts`): one desktop per demo user plus the cloud; `getDb()` is the current user's desktop (D91). The cloud also holds `minDesktopVersion?` (D122: the oldest QAI that may sync) and `audit?: AuditEvent[]` (D128).
Dev helpers in the mock store: `setMockLatency(min, max)` and `setMockFailure(on)` (every call fails like a lost connection) let checks show each screen's loading and error states; they last for the browser tab (session storage), so app-start states can be checked after a reload. Mock-only store fields (not domain types): `accountPasswords`, `replacedTests` (a library test before an AI case replaced it, for Undo, D65), `simulatedTurns` (chat → when the simulated reply is due, so a turn keeps going after a reload, D66). Mock implementation: in-memory store seeded from fixtures; persist to localStorage; simulate latency (200–500 ms) and a live run via timers (`src/data/mock/runEngine.ts`: one tick per 500 ms, AI steps take 3 ticks, replay steps 1; a run that was running keeps going after a reload). Results carry mock technical evidence (`src/data/mock/evidence.ts`: plain-language actions with raw action + locator, page URL per step, the AI's full thought on AI steps, tokens from the cost, knowledge in scope, a short log; D58). Simulated outcome: a test whose previous result was Failed or Couldn't complete repeats it; a never-run Likely bug test fails as a product bug; everything else passes. Cost: AI run $0.05–$0.24, each replay $0.02.

## Sample data (one consistent world)
Fake data, not a source of truth: it may change, as long as it stays consistent with the business rules (D24).
The facts below are Sam's desktop as seeded. In the app's default world (D91, D93; `16-cloud.md` § Prototype controls) Sam has
also pulled Ali's four qcfixer.com runs from the last three weeks, so some latest statuses and histories include Ali's results
(e.g. CNT-04's history adds two of Ali's runs). The seed itself (`createSeed`, checked by `seed.test.ts`) is unchanged.
Implemented in `src/data/mock/seed.ts` as a **timeline** (import → runs #1–#14 and test edits in date order), so script state, run mode, versions and visual history follow BR-RUN-02, BR-SCRIPT-01/02, BR-VERSION-01 and BR-VISUAL-02 automatically. `seed.test.ts` checks the facts below and the rules.

Seed from `fixtures/qcfixer-tests-seed.csv` (83 tests in 12 categories → 12 suites; `category` → suite name; `task_id` prefix → suite idPrefix). CSV tasks are single paragraphs, so each imported test has one step; results show AI-derived intent steps (screens/07-results.md).
- **Project** "qcfixer.com"; environments Dev, UAT, Prod; platforms "Customer website" (UAT https://uat.qcfixer.com, Prod https://www.qcfixer.com, Dev empty) and "Admin portal" (UAT only). Accounts: Admin (Admin portal, UAT), Registered customer (Customer website, UAT), both with a (fake) password the mock keeps outside the domain types. Default model `gpt-4.1`; run defaults: workers 2, max AI steps 40, max actions 10.
- **Knowledge** (qcfixer.com): documents "Contact form FRS.pdf" (FRS, Suite: 09 Contact Us; covers the enquiry form only, not how the phone number is linked, so CNT-04 stays Needs confirmation, BR-REASON-05) and "Customer website user stories.docx" (User stories, Project-wide); skills "testing-rules.md" (Instructions, Project-wide, Runs + AI explore) and "qcfixer-web" (Codebase, Suite: 01 Navigation, AI explore). The "Contact Us · explore on UAT" plan cites the Contact form FRS.
- **Second project** "Client HRMS" (SIT, UAT, Prod; platform "HR portal") with no suites and no runs (empty states).
- **Global settings**: no AI provider, so first launch shows Welcome.
- **Tests**: all 83 from the CSV, source `import`. Scripts follow from the runs: 72 `recorded`, 8 `failed_ai` (last AI run failed), FTR-02 and GEN-02 `none` (AI couldn't finish), CNT-03 `reset`. Edits: CNT-03 v2 (20 Oct, expected result) and v3 (3 Nov, test data); CNT-04 v2 (20 Oct, the paragraph split into 3 numbered steps; expected result unchanged from the CSV). Tests that have never run (T-01, T-02) show Not run (BR-STATUS-01). Every test has a `location`: the 83 CSV tests and T-01/T-02 are `suites` (the library). Two AI cases moved from Ready for Suites into Not in a suite, both New, prefix `T-` (BR-TEST-01), from chat "Homepage and Contact Us": T-01 "Message field enforces length limit" (Checked, so its script is `recorded` from AI explore, BR-EXPLORE-06) and T-02 "Back to top button returns to the top" (Needs fixing: Not run, "Needs fixing" badge, `aiOrigin` → that chat's cases card, BR-EXPLORE-05). **Ready for Suites** (location `tray`, from chat "Contact Us · explore on UAT"): 5 AI cases — "Contact form blocks empty submission" (Checked, possible duplicate of CNT-02, not resolved yet), "Contact form accepts a valid enquiry" (Checked), "Form keeps entered values after an error" (Not checked), "Office address opens a map" (Needs fixing), "Opening hours are shown" (Not checked, **no steps**, so it shows "Missing: steps" and cannot move). No discarded case in the sample.
- **Test data** on CNT-03: fields {name}, {email}, {topic: select}; 5 rows (row 1 recorded; rows 2–4 vary email/email/name; row 5 varies topic).
- **Runs** (all UAT, Chrome, unless noted): #1–#6 first AI runs suite by suite (Sept); #7 01 Navigation on **Prod** in Chrome/Firefox/Safari (WebKit), read-only tests only (no form submissions or data entry on Prod; checked by `seed.test.ts`): 14 passed, NAV-07 failed in Safari only (Product bug: the services menu does not open; passed in Chrome and Firefox; D85). Multi-browser results keep each browser's own steps and screenshots (`perBrowser[].steps`; non-Chrome screenshot ids end in `-firefox` / `-webkit`); NAV-07's result-level evidence is Safari's (D86); #8 CNT-04 (AI: Needs confirmation, overridden to Passed: one entry in `overrides`); #9 01 Navigation replays; #10 Data Consistency / Portfolio / News Feed re-check in **Chrome and Firefox**: the 5 failing tests ran as AI runs and failed in Chrome, so Firefox is Not run for them (BR-RUN-03); the other 5 replayed and passed in both (D85); #11 CNT-04 only, failed; **#12 completed, All tests (83): 72 passed · 8 failed · 3 couldn't complete, cost $3.47**; #13 interrupted (QAI closed) at 34/83 (31 passed, 3 failed: SVC-17, HOME-01, HOME-02; 49 not run; $1.12); #14 running (09 Contact Us, 4 tests, 2 done, CNT-03 running as Data rows); #14 runs slowly on purpose (`SEED_RUN_PACE` in seed.ts: about 30 minutes to complete) so the Running state stays visible for demos; checks that need the seed's fixed results stop #14 first. Script replays cost $0.02; run cost = sum of result costs. Every run's viewport is 1920×1080 (D27), and every run stores its environment snapshot (name + platform URLs, BR-ENV-04). **Versions** (D135, BR-RUN-16): #12–#14 and teammates' runs recorded QAI 3.0.0 · Windows 11 · Chrome 131 (Firefox 133, Safari (WebKit) 18.2 when used); #1–#11 were made before QAI recorded them, so they show "Not recorded".
- **Run #12 non-passed results** (exactly these): failed — ABT-03 Product bug, FTR-04 Product bug, PRT-01 Product bug (portfolio never loads), CNT-04 Needs confirmation (phone link consistently opens WhatsApp instead of tel:, no linked document; BR-REASON-05), NWS-02 Test case unclear, CONS-02 Test case unclear, PRT-02/PRT-03 Blocked (by PRT-01, noted in the step's AI reasoning); couldn't complete — FTR-02 AI couldn't finish, GEN-02 AI couldn't finish (low confidence), WA-02 Environment down. Every one has a failure summary (step, expected, found). Worth a look: CNT-03 (passed using 38 of 40 AI steps), CNT-04 ("The behaviour looks deliberate; confirm the expected result before reporting a bug", Needs confirmation), GEN-02 (low confidence). Every seeded result has the D58 evidence (steps source, actions with locators, URLs, AI thoughts on AI steps, tokens, knowledge used, logs); script replays have no AI thought.
- **CNT-04 full evidence** (use for the detailed result): 3 steps; step 2 failed: expected `tel:` link, found `https://wa.link/mgz96d`; actions "Found phone '+60123933860' on the page", "Read its link target"; raw `click(index=218)`, `evaluate(...)`; cost $0.07; duration 2m 54s; history: #12 v2 failed, #11 v2 failed, #8 v1 passed (overridden; AI verdict Needs confirmation), #5 v1 couldn't complete (service problem).
- **Visual**: NAV-01 step 2 in #12 has 3 changed areas vs the previous UAT replay, Run #9, with their `changedRegions` (the places later ignored); afterwards ignore areas were added on NAV-01 step 2: "Hero rotating word", "Statistics counters", "Team carousel". Replays without an earlier replay on the same environment and browser have no comparison and record `notCompared: no_previous` (e.g. Navigation in #9); AI runs record `ai_run` (D88).
- **Chats**: "Contact Us · explore on UAT": user message, plan card (2 suites, 5 scenarios, 4 pages), cases card with the 5 AI cases now in Ready for Suites. "Footer links · explore on UAT": AI turn still running (Running badge). "Homepage and Contact Us · explore on UAT": cases card with T-01 and T-02, both moved (links to the tests in Suites). "Ready for Suites (5)" in the sidebar (D65).
All counts in the UI are computed from this data (CLAUDE.md rule 5).
