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
  settings: ProjectSettings }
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
  script: { state: 'none'|'recorded'|'reset'|'failed_ai'; fromRunId?: ID };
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
  startedAt: string; finishedAt?: string; durationMs?: number; cost: number }   // durationMs: active time (pauses excluded)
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
  overrides?: ResultOverride[];         // history, oldest first; the newest applies (D62)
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
 * `proofName`: the file's name. `proofFile`: written when saved (D99); absent on older overrides → "Not stored".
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
    reopened?: { by: string; byId?: ID; at: string } };    // its Undo, with who and when (D130); both kept, the newer of the two applies
  notCompared?: NotComparedReason }     // a step with a screenshot and no `visual`: why it was not compared, written when the result
                                        // is created (D88); absent on older results → "reason not recorded"

export interface Chat { id: ID; projectId: ID; title: string; updatedAt: string; running: boolean; messages: ChatMessage[] }
export type ChatMessage =
  | { kind: 'user'; text: string }
  | { kind: 'ai'; text: string; simulated?: boolean }   // simulated: prototype turn, labelled in the UI (D66)
  | { kind: 'plan'; suites: number; scenarios: number; pagesExplored: number; usedKnowledge: ID[] }
  | { kind: 'cases'; testIds: ID[]; simulated?: boolean };   // AI cases this turn wrote (TestCase ids); D65. simulated: prototype turn (D66)
