# 05 · Business rules

Implement rules as pure functions in `src/lib/` with the rule ID in a comment, and unit-test them.
Rules marked [DEV-CONFIRM] are built in the UI as specified, but the real engine behaviour must be confirmed (see 10).

## Status (BR-STATUS)
- **BR-STATUS-01** Statuses: `passed`, `failed` (the platform did not meet the expected result), `couldnt_complete` (no verdict: system, AI or environment problem), `not_run` (deselected, stopped, interrupted, or never executed). A test that has never run shows **Not run**, never a blank status.
- **BR-STATUS-02** Pass rate = passed / (passed + failed). `couldnt_complete` and `not_run` are excluded and shown separately.
- **BR-STATUS-03** Multi-browser roll-up for one result: failed if any browser failed; else couldnt_complete if any couldn't complete; else passed if all passed; else not_run. Show a per-browser breakdown (result detail: one chip per browser with its status; results list: marks only when the browsers disagree, D85). Each browser that ran keeps its own evidence; the result-level evidence is the **lead browser's**, the first browser (in run order) with the rolled-up status (D86). A test's status (Suites, counts) stays its **latest result**; Suites shows each browser's most recent result beside it ("By browser", D86). Label WebKit as "Safari (WebKit)".
- **BR-STATUS-04** Data rows roll-up: passed only if every row met its expectation; show "k/n rows".
- **BR-STATUS-05** An override replaces the status used in all counts; the AI verdict is kept and shown. Every override is kept as history; the newest applies (D62). D99, D100: the failure card is always titled "AI verdict"; when the newest override says something other than the AI it is "AI verdict · overridden", muted, without the reason explanation and recommendation; step, Expected and Found unchanged.
- **BR-STATUS-06** Known issue (D116): status unchanged; the result is labelled "Known issue". The mark lives **on results only** (`Result.knownIssue`: note, ticket, who, when): a person marks it in Run results on a failed or couldn't-complete result (BR-ACTION-02). A **test is a known issue while its latest result carries the mark** (Suites shows it read-only from that result). A new failed or couldn't-complete result **carries** the mark of the test's previous result (anyone's run; it keeps who and when and notes where it came from), so a known issue follows the test until a run **passes** (a pass carries nothing; a later failure is new until someone marks it) or someone removes it. A test can't be marked before it has failed. A result whose status is Passed (also after an override to Passed) never shows a mark. Every change of a result's mark is kept in its history (rule 10).

## Failure reason (BR-REASON)
- **BR-REASON-01** Reasons for `failed`: Product bug · Needs confirmation · Test data problem · Test case unclear · Blocked.
- **BR-REASON-02** Reasons for `couldnt_complete`: Environment down · QAI or AI service · AI couldn't finish.
- **BR-REASON-03** Every failed/couldnt_complete result has exactly one reason, set by the system; users cannot edit it (they can override the status). Exception (D113): in a manual run the tester picks the reason when recording the result (BR-MANUAL-04).
- **BR-REASON-04** Each reason has one recommended action (see 04 · F5) shown in the result detail.
- **BR-REASON-05** Product bug vs Needs confirmation (changed: D28):
  - **Product bug**: the platform is clearly broken (error, crash, missing element, wrong data), **or** a linked document confirms the expectation.
  - **Needs confirmation**: the platform behaves consistently but differently from the test, and no linked document confirms which is right.
  [DEV-CONFIRM detection]
- **BR-REASON-06** A low-confidence verdict gets a "Low confidence" note and counts as Worth a look [PROPOSAL].

## Runs (BR-RUN)
- **BR-RUN-01** A run has exactly one environment, ≥1 browser, one model, a frozen list of tests (with their versions) and creates a new run number. Re-runs always create a new run. A manual run (D113) has no model or browsers; it has "Tested on" instead (BR-MANUAL-01).
- **BR-RUN-02** Mode per test: if the test has a valid script and Force AI is off → **Script replay**; otherwise → **AI run** (a test with test data → **Data rows**, BR-DATA). The run dialog shows the mode and the reason for every test before starting ("Valid script from run #9", "No script yet", "Edited after last run (v3), script reset", "Last AI run failed, so no valid script", "Force AI is on"); Force AI for all updates the table at once. Implemented in `src/lib/runPlan.ts` (`planTest`).
- **BR-RUN-03** AI runs always use Chrome (product behaviour, not configurable). Selected other browsers replay the script once one exists. If the AI run fails, the other browsers are `not_run` for that result. [DEV-CONFIRM same-run replay]
- **BR-RUN-04** Parallel: if enabled (project default / advanced), tests run in parallel automatically; otherwise they queue.
- **BR-RUN-05** Cost: shown per result, per run and "so far" during a run. **No cost or time estimates anywhere.**
- **BR-RUN-06** Auto-retry only for system causes (rate limit, timeout, provider error); never for real platform failures. [DEV-CONFIRM: today "Retry after failed" retries everything]
- **BR-RUN-07** If a script replay cannot find an element, the system re-runs that test with AI automatically and records a new script; the result is flagged "Script re-recorded". [DEV-CONFIRM]
- **BR-RUN-08** Automatic repair of a script may change locators and waits, **never** expected values or checks.
- **BR-RUN-09** Pre-flight check after Start run: AI key/model valid (block), environment URL reachable (warn), browser launches (block). A block stops the start; warnings offer "Start anyway" (D57). [DEV-CONFIRM feasibility]
- **BR-RUN-10** Progress saved after each test; paused and interrupted runs can resume from the next test ("Resume from test 35"). [DEV-CONFIRM]
- **BR-RUN-11** (Proposed) Auto-pause when the AI provider stays unavailable after retries, or the environment fails N consecutive tests; user resumes. [DEV-CONFIRM: today the run continues and fails tests]
- **BR-RUN-12** Max AI steps per test: default 40, allowed 1–500, warning above 100 ("Higher values increase AI cost per test"). Max actions per step: default 10, allowed 1–50. Parallel workers: default 2, allowed 1–8. (Project default, run Advanced; D38.)
- **BR-RUN-13** Browsers per test (D53): a test replays in the run's browsers that it allows (browser preference; none = all). If none is allowed, the test is Not run in this run with the note "No allowed browser selected (test allows …)"; Start run is disabled when no test can run. AI runs still use Chrome (BR-RUN-03).
- **BR-RUN-14** Skip test (D54): the current test ends at once as Not run with the note "Skipped by user"; the run continues with the next test. There is no Stop test.
- **BR-RUN-15** Stop run (D55; also from the Overview banner, D67): with confirmation; the run becomes Completed with `stoppedAt` ("Stopped at done/total"), cannot be resumed, and the tests not run yet are Not run (re-run them from the results).

## Manual testing (BR-MANUAL, D113)
- **BR-MANUAL-01** The run dialog offers **Run with AI | Test manually** (default Run with AI; Test manually when no AI provider exists; a Re-run keeps its run's type). A manual run takes the selection, the environment and **Tested on** (required, free text up to 80 characters: browser, and device if any; the last value is suggested). No model, browsers, visual comparison, Force AI, Advanced or pre-flight check. It gets a run number, a frozen test list and an environment snapshot like any run. One person per run: teammates test their own scope in their own run.
- **BR-MANUAL-02** A manual run is **In progress** (state running) until **Finish run**; the engine never drives it, and closing QAI never pauses or interrupts it. Finish asks to confirm when tests have no result; those show as Not run ("Not tested").
- **BR-MANUAL-03** For each test the tester records **Passed · Failed · Couldn't complete** (no other statuses). Failed and Couldn't complete need **Found** (what actually happened) and a reason. The result is stored as a normal result with mode **Manual**: the tester's verdict where an AI result keeps the AI's, who and when (`recordedBy`), no browsers, no cost, the time spent on the test. Until Finish the tester can save a test again (it replaces their result); after Finish results are frozen and change only by override (BR-ACTION-01).
- **BR-MANUAL-04** Reasons the tester picks: Failed → Product bug, Needs confirmation, Test data problem, Test case unclear, Blocked; Couldn't complete → Environment down. QAI-only reasons (QAI or AI service, AI couldn't finish) are never offered.
- **BR-MANUAL-05** Marking steps (and test data rows) Passed or Failed is optional. A step marked Failed sets the status to Failed unless Couldn't complete was chosen; Found sits next to that step's Expected. Unmarked steps show "Not marked". Evidence (screenshots or files) and a note are optional.
- **BR-MANUAL-06** Save and next goes to the next test without a result (wrapping round). The left list shows each test's result so far or "Not tested yet".
- **BR-MANUAL-07** A manual result counts like any result: latest result, Suites status, pass rate, test history, Known issue (D109). It never records or resets a script, never decides how the next AI run goes (BR-RUN-02), and is never a previous replay for visual comparison. Its bug report uses Tested on instead of browser and viewport, and all steps when no step was marked.
- **BR-MANUAL-08** QAI works without an AI provider: Welcome › **Skip for now** opens Projects; a new project then has no default model (the first provider added sets it); Run with AI asks for a provider in Global settings.

## Scripts and versions (BR-SCRIPT, BR-VERSION)
- **BR-SCRIPT-01** A script is only created from a passing AI run.
- **BR-SCRIPT-02** Editing steps, preconditions, expected result, expected keywords, test data fields, or test data row 1 (the recorded row) **resets the script** (next run uses AI). Editing title, description, linked knowledge, test data rows 2+, or moving suites does not. The editor warns before saving. (Refined: D44, see BR-DATA-07.)
- **BR-SCRIPT-03** A script replay must verify the expected result, not only repeat actions. [DEV-CONFIRM — critical]
- **BR-VERSION-01** Saving any change to a test's definition or test data increments its version (v1, v2…). Definition includes linked knowledge. Not a new version: "Use" on a data row, visual settings (exclude, ignore areas), known-issue marks, the New badge, moving suites. The data layer decides version and reset from what changed; callers never set them.
- **BR-VERSION-02** Each result stores the test version it ran. Result detail shows "Ran on test vN (current)" or "Ran on test vN (old) · now vM".

## Test cases (BR-TEST)
- **BR-TEST-01** Test ID: auto = suite prefix + next number (e.g. CNT-05); editable; unique within the project. Tests without a suite get prefix "T-".
- **BR-TEST-02** Required: steps. Title defaults to the first 40 characters of the first step if empty.
- **BR-TEST-03** `{name}` placeholders in steps define test data fields.
- **BR-TEST-04** "New" badge on tests moved from Ready for Suites; cleared when the test is opened.
- **BR-TEST-06** Deleting a test asks for confirmation listing what is affected (knowledge scoped to it, its results) and offers Undo. Its results stay in their runs; each result keeps a snapshot of the test's display ID and title, shown once the test is deleted (while it exists, the current ID and title are shown). (D46)
- **BR-TEST-05** Moving tests to another suite keeps their IDs, except tests from Not in a suite ("T-" IDs), which get the destination prefix + next number (T-01 → CNT-05). Everything that refers to a test (AI explore outcomes, history, results) uses the internal test id, so it shows the current display ID after a move. (D42)

## Test data (BR-DATA)
- **BR-DATA-01** Fields = placeholders in steps; types: text, select, checkbox, date. (File upload: parked.)
- **BR-DATA-02** Row 1 = recorded row (valid values for all fields), cannot be deleted.
- **BR-DATA-03** Each row: values, expected outcome (Accepted / Rejected), optional "page shows" text, optional note, use on/off.
- **BR-DATA-04** Convention shown in UI: negative rows change one field at a time; the field a row varies is highlighted.
- **BR-DATA-05** Rejected rows pass when the flow is stopped after the data is entered (and "page shows" text is visible, if given).
- **BR-DATA-06** Suggest rows: techniques Boundary values, Equivalence classes, Pairwise; uses the FRS that applies to the test (the most specific: linked, scoped to the test, its suite, then project-wide; D130) if present, else an optional hint. Regenerating replaces generated rows, keeps manual rows.
- **BR-DATA-08** When a row-1 value changes, ask "Also update <n> rows that used the old value '<value>'?" (default Yes) so rows 2+ keep varying only their intended field; rows varying more than one field get a gentle note. (D47)
- **BR-DATA-09** Saving a test keeps the test data fields in sync with the steps' {placeholders}: a new placeholder adds a text field (empty in every row; the first one creates test data with an empty row 1); a removed placeholder removes its field and values; renaming = remove + add. The editor says so before saving ("Test data: removes {email} and its values in <n> rows"). (D49)
- **BR-DATA-07** Saving test data (D44): add/remove a field or change row 1 (recorded row) → new version + script reset (reset warning shown); add/edit/delete rows 2+ or Suggest rows → new version, no script reset; toggling "Use" → no new version, no reset, saved at once. Other test data edits are a draft saved with "Save as vN+1 · Cancel".

## Visual comparison (BR-VISUAL)
- **BR-VISUAL-01** Project setting, default on: compares screenshots of script replays only.
- **BR-VISUAL-02** Comparison point: end of each step. Compared with the **previous replay of the same test, environment, browser and viewport**: the latest earlier one by run start, since the current script was recorded (D126; with QAI Cloud, by anyone in the team, 16-cloud). No previous replay → not compared. Every step with a screenshot and no comparison records why when the result is created (`ResultStep.notCompared`: AI run · no earlier replay · test excluded · comparison off); the screenshot viewer shows it, and "Reason not recorded" when absent (D88).
- **BR-VISUAL-03** A difference is a **flag**, never a failure. **Looks fine** dismisses a flag: stored with who and when, the change is kept, and dismissed flags are not counted; Undo restores it (D59). Undo is stored with who and when as well (`visual.reopened`, D130); both are kept and the newer applies.
- **BR-VISUAL-04** Per test: Exclude this test; ignore areas. An ignore area is drawn on a step's screenshot (stored as a share of the screenshot); until drawn it shows "Not drawn yet" and leaves nothing out (D45).
- **BR-VISUAL-05** Script reset (BR-SCRIPT-02) restarts visual history for that test.
- **BR-VISUAL-06** Pin a reference: [PARKED, low priority].

## Suites (BR-SUITE)
- **BR-SUITE-01** A suite has a name (unique in the project, case-insensitive) and an ID prefix (1–6 capital letters or digits starting with a letter, unique, not "T", which is for Not in a suite). Created with the Suite dialog (Suites header New suite, empty library, New / edit test › Suite › New suite…), from "Move to suite… › New suite…" or by Import; a suite may be empty. Edited (name + prefix) with the Suite dialog from the suite row menu (Edit suite). (D78) Changing the prefix keeps existing test IDs; new tests use the new prefix. (D43)
- **BR-SUITE-02** Only an empty suite can be deleted; otherwise: "Move or delete its tests first." (D43)

## Clone (BR-CLONE)
- **BR-CLONE-01** Copies: title, description, preconditions, steps, expected result, expected keywords, start page, browser preference, test data, linked knowledge. (Linked knowledge: assumption, confirm with product owner.)
- **BR-CLONE-02** Does not copy: script, results/history, visual history, overrides, known-issue marks. Copy starts at v1.
- **BR-CLONE-03** Copy is created in the same suite (or Not in a suite) with a new ID (BR-TEST-01) and the **same title**, and sorts by ID like any test (BR-LIST-01). After cloning, the copies are selected, scrolled to and highlighted. `TestCase.clonedFromId` records the original for information only (detail: "Source: Clone of <ID>"). Naming and moving are the user's choice; no suffixes, no dialog. (Changed: D41.)
- **BR-CLONE-04** Works for one test, a selection, or a whole suite (suite checkbox + Clone).

## Import (BR-IMPORT)
- **BR-IMPORT-01** CSV or Excel (first sheet only). A template is downloadable.
- **BR-IMPORT-02** Header matching is lenient: case-insensitive; spaces, hyphens and underscores are equivalent.
- **BR-IMPORT-03** Template columns (only `task_content` required):
  `task_id`, `title`, `description`, `category` (→ suite), `preconditions`, `task_content` (→ steps; numbered lines become steps), `expected_result`, `expected_keywords`, `base_url` (→ start page, optional), `browser_type` (comma list). Unknown columns are ignored and listed. [Legacy columns Copilot Mode, credentials, Skill, extension_path, llm_provider, model_name are NOT in the template: replaced by run dialog, Accounts, linked knowledge, project settings and run model.]
- **BR-IMPORT-04** Completely blank rows are removed.
- **BR-IMPORT-05** Category creates or reuses a suite (name compared case-insensitively); rows without category → Not in a suite. A new suite's ID prefix comes from its tests' IDs (LOG-01 → LOG), made unique and never "T" (D50).
- **BR-IMPORT-06** Rows whose test ID already exists: user chooses once for all: Update (new version; script reset per BR-SCRIPT-02) · Skip · Import as new (new IDs).
- **BR-IMPORT-07** No column mapping UI.
- **BR-IMPORT-08** Rows without steps (empty task_content) are skipped; a test ID used more than once in the file gives later rows new IDs. Both are listed in the file check. New tests keep their task_id when free, else get the suite prefix + next number (D50).
- **BR-IMPORT-09** Update (D50): a column missing from the file keeps the current value; a column present with an empty cell clears it (an empty category cell → Not in a suite; an empty title → the first step). The file check shows "<n> fields will be cleared".

## AI explore (BR-EXPLORE)
- **BR-EXPLORE-01** Chats belong to one project; the chat list shows only this project's chats.
- **BR-EXPLORE-02** One active AI turn per chat (Send waits until the AI replies). Leaving the chat or the workspace does not stop it; the chat shows a "Running" badge. Prototype: the turn is simulated and labelled as such (D66).
- **BR-EXPLORE-03** Every test case the AI produces is an **AI case**: a `TestCase` (source AI explore) that goes straight to the project's **Ready for Suites** tray (`location: 'tray'`). No approval in the chat and no Draft status. Each carries a validation status: **Not checked** (generated, not run) · **Checked** (ran and passed, including auto-fixed) · **Needs fixing** (the fix failed, or the site looks broken; possible bugs share this status for now). AI cases have the same fields as imported tests (title, preconditions, steps, expected result, expected keywords, start page, browser preference) and behave like an import. (D65; supersedes the Validated / Likely bug / Needs attention badges.)
- **BR-EXPLORE-04** Possible duplicates (similar to a library test) are resolved per case in the tray: **Keep both** · **Replace existing** · **Discard**; a case with an unresolved duplicate cannot be moved. Discard applies at once (see BR-EXPLORE-09). Replace existing updates the existing test when the case is moved, like an import Update (BR-IMPORT-06: new version; script reset per BR-SCRIPT-02). (D65)
- **BR-EXPLORE-05** **Move to Suites** (bulk, from the tray) is the only way into the library. Any validation status can be moved, but a case needs test steps (missing items are flagged with a warning icon and text, e.g. "Missing: steps"). Moved cases go to Suites › **Not in a suite** (also used for imports without a category), get a T- ID (BR-TEST-01) and the **New** badge (BR-TEST-04); who and when are stored; a toast offers **Undo**. The tester then moves them into suites (Move to suite…). A status only comes from a run, so moved cases start **Not run**. Moved **Needs fixing** cases show a **"Needs fixing" badge** (same pattern as New) in Suites and the test detail until the test's first real run: tooltip "AI explore could not make this test pass (the fix failed or the site looks broken). Not yet confirmed by a run." and a link "View in AI explore" that opens the chat at its cases card. It never counts as failed (pass rate, Overview, suite counts). Not checked and Checked cases get no badge. (Changed: D25 → D65.)
- **BR-EXPLORE-06** Checked cases keep their generated script, so their first run can replay; Not checked and Needs fixing cases have none (first run uses AI). [DEV-CONFIRM script format]
- **BR-EXPLORE-07** The **library** is the tests with `location: 'suites'`. Every Suites list, filter, run picker, run scope ("All tests"), count and Overview card uses the library only (one data-layer function, `listLibraryTests`); tray and discarded tests never appear there. Test IDs are unique among library tests and assigned when a case moves; duplicate detection compares with library tests. (D65)
- **BR-EXPLORE-09** **Discard** is available for every AI case in the tray, single (row) or bulk (selection), not only duplicates: the record is kept (`location: 'discarded'`, who and when stored), a toast offers **Undo**, and the chat shows "Discarded". The tray's **Show discarded** filter lists discarded cases with **Restore to tray** (back to `location: 'tray'`, keeping their validation status). Discarded cases never count or appear in the library (BR-EXPLORE-07). (D65)
- **BR-EXPLORE-08** In the tray, small fields (title, expected result, expected keywords, start page, browser preference) are edited inline and create no version (version 1 starts when the test enters the library); steps and preconditions are changed through the chat ("Open in chat"). The tray modal never opens a second modal; selections persist after closing; closing with a selection asks first, inline. (D65)

## AI providers (BR-PROVIDER)
- **BR-PROVIDER-01** Secrets (API keys, access keys, TypeSafe key) are write-only: the UI never reads them back, and a partial secret is never saved (both AWS access keys together or neither). Editing with empty secret fields keeps the saved ones. (D32)
- **BR-PROVIDER-02** Any AI provider can be removed, the last one too (D120, replacing D33's "never the last"). With none, QAI works for manual testing; Run with AI and AI explore ask for a provider, and Welcome is not shown again (as after Skip for now).
- **BR-PROVIDER-03** Removing a provider: projects whose default model only that provider offers switch to the default model of the first remaining provider; the confirmation lists them and the user is told afterwards. (D33) With no provider left every project has no default model until one is added; the first provider added sets it. (D120)

## People (BR-PEOPLE, D118)
- **BR-PEOPLE-01** One person, one name. Each computer has a **profile** (created at first launch from the computer's user name). Every record of a person's action stores who (`byId`) next to the name at the time (`by`): overrides, Known issue marks and their history, Looks fine, manual results (`recordedBy`), moves and discards of AI cases. Screens show the person's **current** name when they know the person, else the stored name. Records are never rewritten (rule 10); only the shown name is looked up.
- **BR-PEOPLE-02** Global settings › Account › Your name: required, at most 60 characters. Reset settings keeps the profile; a factory reset starts a new one.

## Updates (BR-UPDATE, D122)
- **BR-UPDATE-01** Versions compare part by part as numbers ("3.10.0" is newer than "3.9.2").
- **BR-UPDATE-02** Project exports and backups carry a file format number and the QAI version that made them. A file in a newer format than this QAI reads is refused whole: "This project file is from a newer QAI (3.4.0). Update QAI to import it." Nothing is half-imported. A file without a number is format 1. The format number is raised only when a file's shape changes.
- **BR-UPDATE-03** Updates download in the background; QAI installs one when the person chooses Restart to update, never while an AI run is running on this computer ("Run #14 is running. Restart QAI to update when it finishes."). A manual run is saved as you go, so it doesn't block.

## Secrets (BR-SECRET, D127)
- **BR-SECRET-01** An account's password is never written down by QAI: not in a recorded script, a result (actions, raw log lines, AI thoughts, live narration), a bug report, or anything synced. Where it was typed, records say which account it was: "Typed the password of Admin · Admin portal" (raw: `input_text(index=7, text=<password: Admin · Admin portal>)`). A replay fills it in from this computer's password store at the moment of typing; a missing one is caught by the pre-flight check. The one exception is a project export with "Include account passwords" ticked (D37).
- **BR-SECRET-02** In an AI run the model sees a placeholder for the password, never the value; the agent puts the value into the field on the computer (browser-use's `sensitive_data` works this way). Screenshots rely on the site masking password fields; a site that shows a password in plain text shows it in the screenshot too.
- **BR-SECRET-03** Test data values are shared test content (they travel with the test). Real secrets belong in Environments › Accounts, never in test data.

## Keeping data (BR-KEEP, D123)
- **BR-KEEP-01** Nothing is removed automatically. Runs, results, decisions and library history are frozen records (rule 10) and stay; every run's screenshots stay on the computer that ran it, in local and connected projects alike. Global settings › Data on this computer shows the space screenshots use. Limits on how long data is kept are parked (09) for when QAI scales up.

## Projects (BR-PROJECT)
- **BR-PROJECT-01** Project names are unique on this computer, compared case-insensitively and ignoring surrounding spaces. Create and rename block a taken name inline. On import, a different project whose name is taken is added as "<name> (2)". (D35)
- **BR-PROJECT-02** Importing a project that is already on this computer (same project): Replace it (runs and changes made here since the export are lost) · Import as a copy ("<name> (copy)", "(copy 2)"…, new IDs) · Cancel. (D34)

## Results actions (BR-ACTION)
- **BR-ACTION-01** Override: single result only; new status Passed/Failed; reason (required) and **proof: a file, a link, or both** (at least one, D99); a link must be a full web address (http/https). The file is kept with the override (an image is scaled down; in the prototype another file is kept whole up to 300 KB, else only its name, type and size). The result shows an **Overridden** chip and an **override card** in one format for every case (D100): header (status, who, when), AI verdict line, reason, one proof row per item (same shape for image, file, file not stored, link), then the newer-result note and Earlier overrides when they apply. An image proof opens next to what the AI saw at the failed step; a link opens in the browser; overrides saved before D99 kept only the file's name ("Not stored"). Overriding again adds to the history; the newest applies (D62). When the test has a newer result (BR-STATUS-01) the dialog and the card say "A newer result exists (…). This override changes only this run, not the test's status." Second-person approval: PARKED.
- **BR-ACTION-02** Known issue (D116): only in Run results: result detail › ⋯ › Mark known issue / Update known issue / Remove known issue, or select results and use the bulk bar (only failed and couldn't-complete results are marked; a message says how many were left out). Optional note and ticket reference; stored with who and when, and every change kept in the result's history (CLAUDE.md rule 10). Not on Suites: Suites shows the test's mark read-only from its latest result (BR-STATUS-06).
- **BR-ACTION-03** Bug report: generated per result (title, environment, browser, run, steps to reproduce in plain language, expected, actual, screenshot), editable, Copy; the screenshot is the failing step's, else the last one before it, and the earlier ones are offered, not included; each screenshot is copied or saved on its own (D90); bulk = one report per result. Only **Failed** results have a report; Visual compare › Mark as bug reports a visual change for any status; in bulk, other results are skipped with a message (D63).
- **BR-ACTION-04** Re-run / Re-run with model: open the run dialog prefilled with the selection, the run's environment, and the run's model (or the chosen model) (D60). Deleted tests are left out.

## Lists and filters (BR-LIST)
- **BR-LIST-01** Suites: tree by suite (alphabetical by suite name), "Not in a suite" last; within a suite by test ID. Filters: search (ID/title), latest status.
- **BR-LIST-02** Suites selection: suite checkbox selects its visible tests; when ≥1 test selected, show Move to suite… · Clone · Run N selected.
- **BR-LIST-03** Run results: flat list sorted Failed → Couldn't complete → Passed → Not run, then by ID. Filters: status (the summary buttons), reason (options depend on status, grouped by status when All, each with its count given the other filters; disabled with "None for <status>" for Passed and Not run, D87), mode (AI / Script / Data rows), search, Worth a look [PROPOSAL].
- **BR-LIST-04** Run results bulk bar appears only when ≥1 selected; "Select all shown" respects filters.
- **BR-LIST-05** All list/detail screens have a draggable split (min list 280 px, min detail 420 px; keyboard ←/→ on the handle).

## Worth a look (BR-WORTH) [PROPOSAL]
Flag when any: passed using ≥ 90% of max AI steps; agent and judge disagree; low confidence verdict; Needs confirmation; Script re-recorded. Shown as a small sparkle mark in lists and one line with the reason in detail (D121).

## Environments (BR-ENV)
- **BR-ENV-01** Environment differences are handled by **separate test cases** (clone), not variants.
- **BR-ENV-02** Platform URL resolves from the run's environment; a platform with no URL for that environment → affected tests are Not run with note "No URL for <environment>".
- **BR-ENV-03** Accounts are resolved by role + platform + environment, so that combination is unique per project.
- **BR-ENV-04** A run stores a snapshot of its environment when it starts: the environment name and every platform's URL in it. Run history shows the snapshot even if the environment is later renamed or deleted, or a URL changes. (D36)
