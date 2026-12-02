# Screens · Runs (running)

## 5.1 Run dialog (modal)
**Opened from** Suites selection / test Run / suite Run (Overview) / result Re-run / bulk Re-run with model / Edit test "Save and re-run".
**Content**
0. D113: **Run with AI | Test manually** (segmented, full width; default Run with AI; Test manually when no AI provider exists; a Re-run keeps its run's type). **Test manually** shows only: Scope · Environment · **Tested on** (required, "Browser, and device if any", last value suggested) · "<n> tests to test" list with one line of help. Its button is **Start testing**, which opens 5.5. Run with AI without a provider shows a note linking Global settings and cannot start.
1. Scope: "Suite: 09 Contact Us · 4 tests" (or "<n> selected tests"; "All tests · <n>" from New run with no selection, including tests not in a suite, D56) + Change selection (closes the dialog, goes to Suites).
2. Environment (select, project environments) · AI model (project default + others; preselected when "Re-run with model…").
3. Browsers for script replays: Chrome / Firefox / Safari (WebKit) checkboxes (default Chrome); note "AI runs always use Chrome. A test with a browser preference replays only in the browsers it allows." (BR-RUN-13, D53)
4. Visual comparison line: "Visual comparison: on · <n> replays compared with their previous run · <k> tests excluded" + link to Project settings (or "off").
5. **How each test will run** table: Test · Mode (AI run / Script replay / Data rows, or Not run) · Why ("Valid script from run #9", "No script yet", "Edited after last run (v3), script reset", "Last AI run failed, so no valid script", "Force AI is on", "No allowed browser selected (test allows Chrome, Safari)") · Browsers (only when a test's browsers differ from the selection). Checkbox **Force AI for all** (updates the table). "No test can run with these browsers." disables Start run.
6. Advanced (collapsed): headless, parallel + workers, max AI steps, max actions per step (prefilled from Project settings › Run defaults, same limits, BR-RUN-12); browser extension shown read-only from Project settings.
7. Pre-flight check result area [DEV-CONFIRM]: list of checks with pass/warn/block, shown after Start run (D57).
**Actions** Cancel · Start run (primary); after a warning: **Start anyway**. Starting opens 5.2 Live run.
**States** Loading ("Preparing the run…"), error with Retry.
**Not included** Cost or time estimate. [DECIDED]

## 5.2 Live run
**Layout** Header: breadcrumb "Runs › Run #14" (the top bar breadcrumb, D31), title "Running · <scope> · <environment>", Pause · Stop. Progress card: "Test 3 of 4 · 2 passed · 0 failed", elapsed, **cost so far**, progress bar.
Three areas: Queue (each test: state chip Passed/Failed/Running/Queued + mode) · Live screenshot (refreshed per step; caption URL + browser) · **Narration panel**: Now running (ID + title) · Step k of n (step text) · Doing (current action in plain language) · Why (one line) · Checks so far (passed / waiting) · "AI steps used x of max" (script replays: "Script replay: no AI steps") · **Skip test** (BR-RUN-14; no Stop test, D54) · expandable Full AI reasoning.
**Stop** asks for confirmation, then the run ends as "Stopped at x/y" (BR-RUN-15, D55). Pause → 5.3.
**In-browser panel**: when headless is off and the panel can attach, the same narration also appears beside the test browser; otherwise only in-app. [DEV-CONFIRM]
**User may leave** the screen; the run continues; Runs list shows progress.

## 5.3 Paused / interrupted run
Banner variants (amber): "Interrupted at test 34 of 83 — QAI closed while the run was in progress. Progress up to test 34 is saved." → **Resume from test 35** · Stop run. Proposed variants [DEV-CONFIRM]: "AI provider unavailable — retrying automatically, then waits for you"; "UAT website not responding for 5 tests in a row"; "Blocked before start: API key rejected (pre-flight)".
Banner actions: Stop run (confirmation, D55) · **Resume from test <n>** (primary, last, D80). User pause: "Paused at test 3 of 4 — You paused this run. Progress up to test 3 is saved."
Progress card: "<done> of <total> · passed · failed · <n> not run" + cost so far. Note: "Tests that never ran show as Not run, never as Failed, and do not count in the pass rate."

## 5.5 Manual testing (D113, BR-MANUAL)
**Route** the run route while a manual run is in progress (`/p/:projectId/runs/:runId`).
**Header** "Run #n · Testing manually"; "<scope> · <environment> · Tested on <x> · Started <when>"; "k of n tests tested · passed · failed · couldn't complete" · **Finish run** (primary once every test has a result; confirmation when some have none: they show as Not run) · "You can leave and come back; the run stays in progress."
**Left** the run's tests: status icon and "Passed" / "Failed" … or an empty circle and "Not tested yet"; the selected one highlighted.
**Right** the selected test: suite, "<ID> <title>", chips (version, Known issue when marked, "Saved as <status>: you can change it until you finish the run"). **Where · <environment>**: each platform's address (opens in a new tab) and the accounts for that environment (role, platform, username with Copy, password behind Show, then Copy; "Not set" without one). **Steps**: preconditions, start page, numbered steps each with optional ✓ / ✕ toggles (pressing again clears), Expected (and keywords). **Test data rows** (when the test has rows): values, expected, optional ✓ / ✕. **Result**: Status radios Passed · Failed · Couldn't complete; for Failed / Couldn't complete a Reason select (BR-MANUAL-04) and **Found** ("What actually happened", required); Evidence (optional: Add screenshots or files, each with Remove); Note (optional); **Save and next** (primary).
**States** loading, error with Retry; a test deleted from the library: "This test is no longer in the library, so it can't be tested. It will show as Not run."

## 5.4 Runs list
Header "Runs" + subtitle "Every execution, with the exact test versions it used." (+ "Teammates' runs arrive when you sync." on a connected project, D98) + New run (All tests, D56). D98: a **Ran by** filter (Everyone · You · each person, with counts) when a teammate's run is listed. Table: Run (link: "#12", or in a connected project "ST-12" / "AR-3" with the person's run code, D105) · Ran by (You / the person) · **QAI Cloud** (connected project, D101: Uploading screenshots · Waiting to upload; Uploaded, the normal case, shows only in the run's header, D121; teammates' runs "–") · Started ("Today 10:02", "Yesterday 16:40", "16 Oct") · Scope ("All tests · 83", "09 Contact Us · 4 tests", "CNT-04 only") · Environment (run snapshot, D36) · **Duration** ("45s", "2m 54s", "1h 05m") · State with icon (chips for Running x/y · Paused · Interrupted at x/y; Completed and Stopped at x/y as muted text, D121) · Results (compact, D80: mini proportion bar + ✓ n ✕ n ! n, computed from results; the full sentence is the accessible text) · Cost (right-aligned) · action (Watch / Resume / Open →, xs). 13 px rows. Running rows update live. D113: a manual run shows "Manual" (hand icon) under its run name, the state **In progress x/y** (hand icon, no spinner), cost "–" and the action **Continue**; it uploads like any run (D101). Layout (D113 follow-up): the Run cell shows the run name with its start time (and "· Manual") underneath; the Scope cell shows the environment and duration underneath; the State cell shows the QAI Cloud upload state underneath (connected projects, this computer's runs), so the table fits a normal window without cutting off Cost and the action.
**States** Empty: "No runs yet" + "Select tests in Suites to run them" + Go to Suites · Loading · Error with Retry.
