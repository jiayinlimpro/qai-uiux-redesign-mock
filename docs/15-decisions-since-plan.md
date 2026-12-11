# 15 · Decisions since the plan that change or add scope

Decisions D24–D135 (`12-decision-log.md`) compared with the original spec. One line each: what changed and where.
This is the short version of `12-decision-log.md`: one line per decision; the log has the reasons and rejected options.
**Changed** = the spec said something else. **Added** = the spec was silent or vague and the prototype now does it.
Decisions that only clarify wording or implementation, without changing scope, are listed at the end.

| ID | Type | Decision | Affects |
|---|---|---|---|
| D24 | Changed | Sample data rebuilt as a timeline of runs #1–#14 that follows the rules; several sample facts corrected | 07 § Sample data |
| D25 | Changed | AI explore findings start Not run with a badge until their first run, never counted as failed (now "Needs fixing", D65) | BR-EXPLORE-05 · 3.1 |
| D27 | Added | `Run.viewport` (1920×1080 for every run), shown read-only; comparison per browser + viewport | BR-VISUAL-02 · 6.2, 6.4 |
| D28 | Changed | Product bug vs Needs confirmation rule rewritten (clearly broken, or a linked document confirms it) | BR-REASON-05 · 6.1 |
| D29 | Changed | Proposal outcomes recorded after Add (superseded by D65) | BR-EXPLORE-05 · 3.4 |
| D30 | Changed | Add approves each proposed test once, pending ones can be added later (superseded by D65) | BR-EXPLORE-05 · 3.4 |
| D32 | Added | Global settings: toggles save at once, providers and keys with Save / Cancel; model list needs the key | BR-PROVIDER-01 · 2.3, 1.1 |
| D33 | Added | Remove an AI provider (never the last; superseded by D120: the last can be removed); affected projects switch model | BR-PROVIDER-02/03 · 2.3 |
| D34 | Added | Importing a project that already exists: Replace · Import as a copy · Cancel | BR-PROJECT-02 · 1.2 |
| D35 | Added | Unique project names; an imported clash becomes "<name> (2)" | BR-PROJECT-01 · 1.2, 1.3, 2.2 |
| D36 | Added | Runs keep a snapshot of their environment (name + app URLs) | BR-ENV-04 · 5.4, 6.1 |
| D37 | Added | Export project dialog with "Include account passwords" and a warning | 2.2 · open question 21 |
| D38 | Added | Limits for workers, max AI steps (warning above 100) and max actions per step | BR-RUN-12 · 2.2, 5.1 |
| D39 | Added | Document upload: required type, accepted file types and size limits | 2.1 |
| D40 | Added | Knowledge editing details: Show password on click, delete in the Edit dialog, skills' Used by, app removal confirm | 2.1 |
| D41 | Changed | Clones sort by ID (not after the original); copies are selected and highlighted | BR-CLONE-03 · 3.1 |
| D42 | Added | Moving T- tests renumbers them to the destination prefix; other IDs stay | BR-TEST-05 · 3.1 |
| D43 | Added | Create, rename and delete suites (name + ID prefix); only empty suites can be deleted | BR-SUITE-01/02 · 3.1 |
| D44 | Added | Test data saving: which edits create a version or reset the script; draft with "Save as vN+1" | BR-DATA-07 · 3.1 Test data |
| D45 | Added | Ignore areas get a drawn shape; "Not drawn yet" until drawn in Visual compare | BR-VISUAL-04 · 3.1 Visual check, 6.2 |
| D46 | Added | Delete tests with confirmation and Undo; results keep a snapshot of the test's ID and title | BR-TEST-06 · 3.1, 6.1 |
| D47 | Added | Changing a row-1 value offers to update the rows that used the old value | BR-DATA-08 · 3.1 Test data |
| D48 | Added | Import reads CSV for real; Excel simulated and labelled "Prototype" | BR-IMPORT-01 · 3.3 · open question 22 |
| D49 | Added | Test data fields follow the steps' {placeholders} on save, announced before saving | BR-DATA-09 · 3.2 |
| D50 | Added | Import Update rules (missing column keeps, empty cell clears), new suite prefixes, repeated IDs, rows without steps | BR-IMPORT-05/08/09 · 3.3 |
| D51 | Added | Edit test: More options (description, start page, browser preference) and a leave guard | 3.2 |
| D52 | Added | Data layer for New test and Import (createTest, importTemplate, importCheck, importCommit) | 07 · 3.2, 3.3 |
| D53 | Added | Browsers per test from the browser preference; a test with no allowed browser is Not run | BR-RUN-13 · 5.1 (covers the parked "run on one browser only") |
| D54 | Changed | Narration panel keeps only Skip test; Stop test removed | BR-RUN-14 · 5.2 |
| D55 | Changed | Stop run ends the run as Completed "Stopped at x/y", cannot resume; the rest re-run from results | BR-RUN-15 · 5.2, 5.3, 5.4, 6.1 |
| D56 | Added | New run from the Runs list runs All tests (including Not in a suite) | 5.4, 5.1 |
| D57 | Added | Pre-flight inside the run dialog: block stops, warnings offer Start anyway | BR-RUN-09 · 5.1 |
| D58 | Added | Optional result evidence fields (steps source, tokens, knowledge used, logs, URL, locator, AI thought); "Not recorded" when empty | 07 · 6.1 |
| D59 | Added | Looks fine stored with who and when, with Undo; dismissed flags not counted | BR-VISUAL-03 · 6.2 |
| D60 | Added | Run results gaps closed: Not run rows for stopped runs, re-run prefills, bug report fields, Add area flow (parts amended by D62, D63) | 6.1–6.4, 3.1 Visual check |
| D61 | Added | Rule 10: results are frozen records; human decisions stored with who and when | CLAUDE.md · 07 |
| D62 | Changed | Overrides kept as history; the newest applies; earlier ones under History | BR-STATUS-05, BR-ACTION-01 · 6.1, 6.3 |
| D63 | Changed | Copy bug report for Failed results only; Known issue also in the result detail's More menu | BR-ACTION-02/03 · 6.1, 6.4 |
| D64 | Added | Optional changed regions for visual changes; placeholder positions without them | BR-VISUAL-02/03 · 6.2 · open question 23 |
| D65 | Changed | Ready for Suites tray replaces approval in the chat: AI cases with a validation status, Discard, Move to Suites; library-only listing | BR-EXPLORE-03…09 · 3.4, 3.5, 3.1, 1.4, 5.1 |
| D66 | Added | Prototype AI turn simulated and labelled, writing 3 demo cases | BR-EXPLORE-02 · 3.4 |
| D67 | Changed | Overview banner offers Resume · Stop run (not Discard) | BR-RUN-15 · 1.4 |
| D68 | Added | Ready for Suites gaps closed (replaced cases, Undo limits, tones, Overview table details) | 3.5, 1.4 |
| D70 | Changed | AI explore uses the old QAI chat layout (greeting, suggestion cards, composer card) with our features; starters become cards; Enter sends | 3.4 |
| D71 | Added | AI explore chat list collapses to a 64 px rail like the project sidebar, remembered separately | 3.4 |
| D72 | Changed | Knowledge split: new Environments module (platforms × environments, accounts) above Knowledge (documents, skills) | 2.1, 2.4 (new), 03 · BR-ENV-* |
| D73 | Changed | Glossary term App renamed Platform in UI, docs and code; older project files upgraded on import | 02 glossary, 07 · 1.2, 1.3, 1.4, 2.4, 6.4 |
| D74 | Changed | Sidebar collapse: static masthead ("≡", brand, breadcrumb never move; only the line under it follows the sidebar edge); collapsed = 64 px icon rail; 40 px rows and one icon column in both states; Projects shell collapsible too; Ctrl+B / ⌘B | 03 · all shells, 3.4 |
| D75 | Changed | Project card removed from the sidebar; breadcrumb starts at All projects (`All projects / project / section / item`) | 03 · all project screens |
| D76 | Changed | QAI mark: supplied play-triangle logo as a vector (masthead, window / tab icon), replaces the "Q" tile | 03 · 08 · all shells |
| D77 | Changed | Overview: pass-rate donut and status-by-suite stacked bars (latest status of each library test); trends still parked | 1.4 · 08 · 09 |
| D78 | Added | New suite from the Suites header, the empty library and the test editor; one Suite dialog for create and edit (Rename suite becomes Edit suite); empty suites shown with a hint | BR-SUITE-01 · 3.1, 3.2 |
| D79 | Changed | Design system made final: QAI Violet accent, light and dark themes (Appearance setting now applies real colours), new surface / control / inverse tokens, monospace stack, dense list size, contrast test; delivered in 6 slices | 08 · 2.3 · all screens |
| D80 | Changed | Component language (icons in buttons and chips, filter toolbar, summary tiles, floating bulk bar) and six placement changes (Copy bug report in the failure card, primary last, Suites header and status filter, suite pass/fail bars, row quick Re-run, one floating bulk bar) | 08 · 6.1 · 3.1 · 3.2 |
| D87 | Changed | Run results Reason filter: fits its longest option (overflow fixed), grouped by status when All, a count per option, accent while set, disabled ("None for Passed") instead of hidden; Search on its own line | BR-LIST-03 · 6.1 · 08 |
| D88 | Changed | One screenshot viewer: a step's screenshot opens side-by-side compare when compared, else the screenshot full width with why not (`ResultStep.notCompared`, recorded with the result); visual mark moves from the step row to the screenshot's top-right corner; Suites Compare opens the same viewer | BR-VISUAL-02 · 6.1, 6.2 · 3.1 Visual check · 07 · 08 |
| D89 | Changed | Suites › Visual check: Step · Result · Screenshot (thumbnail + corner mark opens the one viewer; replaces Compare / Open result); result text says more ("No change · 3 areas ignored", recorded with the comparison); heading names and links both runs | 3.1 Visual check · 07 |
| D90 | Changed | Bug report: one screenshot, the failing step's (else the last before it), earlier steps behind "Earlier steps (n)"; Save screenshots removed; each screenshot has a ⋯ menu with Copy image and Save image | BR-ACTION-03 · 6.4 |
| D91 | Added | QAI Cloud and suite sync: suites (with History's results) pushed and pulled manually as revisions; sync states; conflict review (Keep mine / Take cloud); awareness flags and Discard my changes; revision history and Pull this version; QAI Cloud read-only (Projects, Suites, Members, Users); Connect / Get project / Disconnect; teammates' runs named, not linked; latest result by run start time; Prototype menu with demo users and 13 scenarios | 16 · BR-SYNC · BR-STATUS-01 · 03 (3.6, 3.7, C.1–C.4) · 09 · 1.2 · 2.2 · 3.1 · 07 · 08 |
| D92 | Changed | QAI Cloud looks like a website: violet top bar with top tabs and an avatar, no sidebar, project cards, project header with tabs and Open in QAI Desktop | 16 · 03 (D. QAI Cloud) · 08 · C.1–C.3 |
| D93 | Added | QAI Cloud project dashboard: freshness, environment filter, tiles, weekly trend, status by suite, Needs attention, stale, activity; relative-dated team history | 16 § Dashboard · 05 BR-DASH · 03 (C.5) · 02 · 07 · 08 · 09 |
| D94 | Removed | Cross-project dashboard (QAI Cloud opens on Projects; the project dashboard stays, now C.5) | 16 § Dashboard · 03 · 05 · 02 |
| D95 | Changed | One Sync per project on Projects for suites, environments (passwords: superseded by D103, they never sync) and knowledge, item by item, always reviewed first; Sync #n and Sync history with Bring this version back; QAI Cloud Environments, Knowledge and History tabs; per-suite sync UI, awareness and revisions removed | 16 · 05 BR-SYNC · 02 · 03 (1.5, 1.6, C.6–C.8) · 07 · 08 · 09 · screens 01, 02, 04 |
| D96 | Changed | QAI Cloud project cards: pass rate and status bar, size, role, member avatars, last sync; full-width grid | 16 (C.1) · 08 |
| D97 | Added | Workspace roles (Workspace admin, Workspace viewer, Member) beside project roles; Workspace viewer sees every project read-only; credentials follow project access; Users › Workspace role; scenario 11. No project Owner; per-suite and per-environment access, groups and hiding usernames from Viewers parked (the tech lead draft had them) | 16 (Roles, C.4) · 05 BR-SYNC-15 · 02 · 07 · 09 |
| D98 | Changed | Runs with full results, scripts (BR-SYNC-18, never a conflict) and Not in a suite sync; teammates' runs in Runs and openable (no Override); QAI Cloud › Runs (C.9) | 16 · 05 BR-SYNC-01/09/11/18 · 02 · 03 (C.9) · 07 · 08 · 09 · screens 04, 06, 07 |
| D99 | Changed | Override proof is a file, a link, or both, and the file is kept; image proof opens next to what the AI saw; Overridden chip, override card (Decision next to AI verdict), muted "AI verdict" failure card; result decisions (override, Looks fine, Undo) sync and never conflict (BR-SYNC-19); teammates' results can be overridden; a newer result is noted, not used to drop the override | 05 BR-ACTION-01, BR-STATUS-05, BR-VISUAL-03, BR-SYNC-01/11/19 · 02 · 07 · 09 · 16 · screens 07 |
| D100 | Changed | One override card format for every case: header, AI verdict line, reason, one proof row shape; evidence card always titled AI verdict, muted without recommendation once overridden; multi-browser note names the person | 05 BR-ACTION-01, BR-STATUS-05 · screens 07 |
| D101 | Changed | Results and decisions upload automatically per result (screenshots in the background); upload state in Runs; "n to send" chip; in-progress and last-seen runs in QAI Cloud | 16 · 05 BR-SYNC-05/09/19/20 · screens 06 |
| D102 | Changed | Each test case syncs as its own item; suites travel as name and prefix; no false conflicts within a suite | 16 · 05 BR-SYNC-01/02/08/13 · 07 |
| D103 | Changed | Account passwords never sync; entered once per computer; pre-flight warns when missing | 16 · 05 BR-SYNC-01/15/17, BR-RUN-09 · 07 · 09 |
| D104 | Changed | Project settings split: visual comparison and AI limits shared; model, headless, parallel, workers, extension path local | 05 BR-SYNC-01 · 16 · 07 · 09 · screens 02 |
| D105 | Changed | Run names with the person's run code in connected projects ("Run ST-12"); User.runCode, Run.runCode | 05 BR-SYNC-11 · 02 · 07 · 16 · screens 06 |
| D106 | Changed | Project roles Admin · Editor (was QA) · Tester (no library changes, locked on the desktop) · Viewer; scenario 12 | 16 · 05 BR-SYNC-15 · 02 · 07 · 09 |
| D107 | Changed | QAI Cloud stays read-only (no actions in the browser) | 16 |
| D108 | Changed | Teammates' screenshots download when a run is opened online; offline "not downloaded" | 16 · 05 BR-SYNC-09/21 · 07 · screens 07 |
| D109 | Changed | Failing results record the test's Known issue mark when created (Result.knownIssue; superseded by D116: the mark lives on results only) | 05 BR-STATUS-06 · 02 · 07 · screens 07 |
| D110 | Changed | Create a cloud project from a local one on the desktop (workspace setting); Invite teammates opens QAI Cloud › Members | 16 · 05 BR-SYNC-15/17 |
| D111 | Changed | Dashboard tiles: Not tested in 14 days; Tests run in the last 7 days counts each test once | 16 · 05 BR-DASH-04/07 · 02 |
| D112 | Changed | Known issue shows only from the mark saved on a result; marking from Run results saves it on the selected failing results; passes never labelled; a saved mark syncs as a result decision (refined by D116) | 05 BR-STATUS-06, BR-ACTION-02, BR-SYNC-19 · 02 · 07 · 16 · screens 07 |
| D113 | Changed | Manual testing: Test manually in the run dialog, 5.5 Manual testing screen, Manual results with the Tester's verdict; QAI usable without an AI provider | 05 BR-MANUAL, BR-REASON-03, BR-RUN-01 · 02 · 03 · 07 · 09 · screens 01, 06, 07 |
| D114 | Changed | Sync review: tick boxes on You'll send to keep unfinished changes on this computer; dependent items move together; Tester can get changes; ↑ / ↓ next to the words | 16 · 05 BR-SYNC-22, BR-SYNC-06 |
| D115 | Changed | Cross-check fixes: teammates' runs (finished only, read-only), manual re-saves, held scripts and removals, Tester Keep mine and screens, Known issue on passes; docs brought up to date | 16 · 05 BR-SYNC-01/07/11/22, BR-STATUS-06, BR-DASH-01 · 02 · 03 · 07 · 09 · screens 01, 07 |
| D116 | Changed | Known issue is a mark on results (Run results only), carried to the next failure until a run passes; Suites shows it read-only | 05 BR-STATUS-06, BR-ACTION-02 · 02 · 07 · 09 · 14 · screens 04, 07 |
| D117 | Changed | Only the runner overrides a result (others re-run); Known issue and Looks fine are shared triage; marks merge by newest change with history; dashboard uses the latest result's mark | 16 · 05 BR-ACTION-01/02, BR-SYNC-19, BR-DASH-02 · 02 · screens 07 |
| D118 | Changed | Profile: one person, one name; records store who, screens show the current name; Global settings › Account | 05 BR-PEOPLE · 02 · 07 · 14 · screens 01 |
| D119 | Changed | Signing in to QAI Cloud: only for cloud features; company login in the browser; account in the top bar and Global settings; links the profile; sign out keeps everything; Sign in again; No access | 16 · 05 BR-SYNC-23, BR-PEOPLE-02 · 02 · 07 · 14 · screens 01 |
| D120 | Changed | The last AI provider can be removed; QAI then works for manual testing (projects have no default model until a provider is added) | 05 BR-PROVIDER-02/03 · 03 · 07 · 14 · screens 01 |
| D121 | Changed | Visual hierarchy: one primary per area (soft AI explore), exceptions as chips and routine as muted text, few row actions (rest in ⋯), weight and sentence-case labels, Worth a look as a small mark | 08 · 03 · 05 BR-WORTH · screens 01, 03, 06 |
| D122 | Added | Updates: background download, Restart to update in Global settings › About QAI (never during an AI run); files carry a format number and a newer format is refused | 05 BR-UPDATE · 02 · 07 · 14 · screens 01 |
| D123 | Added | Keeping data: nothing removed automatically; every run's screenshots stay on its computer; space shown in Global settings; retention parked with research | 05 BR-KEEP · 07 · 09 · 10 #16 · 14 · screens 01 |
| D124 | Changed | Knowledge: images 10 MB; all size limits proposals for the engine developer to confirm; removing replaced files parked with research | 09 · 10 #25 · 14 · screens 03 |
| D125 | Changed | AI explore chats and Ready for Suites stay on the computer (now and likely later); Ready for Suites says so in a connected project; sharing parked | 16 · 09 · screens 05 |
| D126 | Changed | Visual comparison: the latest earlier replay by run start; with QAI Cloud a teammate's replay counts (downloaded quietly; offline, the latest one here) | 05 BR-VISUAL-02 · 14 · 16 |
| D127 | Added | Passwords never written into scripts, results, bug reports or synced data (a reference to the account instead); AI sees a placeholder | 05 BR-SECRET · 14 |
| D128 | Added | QAI Cloud › Audit log for Workspace admins: people, roles, projects, settings, connections, syncs, sign-ins; filters and CSV | 05 BR-AUDIT · 02 · 07 · 14 · 16 |
| D129 | Changed | Cross-check: only Admin or Editor connects; decisions never number a Sync; baseline screenshots count in the cache; badges reference; docs aligned | 05 BR-SYNC-05/17 · 02 · 03 · 07 · 14 · 16 · screens 02, 06, 07 |
| D130 | Changed | Second cross-check: Undo of Looks fine kept next to it; comparison matches browser and viewport; Known issue skips deleted tests; row 1 note is a version; Suggest rows uses the most specific FRS; reset leaves no default model; provider Remove in the row menu; docs corrected. QAI Cloud: Tester can't bring a version back; no empty numbered Syncs, no decision counts on Syncs; audit workspace role names; run names everywhere; Overview's suite Last run counts teammates | 05 BR-VISUAL-02/03, BR-DATA-06 · 02 · 07 · 10 · 14 · screens 01, 03, 04, 05, 07 |
| D131 | Added | QAI Cloud backlog fill-ins: error texts and edge cases for sign-in, connect, get, sync, history, uploads, teammates' screenshots, Tester lock, run codes never reused, Users › Change name, audit paging and CSV, cloud project names; outdated cloud texts corrected | 16 § Edge cases and errors · 05 BR-SYNC-02/11/18/23, BR-PEOPLE-02, BR-AUDIT-03 · 03 · 10 #29–31 |
| D132 | Changed | One account on several computers (none signed out); run numbers count from the person's highest known run, a clash gets a letter on upload ("ST-12b"); Override by the person from any computer they're signed in on (was: their own computer) | 16 · 05 BR-SYNC-11/19/23 · 02 · 07 · 10 #29–30 · screens 07 |
| D135 | Added | Each run records the QAI, operating system and browser versions when it starts (`Run.versions`, never changed); shown in Technical › Script & versions ("Not recorded" on older runs); bug report Environment adds browser version and operating system (never the QAI version); manual runs record none | 05 BR-RUN-16, BR-ACTION-03 · 07 · 10 #36 · screens 07 (6.1, 6.4) |

**Clarifications without a scope change**: D26 (hash addresses, all routes in `routes.ts`), D31 (the breadcrumb shows
pages, not selections), D69 (the banned legacy "Upload" means test-file upload; Knowledge keeps "Upload"), D81 (accessibility pass: one h1 per page, app-wide reduced motion, filter pill focus ring; refreshed reference screenshots), D82 (AI explore has its own icon: a compass with the AI sparkle; Sparkles stays for AI in general), D83 ("Show technical details" renamed "Show raw actions and locators"; its box is "As recorded"), D84 (one screenshot per step: the thumbnail grows into a preview when the step expands), D85 (multi-browser examples in Runs #7 and #10; browser marks only when browsers disagree, never cut off; browsers in the run header), D86 (evidence per browser: Browser switcher in Run results; By browser line, browser marks and switcher in Suites; the test status stays its latest result).
