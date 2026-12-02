# Screens · Project overview and settings

## 1.4 Project overview
**Purpose** Daily starting point: what needs attention.
**Content (top to bottom)**
1. Header: project name; facts with icons "<n> platforms" · "Environments: <names>"; buttons Import · New test · **Run…** (primary, last, D80).
2. **Interrupted run banner** (only if a run is Interrupted/Paused): "Run #13 was interrupted at test 34 of 83 · All tests · UAT" + second line with the pause reason ("stopped when QAI closed") → **Resume** (→ 5.3) · **Stop run** (same as Stop, BR-RUN-15 / D55, after a confirmation: Completed, "Stopped at 34/83", remaining tests Not run and re-runnable; the banner disappears; D67).
3. Three cards, each with an icon tile and its label (D80; Needs attention in the warning tone when there is something to look at) (library tests only, BR-EXPLORE-07): **New from AI explore** ("<n> tests not in a suite" → Organise in Suites, which opens Suites with Not in a suite expanded; hidden if 0) · **Last completed run** (newest Completed run, a stopped one included with "Stopped at x/y"; number, date, passed/failed/couldn't complete chips) · **Needs attention** (failed + couldn't complete count; [PROPOSAL] worth-a-look count) → Open run.
4. **Charts** (D77), side by side, both from the **latest status of each library test** (the Suites table's counts), titled with "Latest result of each test":
   - **Pass rate**: donut. The ring shows Passed, Failed and Couldn't complete (clockwise from the top: couldn't complete, failed, passed); the figure in the middle is the pass rate with two decimals ("86.25%", BR-STATUS-02, so couldn't complete never lowers it; "–" when nothing passed or failed). Legend with counts under it, plus "Not run (not in the chart) <n>" and the note "Pass rate = passed ÷ (passed + failed)". Nothing run yet: grey ring.
   - **Status by suite**: one horizontal stacked bar per Suites-table row (same order), segments Passed · Failed · Couldn't complete, one shared scale; the bar's end shows the count drawn and "· <n> not run" when some tests have no result; a suite with no results shows "Not run yet". Legend above.
   - Hover shows a tooltip per segment ("04 About Us · Passed: 6 of 7 tests"). Colour is never the only signal: legends with text, and a text version of each chart for screen readers. Chart colours: `--chart-*` tokens (08).
5. Suites table (13 px): Suite (folder icon) · Tests · Latest status (compact, D80: mini bar + ✓ n ✕ n ! n ○ n) · Last run (the newest run that ran any of its tests) · Run button. Suites alphabetically, then Not in a suite when it has tests.
6. Recent runs table (newest 3) + All runs →: Run · Scope · Environment · State (chip with icon) · Cost (right-aligned, "so far" while not completed).
**Not included** Timeline and trend charts across runs [PARKED as Overview metrics]. Footer note: "Trends across runs are not part of this version."
**States** New project empty state with four entry actions: Import tests · Write a test · Explore with AI · Set up environments (2.4, D72).

## 2.2 Project settings
**Connected project** (D104): a line under the title, "Shared settings reach your team with the next Sync. The others stay on this computer, so each person can fit their own machine and AI key.", and a chip on each section: **Shared with your team** (Visual comparison; Run defaults › Max AI steps per test and Max actions per step) or **This computer only** (General, AI, Browser; Run defaults › Headless, Parallel, Workers).
**Saving** (as D32) Toggles and choices save at once with "Saved" (visual comparison, headless, parallel, default model, extension folder). Typed values use Save / Cancel (project name, run default numbers).
**Sections**
1. General: Project name (unique, BR-PROJECT-01, shown inline).
2. AI: Default model (overridable per run). A model no provider offers any more stays visible, marked "not offered by your AI providers". With no AI provider (D113, D120): "Default model: none yet. Add an AI provider in Global settings to run with AI; you can test manually now." instead of the select; the first provider added sets it.
3. Browser: Browser extension folder (optional; needs chrome/firefox/safari sub-folders). A folder missing one of them is refused with the missing names. Remove clears it.
4. **Visual comparison**: checkbox "Compare screenshots with the previous run for all tests" (default on). Help: "Script replays only. Individual tests can be excluded in their Visual check tab. Changes are flagged, never failed."
5. Run defaults (advanced): Headless · Parallel + workers (default 2, **1–8**; disabled while Parallel is off) · Max AI steps per test (default 40, **1–500**; above 100 the warning "Higher values increase AI cost per test", not blocking) · Max actions per step (default 10, **1–50**). Pre-fill the run dialog's Advanced section (BR-RUN-12, D38).
6. (D95: the Cloud section moved to Projects › ⋯ › Connect to cloud… / Disconnect from cloud….)
7. Data: Export project (includes suites, tests, scripts, knowledge, runs, AI chats) · Delete project (typed-name confirmation, then Projects).
   **Export dialog** (D37): checkbox "Include account passwords" (default on). When on, warning: "The file will contain passwords in readable form. Share it only with trusted colleagues." When off, accounts are exported without passwords and the recipient adds them in Environments (D72). Same dialog from Projects › Export.
