# 02 · Glossary

Use these terms exactly, in code and UI. One term = one meaning.

| Term | Definition | Notes |
|---|---|---|
| **Restart to update** | Installs a QAI update that has downloaded in the background; the person chooses when. | Global settings › About QAI (D122). Never during an AI run. |
| **Audit log** | QAI Cloud's record of who did what in the workspace (people, roles, projects, settings, syncs, sign-ins). | QAI Cloud › Audit log, Workspace admins only (D128). Content changes are in Sync history. |
| **Profile** | The person using QAI on this computer: their name, shown on the runs, results and marks they make. | Global settings › Account. One person, one name (D118). |
| **Sign in** / **Sign out** | Signing in to QAI Cloud with the company account (in the browser). Needed only to sync; sign out keeps every project on the computer. | Top bar account menu, Global settings › Account. "Sign in again" when the company ended the session (D119). Not "log in". |
| **Project** | One client system under test (may contain several platforms). Top-level container for everything below. | Created by the user. Exported/imported for handover. |
| **Platform** | One application inside a project, e.g. "Customer website", "Admin portal". | Defined in **Environments** (2.4) with a URL per environment. Called "App" before D73. |
| **Environment** | A named deployment of the project's platforms, e.g. Dev, UAT, Prod. **Names and number are user-defined per project.** | Each Platform has a URL per Environment (may be empty). A run uses exactly one environment. |
| **Account** | Login for a role in a platform and environment (role, platform, environment, username, password). | Tests refer to roles in plain language ("log in to Admin portal as Admin"); the AI resolves URL + account for the run's environment. |
| **Knowledge item** | Anything the AI may read: Document (FRS, user stories…) or Skill (instructions, codebase, reference file). Has a **scope**: project, suite or test. | Edited on the **Knowledge** screen (2.1). Platforms, environments and accounts are on the **Environments** screen (2.4, D72). |
| **Suite** | A group of test cases, normally one module or function area (e.g. "09 Contact Us"). The test library. | NOT a result grouping. A test belongs to at most one suite. |
| **Not in a suite** | The place in the Suites list for test cases without a suite (moved from Ready for Suites, or imported without a category). | Tests here are normal, runnable tests. |
| **Test case** (test) | One check: ID, title, preconditions, steps, expected result, optional expected keywords, optional test data, linked knowledge. Has a **version** number. | The central object. |
| **Step** | One numbered line of a test case's steps, written by the user (or derived by AI). Shown in results as an **intent step**. | |
| **Action** | A low-level browser action performed during a step (click, type…). Shown under its step. | |
| **Test data** | A table of **fields** ({placeholders} used in steps) and **rows** of values, each row with an expected outcome. | Row 1 = recorded row. |
| **Script** | The recorded, replayable automation of a test case, produced by a passing AI run. Invisible plumbing for most users. | Reset when the test's steps/preconditions/expected/test data change. |
| **AI run** | A test execution performed by the AI agent (always in Chrome). Records a script if it passes. | Mode label: "AI". |
| **Script replay** | A test execution that replays the recorded script, no AI. Any selected browser. | Mode label: "Script". |
| **Data rows** | Execution of a test once per test-data row (row 1 by AI if no script, others replayed). | Mode label: "Data rows". |
| **Manual run** | A run in which a person tests each test and records its result (Test manually in the run dialog). In progress until Finish run. | Mode label of its results: "Manual". D113, BR-MANUAL. |
| **Tested on** | What the tester used in a manual run: browser, and device if any (free text). | Shown instead of browsers. |
| **Tester's verdict** | The status a tester recorded in a manual run, with who and when. Shown where an AI result shows the **AI verdict**. | An override keeps it, like the AI verdict. |
| **Run** | One execution of a selection of test cases, in one environment, with chosen browsers and model. Numbered (#12); in a connected project named with the person's **run code** ("Run ST-12", D105). | States: Running, Paused, Interrupted, Completed. |
| **Run code** | A person's short prefix for run names in connected projects (their initials: ST, AR; ST2 when taken). Shown in QAI Cloud › Users (D105). | |
| **Result** | The outcome of one test case in one run. Has a status, optional failure reason, evidence, cost. | Multi-browser and data rows roll up into one result. |
| **Status** | Passed · Failed · Couldn't complete · Not run. | See BR-STATUS. |
| **Failure reason** | Why a result failed or couldn't complete. Set by the system; in a manual run, by the tester (D113). | See BR-REASON. Users cannot edit it afterwards. |
| **Override** | A user's manual change of a result's status, with a mandatory reason and proof (a file, a link, or both, D99). The AI verdict is kept. | Shown as "Overridden" with an override card. |
| **Result decision** | A person's decision on a result: an **Override** (only the person who ran it, D117), **Looks fine** (and its Undo) on a visual change, or a **Known issue** mark (both shared triage: anyone who runs tests, on any result, D116, D117). Stored with who and when; follows its result to every computer and QAI Cloud (BR-SYNC-19). | Never changes the evidence. To change a teammate's result, re-run the test. |
| **Known issue** | A mark on a failed or couldn't-complete result: it fails for a known, reported reason (note, ticket). Marked in Run results; the next failures of the test keep it until a run passes. A test is a known issue while its latest result is (D116). | Still runs and is recorded; status unchanged. Not the same as *mute* (Allure TestOps: failures not counted), *flaky* (Cypress Cloud: passes and fails on the same code) or *mask* (visual tools; ours is **Ignore area**). |
| **Visual comparison** | Project-level option: script replays compare screenshots at the end of each step with the **previous run** of the same test. Differences are **flagged, never failed**. | Per-test exclusion; ignore areas. |
| **Ignore area** | A region of a step's screenshot excluded from visual comparison (rotating banners, counters). | Per test. |
| **AI explore** | The workspace where the user chats with the AI to explore a platform or plan from documents; the AI writes **AI cases**. | Chats belong to a project. |
| **AI case** | A test case written by AI explore. Same fields as an imported test. Starts in **Ready for Suites**; becomes a normal library test when moved. | No approval in the chat, no Draft status (D65). |
| **Ready for Suites** | The project-level tray where AI cases from all chats wait until the tester moves them into Suites ("Not in a suite"). | Opened from "Ready for Suites (n)" in AI explore. |
| **Validation status** | How far AI explore got with an AI case: **Not checked** (generated, not run) · **Checked** (ran and passed, including auto-fixed) · **Needs fixing** (the fix failed, or the site looks broken; possible bugs share this status for now). | Not a run status: a test's status still comes only from runs. |
| **Library** | The tests in Suites (all suites + Not in a suite). AI cases in Ready for Suites or discarded are not part of it. | Suites, runs and counts use the library only. |
| **Pre-flight check** | Quick checks after Start run and before tests execute (key, site, browser). | [DEV-CONFIRM] |
| **Worth a look** | A flag on results whose verdict may be wrong (e.g. passed using almost all AI steps). | [PROPOSAL] |
| **Clone** | Copy test case(s): template fields + test data only. | See BR-CLONE. |
| **QAI Cloud** | The website for creating cloud projects, members and oversight: dashboard and read-only suites, environments, knowledge and Sync history. QAs work in QAI Desktop. | D91, D95, `16-cloud.md`. "QAI Desktop" = the installed app. |
| **Dashboard** | A cloud project's overview in QAI Cloud for team leads and management (the project's first tab). Computed from what the team synced. | D93, D94, BR-DASH. Not the desktop **Overview**, which stays local. No cross-project dashboard. |
| **Stale** | A test whose latest result is more than 14 days old. It keeps its status. "Not tested in 14 days" (dashboard tile) adds the tests that never ran. | BR-DASH-04. |
| **Cloud project** | A project in QAI Cloud. A local project is **connected** to at most one cloud project. | Created in QAI Cloud by those the workspace setting allows (Members and Workspace admins by default), or from QAI Desktop from a local project (D110). |
| **Sync** | One action per connected project (QAI Desktop › Projects): get the team's changes and send yours, for test cases, suites, environments, knowledge, scripts and shared settings; teammates' finished runs come down with it. Always reviewed first (**sync review**); items to send can be held back (D114). Manual. Results and result decisions upload by themselves (D101). | D95, BR-SYNC-04..06. Not "Pull" / "Push" (retired). |
| **Sync #n** | One sync that sent something, numbered per project, with who, when and an optional note. | BR-SYNC-05. Not "revision" (retired); test cases keep versions (v3). |
| **Sync history** | Every Sync #n of a project with what it changed; Bring this version back (QAI Desktop). | BR-SYNC-16. |
| **Conflict** | You and a teammate changed the same item (a suite, environment, platform, account or knowledge item). Resolved per item in the sync review: Keep mine or Take cloud. | BR-SYNC-13. |
| **Member** / **Role** | A person in a cloud project, with the role **Admin**, **Editor**, **Tester** or **Viewer** (D106). Editor changes the library; Tester runs, reviews and decides on results but cannot change the library. | BR-SYNC-15. |
| **Workspace role** | What someone is in the whole workspace: **Workspace admin** (manages users, creates cloud projects, sees every project), **Workspace viewer** (sees every project read-only, for management) or **Member** (sees only the projects they are in). | BR-SYNC-15, D97. A workspace role alone never syncs. |

## Badges, chips and status lines (what each one means)

Every short label the UI shows next to a test, result, run, project or setting, what it means and when it appears. Status
never relies on colour alone: each status has its own icon shape (✓ circle, ✕ circle, ! triangle, empty ring).

**Results and tests**

| Label | Where | Means / appears when | Rule |
|---|---|---|---|
| Passed · Failed · Couldn't complete · Not run | Everywhere a result or test status shows | The four statuses. Couldn't complete = QAI could not finish (blocked, environment down, service problem), not a product failure | BR-STATUS-01 |
| Product bug · Needs confirmation · Test data problem · Test case unclear | Failed results | Why it failed (one reason per failed result) | BR-REASON-01 |
| Blocked · Environment down · QAI or AI service · AI couldn't finish | Couldn't-complete results | Why it couldn't complete | BR-REASON-02 |
| AI · Script · Data rows · Manual | Result rows, run dialog, history | How the test ran: an AI run, a script replay, a replay per data row, or a person testing by hand | Glossary Mode, D113 |
| Overridden | Result rows, history, dashboard | A person changed the outcome (with reason and proof); the AI's verdict stays visible | BR-ACTION-01, D99 |
| Not the latest result | Override card | A newer result of the test exists, so this override no longer sets the test's status | D100, screens/07 |
| Known issue (· ticket) | Run results, Suites (read-only), dashboard, manual testing | The latest result's failure is a known, reported problem; carried to the next failure until a run passes | BR-ACTION-02, BR-STATUS-06, D116 |
| Worth a look (sparkle mark) · Proposal | Result rows, result detail, filter | QAI suggests a person checks this result (e.g. low confidence, script re-recorded); the filter is a proposal | BR-WORTH [PROPOSAL], D121 |
| Low confidence | Result detail | The AI was unsure of its verdict | BR-REASON-06 [PROPOSAL] |
| Script re-recorded | Result detail | A replay couldn't find an element, so QAI re-ran with AI and recorded a new script | BR-RUN-07 [DEV-CONFIRM] |
| AI-derived | Steps and evidence | The test was one paragraph, so the AI split it into steps for the result | D58, screens/07 |
| Looks fine · <who> · <date> | Visual comparison | A person dismissed a visual change; the change is kept | BR-VISUAL-03, D117 |
| <n> areas changed since the previous run · No change since the previous run | Visual comparison | Result of comparing with the previous replay (team-wide on QAI Cloud) | BR-VISUAL-02, D126 |
| Not recorded | Any evidence slot | That piece of evidence wasn't written when the result was created | CLAUDE.md rule 10 |
| v<n> · old version · Ran v1 · now v2 | Test detail, history, dashboard | The test's version; a result that ran on an older version than the test has now | BR-VERSION-01 |
| New | Suites tree | A test just moved in from Ready for Suites; cleared when opened (personal) | BR-TEST-04 |
| Not checked · Checked · Needs fixing | AI explore, Ready for Suites, Suites | How far AI explore validated an AI case | Glossary Validation status |
| Similar to <test> | Ready for Suites | The case may duplicate a library test | BR-EXPLORE-04 |
| Suggested | Test data rows | A row the AI proposed (Suggest rows) | BR-DATA-06 |
| Script: recorded · none yet · reset after edit · none (last AI run failed) | Test detail | Whether the test has a replayable script | BR-SCRIPT-01/02 |
| Source: CSV import · Written · AI explore · Clone of <ID> | Test detail | Where the test came from | D41, screens/04 |

**Runs**

| Label | Where | Means / appears when | Rule |
|---|---|---|---|
| Running x/y · In progress x/y · Paused · Interrupted at x/y | Runs, Overview, Projects | Runs that need someone, as chips; In progress = a manual run a person is testing | D55, D113, D121 |
| Completed · Stopped at x/y | Runs | Ended runs, as quiet text (not chips) | D55, D121 |
| Queued · Running | Live run queue | A test waiting / running now in the run | 5.2 |
| Uploading screenshots · Waiting to upload | Runs (QAI Cloud) | This computer's run hasn't fully reached QAI Cloud yet; Uploaded shows only in the run's header | D101, D121 |
| All passed | Projects › Needs attention | The last completed run had no failures | 1.2 |

**QAI Cloud and sync** (cloud branch)

| Label | Where | Means / appears when | Rule |
|---|---|---|---|
| Up to date · ↑ n to send · ↓ n to get · n conflicts | Projects sync line, top-bar chip | What the next Sync would do | BR-SYNC-02, D114 |
| Sign in to sync · Sign in again to sync | Projects | Not signed in, or the company ended the session; local work goes on | BR-SYNC-23, D119 |
| No access to this cloud project | Projects | You were removed from the project; the local copy stays | D119 |
| Update QAI to sync | Projects | This QAI is older than QAI Cloud accepts; Restart to update | BR-UPDATE-04, D122 |
| Shared with your team · This computer only | Project settings | Whether a setting syncs to the team or stays on this computer | D104 |
| Admin · Editor · Tester · Viewer | Members, project cards | Project roles | BR-SYNC-15, D106 |
| Workspace admin · Workspace viewer · Member | Users | Workspace roles | BR-SYNC-15, D97 |
| Read-only | QAI Cloud pages | QAI Cloud shows, never edits; work happens in QAI Desktop | D92 |
| Stale | Dashboard | The test's latest result is older than 14 days (still counts) | BR-DASH-04 |
| Added · Changed · Removed | Sync review, Sync history | What a Sync does to an item | BR-SYNC-06 |

**Prototype markers** (removed with the fake data): Prototype only (dashed box in Global settings), Simulated (prototype)
(AI explore), the dashed Prototype menu (cloud branch), Later · low priority (parked Pin a reference, BR-VISUAL-06).

## Badges, chips and status lines (what each one means)

Every short label the UI shows next to a test, result, run, project or setting, what it means and when it appears. Status
never relies on colour alone: each status has its own icon shape (✓ circle, ✕ circle, ! triangle, empty ring).

**Results and tests**

| Label | Where | Means / appears when | Rule |
|---|---|---|---|
| Passed · Failed · Couldn't complete · Not run | Everywhere a result or test status shows | The four statuses. Couldn't complete = QAI could not finish (blocked, environment down, service problem), not a product failure | BR-STATUS-01 |
| Product bug · Needs confirmation · Test data problem · Test case unclear | Failed results | Why it failed (one reason per failed result) | BR-REASON-01 |
| Blocked · Environment down · QAI or AI service · AI couldn't finish | Couldn't-complete results | Why it couldn't complete | BR-REASON-02 |
| AI · Script · Data rows · Manual | Result rows, run dialog, history | How the test ran: an AI run, a script replay, a replay per data row, or a person testing by hand | Glossary Mode, D113 |
| Overridden | Result rows, history, dashboard | A person changed the outcome (with reason and proof); the AI's verdict stays visible | BR-ACTION-01, D99 |
| Not the latest result | Override card | A newer result of the test exists, so this override no longer sets the test's status | D100, screens/07 |
| Known issue (· ticket) | Run results, Suites (read-only), dashboard, manual testing | The latest result's failure is a known, reported problem; carried to the next failure until a run passes | BR-ACTION-02, BR-STATUS-06, D116 |
| Worth a look (sparkle mark) · Proposal | Result rows, result detail, filter | QAI suggests a person checks this result (e.g. low confidence, script re-recorded); the filter is a proposal | BR-WORTH [PROPOSAL], D121 |
| Low confidence | Result detail | The AI was unsure of its verdict | BR-REASON-06 [PROPOSAL] |
| Script re-recorded | Result detail | A replay couldn't find an element, so QAI re-ran with AI and recorded a new script | BR-RUN-07 [DEV-CONFIRM] |
| AI-derived | Steps and evidence | The test was one paragraph, so the AI split it into steps for the result | D58, screens/07 |
| Looks fine · <who> · <date> | Visual comparison | A person dismissed a visual change; the change is kept | BR-VISUAL-03, D117 |
| <n> areas changed since the previous run · No change since the previous run | Visual comparison | Result of comparing with the previous replay (team-wide on QAI Cloud) | BR-VISUAL-02, D126 |
| Not recorded | Any evidence slot | That piece of evidence wasn't written when the result was created | CLAUDE.md rule 10 |
| v<n> · old version · Ran v1 · now v2 | Test detail, history, dashboard | The test's version; a result that ran on an older version than the test has now | BR-VERSION-01 |
| New | Suites tree | A test just moved in from Ready for Suites; cleared when opened (personal) | BR-TEST-04 |
| Not checked · Checked · Needs fixing | AI explore, Ready for Suites, Suites | How far AI explore validated an AI case | Glossary Validation status |
| Similar to <test> | Ready for Suites | The case may duplicate a library test | BR-EXPLORE-04 |
| Suggested | Test data rows | A row the AI proposed (Suggest rows) | BR-DATA-06 |
| Script: recorded · none yet · reset after edit · none (last AI run failed) | Test detail | Whether the test has a replayable script | BR-SCRIPT-01/02 |
| Source: CSV import · Written · AI explore · Clone of <ID> | Test detail | Where the test came from | D41, screens/04 |

**Runs**

| Label | Where | Means / appears when | Rule |
|---|---|---|---|
| Running x/y · In progress x/y · Paused · Interrupted at x/y | Runs, Overview, Projects | Runs that need someone, as chips; In progress = a manual run a person is testing | D55, D113, D121 |
| Completed · Stopped at x/y | Runs | Ended runs, as quiet text (not chips) | D55, D121 |
| Queued · Running | Live run queue | A test waiting / running now in the run | 5.2 |
| Uploading screenshots · Waiting to upload | Runs (QAI Cloud) | This computer's run hasn't fully reached QAI Cloud yet; Uploaded shows only in the run's header | D101, D121 |
| All passed | Projects › Needs attention | The last completed run had no failures | 1.2 |

**QAI Cloud and sync** (cloud branch)

| Label | Where | Means / appears when | Rule |
|---|---|---|---|
| Up to date · ↑ n to send · ↓ n to get · n conflicts | Projects sync line, top-bar chip | What the next Sync would do | BR-SYNC-02, D114 |
| Sign in to sync · Sign in again to sync | Projects | Not signed in, or the company ended the session; local work goes on | BR-SYNC-23, D119 |
| No access to this cloud project | Projects | You were removed from the project; the local copy stays | D119 |
| Update QAI to sync | Projects | This QAI is older than QAI Cloud accepts; Restart to update | BR-UPDATE-04, D122 |
| Shared with your team · This computer only | Project settings | Whether a setting syncs to the team or stays on this computer | D104 |
| Admin · Editor · Tester · Viewer | Members, project cards | Project roles | BR-SYNC-15, D106 |
| Workspace admin · Workspace viewer · Member | Users | Workspace roles | BR-SYNC-15, D97 |
| Read-only | QAI Cloud pages | QAI Cloud shows, never edits; work happens in QAI Desktop | D92 |
| Stale | Dashboard | The test's latest result is older than 14 days (still counts) | BR-DASH-04 |
| Added · Changed · Removed | Sync review, Sync history | What a Sync does to an item | BR-SYNC-06 |

**Prototype markers** (removed with the fake data): Prototype only (dashed box in Global settings), Simulated (prototype)
(AI explore), the dashed Prototype menu (cloud branch), Later · low priority (parked Pin a reference, BR-VISUAL-06).

## Never use in the UI (legacy terms → new term)
| Legacy | Use instead |
|---|---|
| Upload (of test files) / task file / task | Import / test case. (Knowledge documents keep "Upload", screens/03-knowledge.md; D69) |
| Copilot Mode TRUE/FALSE | Run mode (AI run / Script replay), "Force AI" |
| Openworld, Planner, Generator, Healer | AI explore (agents are invisible) |
| Artifacts | (not shown; plans/files live inside a chat) |
| Parameterize / Parameterized / PARAM | Test data / Data rows |
| Pixel diffing, baseline (as approval) | Visual comparison, previous run |
| Broken | Couldn't complete |
| Categories (for failure types) | Failure reason |
| Report / Graphs / Timeline | Runs / Run results (Graphs and Timeline removed) |
| Skills (as global files) | Knowledge (scoped) |
| category (CSV column) | Suite |
