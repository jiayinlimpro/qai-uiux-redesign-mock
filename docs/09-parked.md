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
| Overview metrics | Pass-rate trend per run, coverage per suite, slowest tests. (The latest-status pass-rate donut and status-by-suite bars are built, D77.) |
| Pin a reference / approved baseline (visual) | Optional signed-off screenshot set as a third comparison (display-only card exists). Backlog (2026-12-01): the moving baseline (previous run) means a real visual bug is flagged once and then compares clean; add this if a requirement asks for it. Related, also backlog: learning the areas that change by themselves (as Mabl does), an "Ignore this area from now on" shortcut next to Looks fine [DEV-CONFIRM] |
| "Run on one browser only" per test | For data-creating tests (multi-browser side effects). Covered by Browser preference: a test that allows one browser replays only there (D53) |
| Release tags / run names | Free-text run note, later release comparison |
| ClickUp integration | Ticket creation; export results for execution tasks (today: Copy bug report only) |
| Scheduling / CI triggers | Runs are manual |
| Mobile web / native app targets | Keep "target" (browser + viewport) generic in the model |
| Credential security hardening | Encryption, masking policy (on hold) |
| Collaboration / shared workspace | Handover via export/import only |
| Second-person approval of overrides | Someone else confirms an override before it applies (D99 considered it; product owner: not now) |
| Test data file upload fields | |
| **How long data is kept (retention)** | D123: today nothing is removed. When QAI scales up: results, decisions and override proof files never expire; screenshots get a limit **set by plan**, and a Workspace admin may choose a **shorter** one (compliance). On computers: **Free up space** removes your own old screenshots that QAI Cloud already keeps. Research (2026-12): Sauce Labs keeps test videos, screenshots and logs 30 days and metadata forever; BrowserStack Automate videos and most logs 30 days, screenshots 60; Cypress Cloud 30 days on its cheapest plan, longer on higher plans; Sentry 30–90 days by plan; GitHub Actions 90 days by default, admins choose up to 400 (private); Slack paid plans forever by default, admins can shorten; ReportPortal project admins set "Keep attachments" 7–90 days and keep statistics; Allure TestOps cleanup rules remove attachments and keep error messages and launch history. Pattern: heavy files expire, records stay; the plan sets the ceiling, the admin can go shorter. |
