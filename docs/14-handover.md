# 14 · Handover to engineering

This prototype is the front end of the redesigned QAI, built slice by slice from the specs in this folder. Every
screen, rule and state is real code you can keep. Everything behind `src/data/api.ts` is a mock you replace.

Read with: `07-data-model.md` (types and data layer), `05-business-rules.md` (rules), `10-open-questions.md`,
`12-decision-log.md`, `15-decisions-since-plan.md` (what changed since the original plan), and the screenshots in
`reference/prototype-screens/`.

## 1. What is real and what is mocked

| Area | Where | Status |
|---|---|---|
| Screens, app shells, routing, dialogs | `src/app`, `src/screens`, `src/components` | **Real.** Keep. Hash routes defined only in `src/app/routes.ts` (D26). |
| UI primitives and tokens | `src/components/ui`, `tailwind.config.ts`, `src/index.css` | **Real**, final design system with light and dark themes (08, D79). Restyle there only. |
| Business rules | `src/lib/*.ts` (+ `*.test.ts`) | **Real.** Pure, unit-tested, tagged with rule IDs (`// BR-…`). The data layer and screens call them. |
| Domain types | `src/data/types.ts` | **Real**, exactly `07-data-model.md`. The engine maps its output into these. |
| Data layer signatures | `src/data/api.ts` (exports, parameter/return types, error classes) | **Real contract.** Keep the signatures; see §3 for the ones still marked "shape to confirm". |
| Data layer bodies | `src/data/api.ts` (function bodies) | **Mock.** They read and write the in-memory store. Replace with real calls (§2). |
| Store, seed, sample data | `src/data/mock/store.ts`, `seed.ts`, `fixtures/qcfixer-tests-seed.csv` | **Mock.** One consistent fake world (07 § Sample data), persisted to `localStorage` (`qai.mockWorld`; the older one-desktop `qai.mockDb` is migrated). |
| Run engine | `src/data/mock/runEngine.ts` | **Mock.** Timer-driven runs (500 ms ticks) with simulated outcomes and narration. |
| Result evidence | `src/data/mock/evidence.ts` | **Mock.** Fake actions, locators, URLs, AI thoughts, tokens and logs (D58). |
| AI features | `mock/suggestRows.ts`, simulated chat turn in `api.ts`, `MOCK_MODELS` in `api.ts` | **Mock.** No AI provider is called anywhere. |
| Import file reading | `mock/importFile.ts`; parsing in `lib/csv.ts` + `lib/importRules.ts` | CSV parsing and import rules are **real**; Excel is **simulated** with the seed CSV (D48). |
| Current user | `currentUserName()` in `mock/store.ts`: the demo user chosen in Prototype › Acting as (default "Sam Tan", D91) | **Mock.** Used for "who" on overrides, Looks fine, known issues, tray moves and runs (rule 10). The real app takes it from the signed-in account. |
| QAI Cloud and sync | `data/cloud.ts` (re-exported by `api.ts`) over `mock/syncEngine.ts`; world of desktops + cloud in `mock/world.ts`, `mock/cloudSeed.ts`, `mock/dashboardSeed.ts` (D93), `mock/scenarios.ts` (D91) | **Mock.** Replace with the QAI Cloud service; keep the BR-SYNC rules in `lib/syncRules.ts` and the BR-DASH dashboard rules in `lib/dashboardRules.ts` (the service can compute the same numbers server-side). Prototype controls (Acting as, Simulate offline, Demo scenarios) go with the mock. D95: the service syncs item by item (suites, environments, platforms, accounts, knowledge items) and stores numbered syncs; account passwords never travel (D103: each computer keeps its own in a secret store). |

## 2. Replacing `src/data/api.ts` with real calls

1. **Keep every exported signature and error class.** Screens only import from `api.ts` (CLAUDE.md rule 1) and rely on:
   `NotFoundError`, `DuplicateProjectNameError`, `ProjectExistsError`, `InvalidFileError`, `UnsupportedImportFileError`,
   `DuplicateAccountError`, `InvalidSuiteError` (`errors.name` / `errors.idPrefix`),
   `SuiteNotEmptyError`, `DuplicateTestIdError`, `AiTurnRunningError`, `NewerFileError`, `RunInProgressError`, `LibraryLockedError`
   (a Tester's library change), `NotBuiltYetError`; QAI Cloud: `OfflineError`, `SignedOutError`, `OutdatedAppError`,
   `NotConnectedError`, `NoSyncRoleError`, `CloudProjectNotEmptyError`, `SyncChangedError`, `RoleCannotSendError`, `LastAdminError`
   (screens test them with `isOfflineError`, `isSignedOutError`, `isOutdatedError`). Throw these for the same situations; screens show
   their messages and choose "not found" vs "Retry" from the class (03 § Not found).
2. **The data layer owns these decisions** (callers never set them), so the real backend must make them too:
   - Test version and script reset from what changed: `saveTest` uses `changeEffect` in `lib/suiteRules.ts`
     (BR-VERSION-01, BR-SCRIPT-02, BR-DATA-07).
   - Library only: everything that lists, counts or runs tests uses `location: 'suites'` (`listLibraryTests`,
     BR-EXPLORE-07). Tray and discarded AI cases never reach Suites, runs or counts.
   - Run number, frozen test list, environment snapshot and versions on `startRun` (BR-RUN-01, BR-ENV-04, BR-RUN-16): `Run.versions`
     = this computer's QAI version and operating system, and each browser's version as the engine reports it (mock values in
     `mockRunVersions`, 10 #36); never written on a manual run, never changed after the start.
   - Who and when on human decisions: `Result.overrides[]`, `ResultStep.visual.dismissed`, `Result.knownIssue.by` and `Result.knownIssueHistory`,
     `TestCase.locationChange` (CLAUDE.md rule 10). Replace `CURRENT_USER` with the real user.
   - Results are frozen records: write the optional evidence fields when the result is created; leave them empty if the
     engine doesn't provide them, and the UI shows "Not recorded" (D58).
3. **Live runs**: `subscribeRun(runId, cb)` must deliver `progress` (the `Run`), `narration` and `result` events
   (`EngineEvent` in `runEngine.ts`). The Runs list and Live run merge them into what they loaded.
4. **Remove the prototype-only exports** with the mock: `loadSampleData`, `sampleImportFileForPrototype`,
   `setRunSpeedForTests`, `setAiTurnDelayForTests` (and the "Load sample data" button, Global settings › Advanced).
5. **Delete `src/data/mock/`** once nothing imports it. `api*.test.ts` and `seed.test.ts` test the mock; keep the
   `api.slice*.test.ts` files as a behaviour spec and point them at a test backend, or rewrite them against it.
   `src/lib/*.test.ts` stay as they are.
6. **Screenshots** (D84): a step shows one screenshot at two sizes, an 80 px thumbnail and a preview up to 240 px wide
   when the step is expanded; the full image appears only in the screenshot viewer. Have the engine save a small preview
   (about 480 px wide, WebP) next to each full screenshot and use it for both small sizes, so a step list never decodes
   full-size images; load images lazily (`loading="lazy"`, `decoding="async"`). Screenshots are run evidence on disk,
   not part of the app bundle. Swap `ScreenshotPlaceholder` for an image with the same sizes (16:9, D27).
7. **Electron**: build the app icon (.ico / .icns / .png) from `public/qai-mark.svg` (D76); add a menu-bar entry View › Toggle sidebar (Ctrl+B / ⌘B, D74); the screens already handle the shortcut. The UI has no Node APIs and no server (downloads use `src/app/download.ts`, copying uses
   `src/app/clipboard.ts`); keep it that way, or route file access through the data layer.

## 3. Data layer functions

"Stable" = shape as in 07, built and used by the screens. "**Shape to confirm**" = built and used, but its parameters or
return value were decided by the prototype and need the backend's agreement.

| Function | Returns | Status | Notes |
|---|---|---|---|
| **Global settings** | | | |
| `getGlobalSettings()` | `GlobalSettings` | Stable | Loaded once at start-up. Secrets never returned. |
| `saveGlobalSettings(settings, { typeSafeKey? })` | `GlobalSettings` | **Shape to confirm** | Secrets write-only (BR-PROVIDER-01). |
| `saveProvider(input, secrets)` | `AiProvider` | **Shape to confirm** | Add or edit; empty secrets keep the saved ones; no partial AWS keys. |
| `removeProvider(id)` | `{ switched: ModelSwitch[] }` | **Shape to confirm** | Any provider, the last one too (D120); projects switch model, or have none (`to: ''`) when no provider is left (BR-PROVIDER-02/03). |
| `listModels(kind)` | `string[]` | **Shape to confirm** | Mock: fixed list per provider. |
| `backUpEverything()` / `restoreFromBackup(file)` | `Blob` / `void` | **Shape to confirm** | 2.3 › Data. D122: the file carries `version` (format number) and `qaiVersion`; a newer format is refused (`NewerFileError`, BR-UPDATE-02). |
| `setDesktopOutdated(on)` | `void` | Prototype only | D122: QAI Cloud needs the next version; other desktops have it, this one has it ready. **Real:** `minDesktopVersion` is set by the QAI team in QAI Cloud; the desktop sends its version with every cloud call and the cloud refuses older ones (`OutdatedAppError`). Developer rule: keep unknown fields on everything synced and send them back unchanged (16-cloud § Updates). |
| `listAuditEvents()` | `AuditEvent[]` | Mock | D128: the workspace audit log, Workspace admins only (BR-AUDIT). **Real:** the server writes an entry in the same transaction as the change it records (members, roles, projects, settings, connections, syncs, sign-ins); entries are append-only. |
| `getStorageUse()` | `StorageUse` | Mock | D123: space screenshots use on this computer. **Real:** measured on disk; the mock counts each screenshot as 150 KB. Nothing is removed automatically (BR-KEEP-01). |
| `getAppVersion()` · `restartToUpdate()` | `AppVersion` | Mock | D122: this computer's version and an update ready to install; restart refuses during an AI run (`RunInProgressError`, BR-UPDATE-03). **Real:** the desktop updater (e.g. Electron's) checks and downloads in the background and relaunches on Restart. Companies that install software centrally need a managed setup (updates through their own tools, the in-app updater off); not designed here. `simulateUpdateReady()` is prototype only. |
| `resetSettings()` / `factoryReset()` | `GlobalSettings` / `void` | **Shape to confirm** | 2.3 › Data. |
| **Projects** | | | |
| `listProjects()` / `getProject(id)` | `Project[]` / `Project` | Stable | |
| `createProject(input)` / `updateProject(project)` / `deleteProject(id)` | `Project` / `Project` / `void` | Stable | Unique names (BR-PROJECT-01); removing an environment or platform removes its accounts. |
| `exportProject(id, { includePasswords })` | `Blob` | Stable | Passwords readable unless excluded (D37, open question 21). D122: carries `version` and `qaiVersion`; import refuses a newer format (BR-UPDATE-02). |
| `importProject(file, onExisting?)` | `Project` | Stable | `ProjectExistsError` without a choice (BR-PROJECT-02). |
| `loadSampleData()` | `void` | Prototype only | Remove with the mock. |
| **Knowledge** | | | |
| `listAccounts` / `saveAccount(account, password?)` / `deleteAccount` | | `saveAccount`: **shape to confirm** | Password write-only; role + platform + environment unique (BR-ENV-03). |
| `revealAccountPassword(accountId)` | `string` | **Shape to confirm** | Only on an explicit "Show password" click (D40). |
| `listKnowledge` / `saveKnowledge(item, file?)` / `deleteKnowledge` | | `saveKnowledge`: **shape to confirm** | Mock keeps metadata only; a new file sets `uploadedAt`. |
| **Suites and tests** | | | |
| `listSuites` / `createSuite` / `renameSuite` / `deleteSuite` | | `createSuite`: **shape to confirm** | BR-SUITE-01/02 (D43). |
| `listLibraryTests(projectId, { search?, latestStatus? })` | `TestCase[]` | Stable | **The only way to list tests** (BR-EXPLORE-07). |
| `getTest(id)` | `TestCase` | Stable | Any location (library, tray, discarded). |
| `saveTest(test)` | `TestCase` | Stable | Sets version and script from what changed. |
| `createTest(input)` | `TestCase` | **Shape to confirm** | 3.2 New test (D52). |
| `cloneTests(ids)` / `moveTests(ids, suiteId)` | `TestCase[]` | Stable | BR-CLONE (D41), BR-TEST-05 (D42). |
| `deleteTests(ids)` / `restoreTests(tests)` | `TestCase[]` | `restoreTests`: **shape to confirm** | Undo (BR-TEST-06, D46). |
| `listLatestResults(projectId)` | `Record<testId, Result>` | **Shape to confirm** | Highest run number per test. |
| `getLatestResult(testId)` / `getTestHistory(testId)` | `Result \| null` / `Result[]` | Stable | History newest first. |
| `suggestTestDataRows(testId, techniques, hint?)` | `{ rows, basedOn }` | **Shape to confirm** | Simulated AI (BR-DATA-06). |
| **Import** | | | |
| `importCheck(projectId, file)` | `ImportCheck` | **Shape to confirm** | Columns, duplicates, previews per choice (D50, D52). |
| `importCommit(projectId, file, choice)` | `ImportResult` | **Shape to confirm** | BR-IMPORT-05/06/09. |
| `importTemplate()` | `Blob` (CSV) | Stable | BR-IMPORT-01. |
| `sampleImportFileForPrototype()` | `File` | Prototype only | |
| **Runs** | | | |
| `planRun(testIds, { forceAi, browsers })` | `PlannedTest[]` | **Shape to confirm** | Mode, reason, browsers per test (BR-RUN-02/13). |
| `runPreflight(projectId, environmentId, model)` | `PreflightCheck[]` | **Shape to confirm** | Pass / warn / block (BR-RUN-09, D57). Mock decides from settings and URLs. |
| `startRun(options)` | `Run` | Stable | Library tests only. Writes `Run.versions` (BR-RUN-16, D135). |
| `pauseRun` / `resumeRun` / `stopRun` / `skipTest` | `Run` | Stable | BR-RUN-10/14/15. |
| `subscribeRun(runId, cb)` | unsubscribe function | Stable | Live events (§2.3). |
| `listRuns` / `getRun` | `Run[]` / `Run` | Stable | Newest first. |
| `listResults(runId, filters?)` | `Result[]` | Stable | BR-LIST-03 filters; the screen adds Not run rows for tests without a result. |
| `getResult(id)` | `Result` | Stable | |
| `setRunSpeedForTests(ms)` | | Test only | |
| **Results actions** | | | |
| `overrideResult(resultId, input)` | `Result` | Stable | Appends to `overrides[]`; newest applies (D62). D99: proof is `proofName` + `proofFile` (type, size, data URL) and/or `proofLink`. **Mock:** the file lives in browser storage (images scaled, other files ≤ 300 KB); the real product uploads it to QAI Cloud storage and keeps a reference. |
| `saveProfile({ name })` | `GlobalSettings` | Stable | D118: your name; records store `byId`, screens show the current name (`nameOfFrom`). D119: refused once the profile is linked to a QAI Cloud account (the name comes from there). |
| `getSession()` · `signIn()` · `signOut()` | `CloudSession` / `void` | Mock | D119: QAI Cloud sign-in on this computer (`signed_in` / `signed_out` / `expired`). **Real:** company single sign-on in the system browser (OAuth with PKCE, redirect back to the app), tokens in the OS keychain; the identity provider ends sessions. `signIn` links the profile and flushes waiting uploads. Signed out, cloud calls throw `SignedOutError`. |
| `listPeople()` | `{ id, name }[]` | Mock | D118/D119: the workspace's people with current names, for `nameOfFrom`. |
| `markKnownIssue(resultIds, input)` · `removeKnownIssue(resultIds)` | `Result[]` | Stable | D116: the mark lives on results; who and when, with history; carried to the test's next failure by the engine (`carriedKnownIssue`). |
| `startManualRun(options)` · `saveManualResult(runId, testId, input)` · `finishManualRun(runId)` | `Run` / `Result` / `Run` | Stable | D113 manual runs: no engine; results replaceable until Finish, frozen after. |
| `buildBugReport(resultId, { visualStepIndex? })` | `BugReport` | **Shape to confirm** | Editable fields; `formatBugReport` in `lib/resultRules.ts` makes the text (D60). |
| `dismissVisualFlag(resultId, stepIndex, dismissed)` | `Result` | **Shape to confirm** | Looks fine / Undo (D59); each stores who and when (D99: Undo as `visual.reopened`), so copies can merge (BR-SYNC-19). |
| **AI explore and Ready for Suites** | | | |
| `listChats(projectId)` / `getChat(id)` | `Chat[]` / `Chat` | Stable | Newest first. |
| `createChat(projectId, firstMessage)` | `Chat` | **Shape to confirm** | First Send of a new chat. |
| `sendChatMessage(chatId, text)` | `Chat` | Stable | One turn at a time (`AiTurnRunningError`). Mock turn simulated (D66). |
| `setAiTurnDelayForTests(ms)` | | Test only | |
| `listTrayCases(projectId)` / `listDiscardedCases(projectId)` | `TestCase[]` | Stable | Only the AI explore screens may call these (checked by a test). |
| `updateTrayCase(test)` | `TestCase` | **Shape to confirm** | Small fields only, no version (BR-EXPLORE-08). |
| `resolveDuplicate(testId, choice)` | `TestCase` | Stable | `discard` applies at once. |
| `discardCases(testIds)` | `TestCase[]` | Stable | BR-EXPLORE-09. |
| `restoreToTray(testIds)` | `TestCase[]` | **Shape to confirm** | Restore, and Undo of Discard / Move (replaced tests get their previous version back). |
| `moveToSuites(testIds)` | `{ moved, replaced, blocked }` | **Shape to confirm** | BR-EXPLORE-05. |


### QAI Cloud functions (`src/data/cloud.ts`, cloud branch)

All **Mock**: in the real product each is a call to the QAI Cloud server, which checks the person's role (BR-SYNC-15) and
refuses when signed out (`SignedOutError`), offline (`OfflineError`) or out of date (`OutdatedAppError`, BR-UPDATE-04).
Signatures and returned shapes: `07-data-model.md` § Data layer.

| Functions | Used by | Real product |
|---|---|---|
| `listSyncStatuses`, `getSyncStatus` | Projects sync lines, top-bar chip | One status call per connected project; the cloud's latest revisions vs this computer's (BR-SYNC-02/03) |
| `getSyncReview`, `syncProject` | 1.5 Sync review | Send held-back-aware item changes and get the cloud's, in one commit; conflicts by revision (BR-SYNC-06/07/13/22); a numbered Sync only for library changes (BR-SYNC-05) |
| `getSyncHistory`, `getSyncChange`, `bringBackVersion` | 1.6 Sync history, C.8 | Every stored revision per item (BR-SYNC-16) |
| `listConnectableCloudProjects`, `connectProjectToCloud`, `getProjectFromCloud`, `disconnectProject`, `createCloudProjectFrom`, `getProjectCreation` | Projects (Connect, Get project) | BR-SYNC-17: connect only to an empty project as Admin or Editor; get as Admin, Editor or Tester |
| `listRunUploads`, `fetchRunScreenshots` | Runs, Run results | Results upload as they finish (D101); teammates' screenshots on open, in a 2 GB cache (D108, D123) |
| `getSession`, `signIn`, `signOut` | Account menu, Projects, Global settings | Company sign-in (OIDC with PKCE) in the system browser; tokens in the OS keychain (D119) |
| `listPeople` | Names on records | The workspace's people and current names (D118) |
| `getCurrentUser`, `listCloudProjects`, `getCloudProjectView`, `getCloudTestHistory`, `listCloudRuns`, `getCloudRun`, `getCloudEnvironments`, `getCloudKnowledge`, `getProjectDashboard`, `findLocalProject` | QAI Cloud pages C.1–C.9 | Read-only views; passwords never returned (D103) |
| `listWorkspaceUsers`, `addWorkspaceUser`, `removeWorkspaceUser`, `setWorkspaceRole`, `setProjectCreation`, `createCloudProject`, `addProjectMember`, `setProjectMemberRole`, `removeProjectMember` | C.3 Members, C.4 Users | Admin actions; each writes an audit entry in the same transaction (BR-AUDIT-01) |
| `listAuditEvents` | C.10 Audit log | Append-only, Workspace admins only (D128) |
| `getPrototypeState`, `switchUser`, `setOffline`, `applyDemoScenario`, `expireSession`, `setDesktopOutdated` | Prototype menu | **Prototype only**: removed with the mock (§ 8) |
## 4. Open questions for engine developers (`10-open-questions.md`)

| # | Question (short) | Assumed | Affects |
|---|---|---|---|
| 1 | Does a script replay verify the expected result? (critical) | Yes | BR-SCRIPT-03 · 5.1 mode reasons, 6.1 Script results |
| 2 | One runner for recorded scripts and AI-explore tests? | Yes | BR-EXPLORE-06 · Checked AI cases keep their script |
| 3 | Failed replay falls back to an AI run that records a new script? | Yes | BR-RUN-07 · "Script re-recorded" chip (6.1) |
| 4 | Auto-retry only for system causes? | Yes | BR-RUN-06 |
| 5 | Pre-flight check feasible? | Yes | BR-RUN-09, D57 · 5.1 Start run |
| 6 | Progress saved per test so runs resume? | Yes | BR-RUN-10 · 5.3, Overview banner |
| 7 | Auto-pause on provider outage / unresponsive site? | Proposed | BR-RUN-11 · 5.3 pause reasons |
| 8 | Other browsers replay a new script in the same run? | Yes | BR-RUN-03 · 6.1 browser marks |
| 9 | Scripts independent of environment (base URL swapped)? | Yes | BR-ENV-02 |
| 10 | `{field}` placeholders linked to recorded inputs? | Yes | BR-DATA-* · 3.1 Test data, Data rows |
| 11 | Visual comparison without serial runs; stable step identity? | No serial constraint | BR-VISUAL-* · 6.2, 3.1 Visual check |
| 12 | Narration panel beside the test browser? | Yes (headless off) | 5.2 |
| 13 | Signals for each failure reason | As in BR-REASON | BR-REASON-* · 6.1 failure card |
| 14 | Duplicate data in multi-browser runs | Unique values per execution | — |
| 15 | Duplicate detection for AI cases: method? | AI comparison | BR-EXPLORE-04 · 3.5 |
| 16 | Screenshot storage and retention | Answered (D123): every run's screenshots stay on the computer that ran it; no automatic removal yet | BR-KEEP-01, BR-VISUAL-02 · 2.3 |
| 17 | Browser Use + Jev: what it does, its settings | Optional cost saving | 1.1, 2.3 |
| 18 | Where cost is computed; live during a run? | Yes | BR-RUN-05 · 5.2 cost so far, 6.1 |
| 19 | Result storage: own model, Allure optional export | Own model | 07 |
| 20 | Users choose the viewport? | No: 1920×1080 for every run | BR-VISUAL-02, D27 · 6.2, 6.4 |
| 21 | Encrypt exported project files? | No (plain file, warning) | D37 · 2.2 Export |
| 22 | How to read Excel imports | CSV only; Excel simulated | BR-IMPORT-01, D48 · 3.3 |
| 23 | Can the engine return changed screenshot regions? | Optional `changedRegions` | BR-VISUAL-02/03, D64 · 6.2 |
| 24 | Per-browser evidence in multi-browser runs? | Optional `perBrowser[].steps` etc.; lead browser at result level | BR-STATUS-03 · 6.1 Browser switcher, 3.1 By browser |
| 25 | Knowledge size limits | Proposed: documents 20 MB, text 2 MB, images 10 MB, codebase 5000 files / 100 MB; the engine developer decides from what the AI can read and what a run should cost | D39, D124 · 2.1 |
| 26 | A provider removed while an AI run uses it | The step in progress finishes; the remaining tests end as Couldn't complete ("AI provider removed"). The mock engine needs no key, so the prototype doesn't show it | BR-PROVIDER-02, D120 · 5.2, 6.1 |
| 27 | Visual comparison across computers | The previous replay may come from a teammate's computer (D126). Assumed: a company tests on one kind of computer (same operating system), so the same browser draws pages the same way. A team mixing Windows and macOS would see changes on most steps (fonts, text smoothing, scrollbars); then match the operating system too (each run records it since D135, `Run.versions.os`), as Playwright and Applitools do | BR-VISUAL-02, D126 |
| 28 | Passwords in scripts, logs and AI prompts | Never written (BR-SECRET-01/02): scripts, actions, raw logs, AI thoughts, narration and bug reports carry "the password of <role> · <platform>"; the engine types the value from this computer's store; in AI runs the model sees a placeholder (browser-use `sensitive_data`; its docs note vision models can still see a password a page shows in plain text, and recommend saved sign-in state where possible) | BR-SECRET, D103, D127 |
| 29 | One person on two computers: unique run numbers | Answered (D132): one above the person's highest known run; a clash gets a letter ("ST-12b") | BR-SYNC-11 |
| 30 | Override your own result from another of your computers | Answered (D132): yes, by the person, not the computer | BR-SYNC-19 |
| 31 | Company single sign-on values | **Open (IT / developer)**: identity provider, issuer, `qai://` callback path, website address per environment, session limits, first Workspace admin | BR-SYNC-23 |
| 32 | QAI Cloud release rollback | **Open (developer)**: fallbacks proposed per story | 16 |
| 33 | QAI Cloud performance targets | **Open (developer)**: proposed 3 s Sync review, 1 s result upload (p95), 2 s dashboard | BR-SYNC-20, BR-DASH |
| 34 | QAI Cloud availability target | **Open (developer / ops)** | 16 |
| 35 | Password safety pass: short passwords outside typing steps | **Open (developer)**: minimum length or context | BR-SECRET, D127 |
| 36 | Versions on each run | Assumed: QAI reads its version and the operating system, and the engine reports each browser's version when a run starts; the engine is released with QAI (no separate engine version). To confirm: bundled or installed browsers, separate engine updates, the operating system's form (DC-ENG-39) | BR-RUN-16, D135 · 6.1, 6.4 |

## 5. Known limitations of the prototype

- **No AI anywhere.** AI explore turns are simulated and labelled "Simulated (prototype)": every Send writes the same 3
  AI cases (D66). "Suggest rows" uses fixed techniques. Run outcomes are simulated: a test repeats its previous failure,
  a never-run Needs fixing case fails, everything else passes.
- **No browser automation.** Screenshots are grey placeholders; the Live run "browser" is a placeholder; Save
  screenshots saves placeholder images. Changed areas use `changedRegions` when present, else fixed placeholder
  positions (D64).
- **Evidence is generated.** Actions, locators, URLs, AI thoughts, tokens and logs are fake but consistent (D58).
- **Import:** CSV is read for real; Excel is simulated with the sample CSV and labelled "Prototype" (D48).
- **Fixed viewport:** every run is 1920×1080 (D27).
- **Pre-flight** decisions are simulated from the settings (provider key, environment URLs).
- **People are faked.** "Who" is the demo user chosen in Prototype › Acting as (D91); every demo user has their own desktop and they share one fake QAI Cloud. The real app signs in (D119) and the server keeps accounts and roles.
- **Storage:** everything lives in the browser's `localStorage` (`qai.mockWorld`); clearing site data resets to the seed.
  A seed change (`SEED_VERSION`) also resets it.
- **Parked items** (`09-parked.md`) are not built, e.g. "View plan" / plan checklist (Sprint 3 item 3-03), pin a
  reference, more filters, Overview metrics, ClickUp integration.
- **Visual design** (08, D79–D81): final design system with light and dark themes, the component language (icons, filter toolbars, summary tiles, bulk bar) and an accessibility pass. `reference/prototype-screens/` shows every screen in the light theme.

## 6. Running, testing and dev switches

```
npm install
npm run dev        # http://localhost:5173 (Vite)
npm run test       # Vitest: src/lib rules + data-layer behaviour tests
npm run typecheck
npm run build      # typecheck + production build
```

- **First launch** shows Welcome (no AI provider in the sample data). Any provider and key works in the mock.
- **Load sample data**: Global settings › Advanced › turn on Developer mode › Load sample data (replaces all projects,
  keeps settings). To start completely fresh, clear the site's local storage.
- **Dev switches** (browser console, dev server only):
  ```js
  const s = await import('/src/data/mock/store.ts');
  s.setMockLatency(2000);   // every call waits 2 s → loading states (default 200–500 ms)
  s.setMockFailure(true);   // every call fails like a lost connection → error states with Retry
  s.setMockFailure(false); s.setMockLatency(200, 500);
  ```
  Both last for the browser tab (session storage), so start-up states can be seen after a reload.
- **Sample run #14** runs slowly on purpose (about 30 minutes) so the Running state stays visible (07 § Sample data).
- **Line endings** are LF for every text file (`.gitattributes`).
- **Checks on GitHub**: every push and pull request runs the type check, the tests and the build (`.github/workflows/checks.yml`).

## 7. Screenshots (`reference/prototype-screens/`)

Default state of every screen and dialog, fresh sample data, 1440 px wide, named by screen ID (03):
1-1 Welcome · 1-2 Projects · 1-3 New project · 1-4 Overview · 2-1 Knowledge · 2-2 Project settings · 2-3 Global settings · 2-4 Environments ·
3-1 Suites (and test detail: Definition, Test data, Visual check, History) · 3-2 New test, Edit test · 3-3 Import ·
3-4 AI explore (new chat, a chat) · 3-5 Ready for Suites · 5-1 Run dialog (Run with AI, and Test manually) · 5-2 Live run ·
5-3 Paused / interrupted run · 5-4 Runs · 5-5 Manual testing · 6-1 Run results (default, a failed result, a manual result) ·
6-2 Visual compare · 6-3 Override · 6-4 Bug report. Retaken 2 Dec 2026.
Unlike `reference/wireframes/`, these show the built prototype; where they differ from a wireframe, the docs and the
prototype win.

**QAI Cloud screens** (`reference/cloud-screens/`, this branch): Projects (up to date, something to sync, signed out, update to
sync) · account menu · Prototype menu · sign-in (intro, the company's page) · 1-5 Sync review (a conflict) · 1-6 Sync history ·
Global settings (Account with QAI Cloud, Data on this computer) · C.1 Projects · C.2 Suites · C.3 Members · C.4 Users ·
C.5 Project dashboard · C.6 Environments · C.7 Knowledge · C.8 Sync history · C.9 Runs · C.10 Audit log. Demo scenario 1
(and 3 for syncing), 1440 px wide. Taken 2 Dec 2026.

## 8. Remove with the fake data

Everything below exists only so the prototype can be demoed without an engine or a server. Remove it when the real data
layer arrives; nothing else depends on it.

| What | Where | Why it exists |
|---|---|---|
| The whole fake data layer | `src/data/mock/` (store, seed, simulated run engine, evidence, sync engine, cloud seed, demo scenarios) | Stands in for the engine, the computer's storage and QAI Cloud |
| Load sample data (Developer mode) | `src/screens/2-3-global-settings/SampleDataAction.tsx`, `api.loadSampleData()` | Resets the demo projects |
| Simulate an update ready (Developer mode) | `AboutSection.tsx` (the dashed "Prototype only" box), `api.simulateUpdateReady()` | The real updater reports updates |
| Test speed and fault switches | `api.setRunSpeedForTests()`, `setMockLatency()`, `setMockFailure()` in `mock/store.ts` | Tests and loading / error states |
| Grey screenshot placeholders | `src/components/Screenshot.tsx` (`ScreenshotPlaceholder`) | Real screenshots come from the engine; keep the sizes (thumb, preview, panel) |
| Canned AI replies | AI explore's simulated turns (`simulatedTurns` in `api.ts` / `mock/seed.ts`) | No AI is called |
| **Cloud branch:** the Prototype menu | `src/app/shell/PrototypeMenu.tsx` (dashed button in every top bar) | Switch person, go offline, demo scenarios, end a sign-in, make a desktop out of date |
| **Cloud branch:** prototype calls | `cloud.ts`: `getPrototypeState`, `switchUser`, `setOffline`, `applyDemoScenario`, `expireSession`, `setDesktopOutdated` | Drive the Prototype menu |
| **Cloud branch:** the stand-in company login page | `src/components/CloudSession.tsx` (step 2 of Sign in, "login.example.com") | The real app opens the company's page in the system browser |
| **Cloud branch:** QAI Cloud pages inside the desktop app | `src/screens/c-*`, `src/app/shell/CloudShell.tsx`, routes under `/cloud` | The real QAI Cloud is its own website; these pages move there (reusing types, rules and components) |
