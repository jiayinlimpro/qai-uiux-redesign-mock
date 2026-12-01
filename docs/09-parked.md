# 09 · Parked (do NOT build now)

Kept for later, after the core is stable. Do not add UI for these unless marked "display only".

| Idea | Notes |
|---|---|
| **AI explore coverage model** | 3 layers chosen when creating tests: What to check (ISO/IEC 25010-based categories: functional flows, input validation, data & business logic, requirements completeness, roles & permissions, basic security, UI & design consistency, usability, accessibility, compatibility, basic performance) × How deep (ISTQB techniques: Quick / Standard / Thorough) × Where (page, suite, end-to-end flow, role). AI uses SFDIPOT internally. Limits: data logic only via UI; design needs a reference; completeness needs an FRS. |
| AI explore improvements | Environment selector; working state with Stop and progress; plan checklist before creating tests, with "View plan" on the plan card (Sprint 3 item 3-03); guided next-step buttons; header cleanup; top-bar background progress |
| Contextual AI entry points | "Explore this suite", "Plan tests from this document", "Draft steps with AI", side panel assistant, Ctrl+K |
| First-run review mode | Dedicated review beyond the Worth-a-look filter |
| Manual testing extras (D113) | Assigning a run's tests to people; pasting a screenshot from the clipboard into evidence; a per-test "manual only" setting. Mixed runs (AI and manual in one run) were rejected, not parked |
| More filters | Suite, source, overridden, known issue, browser; multi-select |
| Overview metrics | On the desktop Overview: pass-rate trend per run, coverage per suite, slowest tests. (The latest-status pass-rate donut and status-by-suite bars are built, D77. A weekly pass-rate trend is built in QAI Cloud's Dashboard, D93.) |
| More on the QAI Cloud Dashboard | A cross-project dashboard (built in D93, removed in D94), AI cost and AI vs script share, export / PDF, scheduled email summaries, custom widgets, a period filter. Not planned: per-person statistics or rankings (BR-DASH-09) |
| Pin a reference / approved baseline (visual) | Optional signed-off screenshot set as a third comparison (display-only card exists). Backlog (2026-12-01): the moving baseline (previous run) means a real visual bug is flagged once and then compares clean; add this if a requirement asks for it. Related, also backlog: learning the areas that change by themselves (as Mabl does), an "Ignore this area from now on" shortcut next to Looks fine [DEV-CONFIRM] |
| "Run on one browser only" per test | For data-creating tests (multi-browser side effects). Covered by Browser preference: a test that allows one browser replays only there (D53) |
| Release tags / run note | Free-text run note, later release comparison (run names with run codes are built, D105) |
| ClickUp integration | Ticket creation; export results for execution tasks (today: Copy bug report only) |
| Scheduling / CI triggers | Runs are manual |
| Mobile web / native app targets | Keep "target" (browser + viewport) generic in the model |
| Credential security hardening | D103: passwords now stay on each computer and never sync. Still parked: sharing passwords encrypted end to end (only the team's computers can read them; needs per-person keys, key sharing for new members, re-encryption when someone leaves, recovery), separate credential roles, audit and rotation |
| Finer access control | Per-environment access (e.g. only some people see Prod accounts; the first to add if a customer needs it), per-suite access, **groups** (a named set of people, often from the company directory, added to a project at once), custom permission sets, a project **Owner** above Admin, hiding account usernames from Viewers, public projects, expiring guest access (D97 compared Power BI, Cypress Cloud, Postman, TestRail, Allure TestOps and chose two simple levels; D106 added Tester and renamed QA to Editor) |
| Collaboration beyond project sync | One Sync per project for suites, Not in a suite, environments, knowledge, scripts and runs with full results, QAI Cloud and members are built (D91, D95, D98, `16-cloud.md`). Still parked: real-time co-editing, locking, comments, per-module sync, local-only environments (e.g. someone's own localhost), Discard my changes, downloading knowledge files from QAI Cloud, syncing AI explore chats, Ready for Suites, badges or the "this computer only" project settings (product owner: not synced; shared settings sync since D104) (result decisions sync since D99, BR-SYNC-19) |
| Second-person approval of overrides | Someone else confirms an override before it applies (D99 considered it; product owner: not now) |
| Test data file upload fields | |
