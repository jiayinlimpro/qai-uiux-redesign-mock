# 16 · QAI Cloud and project sync (D91 onward)

Proof of concept for a management walkthrough, later refined into a developer reference. Everything is mocked in the
data layer: no backend, no real sync, no real login (sign-in is simulated, D119). Decisions are D91–D98, D101–D108, D110, D111, D114, D115, D117, D119, D125, D128, D129, D131, D132 and the cloud parts of D122–D124, D126, D130 and D135 (`12-decision-log.md`); rules are BR-SYNC
and BR-DASH (`05-business-rules.md`); terms are in the glossary.

## Product shape
- **QAI Desktop** stays local-first: all authoring and every run happen on the desktop. **QAs work only in QAI Desktop**,
  including syncing (D95).
- **QAI Cloud** is a website (its own address in the real product) for creating cloud projects, assigning members and
  management oversight. In the prototype it is a set of routes under `#/cloud/...` in the same app, reached from the
  **Prototype** menu.
- What syncs (D95, D98: **everything that is project work, one Sync per project**): **suites** (name and ID prefix) and
  **each test case** with every tab (D102; a test with no suite is in Not in a suite), **environments** (environments,
  platforms with a URL per environment, accounts with username; **passwords stay on each computer**, D103), **knowledge** (documents and skills of
  every kind, with what they apply to and what uses them), **scripts** (BR-SYNC-18), and **runs with their results**: they
  upload by themselves as each result finishes (D101); other desktops get a teammate's run once it has finished, without
  screenshots until it is opened (D108). QAI Cloud shows runs live.
- **Project settings split** (D104): **shared with your team** (sync as one item "Shared settings", module Project settings):
  visual comparison, max AI steps per test, max actions per step; they change what results mean. **This computer only**:
  project name, default model (tied to each person's AI key), headless, parallel, workers (machine power), extension path.
  Project settings marks each section with a chip ("Shared with your team" / "This computer only") in a connected project.
- What does not sync: AI explore chats, Ready for Suites (D125: they stay on the computer, now and most likely later; Ready for Suites says "Chats and
  these cases stay on this computer; once in Suites, they reach your team with Sync."; a new computer gets them with Back up everything / Restore), the New and Needs fixing badges (personal), the "this computer
  only" settings, account passwords and AI provider keys. A teammate's run that hasn't finished stays off other desktops.
- Not built: real backend, real authentication (D119 simulates the sign-in), hosting, locking, merging a local project with content into a
  cloud project that has content, ClickUp, downloading knowledge files from QAI Cloud (the prototype keeps no file
  contents). The cross-project dashboard was removed (D94).

## The rule behind what syncs
Every piece of data is one of four kinds; each kind has one rule. A new case is settled by asking which kind it is.

| Kind | Examples | Rule |
|---|---|---|
| Written by people, to be edited | Tests, suites, environments, platforms, accounts (no password), knowledge, shared settings | Manual, reviewed Sync; the same item changed on both sides is a conflict a person decides (BR-SYNC-13); items can be held back (D114) |
| Records of what happened | Runs, results | Never edited (a manual result only until Finish); upload by themselves (D101); never conflict |
| Decisions on records | Override (the runner only), Known issue and Looks fine (shared triage) | Added with who and when; upload by themselves; never conflict (all kept, or the newest wins) (BR-SYNC-19, D117) |
| This person's or this computer's | Passwords, AI provider keys, AI explore chats, Ready for Suites, model, headless, workers | Never leave the computer |

Scripts sit between the first two kinds: runs make them, but each belongs to a test; the newest wins while it still fits the
test (BR-SYNC-18).

## Signing in (D119, BR-SYNC-23)
- **Sign-in is only for QAI Cloud.** QAI works fully without it: projects, suites, runs, results, AI explore. Signing in
  is needed to sync, get a project from the cloud, connect a project, and for runs to upload.
- **Company login in the system browser.** Sign in opens the company's own login page (single sign-on) in the browser and
  comes back to QAI. QAI never sees the password. The prototype shows a stand-in for that page inside the dialog
  ("login.example.com", the workspace, "Continue as <name>").
- **While the browser is open and when it fails** (D131; the prototype simulates only offline). After **Continue in your
  browser** the dialog waits ("Finish signing in on your company's page in your browser, then come back here.") with **Open
  the page again** and Cancel; Cancel leaves you signed out, and a login finished in the browser after Cancel is ignored.
  Errors stay in the dialog so the person can try again: offline "You're offline. Sign in when you're back online." (the
  browser does not open); cancelled or refused on the company's page "Sign-in didn't finish. Try again, or ask your IT team
  if it keeps happening."; an account that is no user in a workspace "<email> isn't in a QAI Cloud workspace yet. Ask a
  Workspace admin to add you in QAI Cloud › Users."; QAI Cloud down or blocked "QAI Cloud can't be reached right now. Your
  projects keep working; try again in a few minutes." Signing in with another account than before keeps every local
  project; connected projects follow the new account's roles ("No access" where it isn't a member); records keep who made
  them (BR-PEOPLE-01).
- **Where it shows:** the account button in the top bar on every desktop screen (initials; a small grey dot when not signed
  in; the state is also in its accessible name). Its menu: name, email · workspace (or "Not signed in to QAI Cloud" / "Your
  QAI Cloud sign-in ended") · Sign in / Sign in again · Account settings · Open QAI Cloud · Sign out. Global settings ›
  Account shows the same state with Sign in / Sign out.
- **Signing in links the profile** (D118) to the QAI Cloud account: the name comes from QAI Cloud (Global settings shows it
  read-only: "From your QAI Cloud account. A Workspace admin changes it in QAI Cloud › Users."), and records made before
  signing in show that name too (they store who, `byId`). Anything that waited (run uploads, triage decisions) goes up.
- **Sign out keeps everything.** "Your projects stay on this computer and keep working. Syncing and uploads wait until you
  sign in again." No option to remove local copies: a person who was using a suite keeps being able to run it.
- **The company ends sessions**, not QAI (time limits, password changes, IT removing access). QAI then shows "Your sign-in
  ended" and **Sign in again**; nothing is lost.
- **Signed out on Projects:** above the table "QAI Cloud · Not signed in. Your projects keep working; syncing waits." with a
  **Sign in** link; each connected project's line says "Sign in to sync · synced <when>" and its row button is **Sign in**
  instead of Sync. Get project from cloud and Connect to cloud… ask to sign in first, then carry on.
- **Removed from a cloud project:** the project's line says "No access to this cloud project · it stays on this computer;
  ⋯ › Disconnect from cloud keeps it as a local project". Sync stops; the local copy stays.
- One account at a time on a computer; one workspace per account. **One account on several computers** (D132): a person
  may be signed in on a laptop and an office computer at once; signing in on one never signs the other out (runs waiting
  to upload and long manual runs would be stranded). Acting as stays a prototype control (each demo user is another
  computer).

## Keeping data (D123, BR-KEEP)
- **QAI Cloud keeps everything**: runs, results, decisions, every library revision and every screenshot. Retention limits
  are parked with research (09): when needed, set by plan with an admin option to go shorter.
- **On each computer**: your own runs keep all their screenshots (as in a local-only project). Teammates' screenshots are
  a **cache of up to 2 GB**: they download when you open the run (D108); when the cache is full, the runs opened longest
  ago lose their screenshots first and download them again when opened online (`Run.screenshotsAt` = last opened).
  Global settings › Data on this computer: "Screenshots on this computer · 1.8 GB · …" and "Teammates' runs: 40 MB of 2.0 GB.
  When full, the ones opened longest ago are removed; they download again from QAI Cloud when you open them."
- Not loading from QAI Cloud on every view: no images offline or on VPNs, slower, cloud traffic on every view, and visual
  comparison needs its baseline on the computer.

## Updates and versions (D122, BR-UPDATE-04)
Desktops update at different times; QAI Cloud is always current. Two layers keep teammates on different versions safe:
- **Developer rule: keep what you don't know.** A desktop keeps fields it doesn't recognise on anything it gets (tests,
  suites, environments, knowledge, results) and sends them back unchanged, so an older QAI never erases what a newer one
  added (the Protocol Buffers "unknown fields" approach). Most updates then need nothing from the people using QAI.
- **QAI Cloud's minimum version.** Only for a change older desktops can't handle, the QAI team raises the oldest QAI
  Desktop that may sync (`minDesktopVersion`). A desktop below it behaves like a signed-out one (D119) for the cloud only:
  everything local keeps working; Sync, Check again, Get project from cloud, Connect and run uploads wait. Projects says
  "QAI Cloud · Update QAI to sync (QAI Cloud needs 3.1.0 or newer). Your projects keep working. **Restart to update**";
  each connected row has **Update** in place of Sync and its line reads "Update QAI to sync · synced <when>"; Get
  project from cloud and Connect say to update first. After the restart what waited goes up. The error text: "Update QAI
  to sync. QAI Cloud needs QAI 3.1.0 or newer; this computer has 3.0.0."
- **Restart to update** (BR-UPDATE-03) is also in the account menu ("Restart to update · QAI 3.1.0") when an update has
  downloaded, besides Global settings › About QAI. Never during an AI run.
- **Each run says which QAI it ran on** (D135, BR-RUN-16): a run records the QAI version, operating system and browser
  versions when it starts, and they travel with it. A teammate's result from another QAI version or browser version shows
  it in Technical › Script & versions, on the desktop and in QAI Cloud's run page.
- Like VS Code Settings Sync (sync stops until you update; the editor keeps working), not Slack (the app stops). Company-
  managed installs and an admin "require the latest version" setting are not designed (14 § 3 note; parked).

## Security (D103)
**Account passwords never leave the computer** (D103, replacing D95/D97's synced passwords). An account travels with its role,
platform, environment and username; each person enters its password once on their own computer (Environments › Accounts:
"Not set on this computer", and a note when some are missing). The pre-flight check before a run warns about accounts of the
run's environment without a password here. QAI Cloud shows no password column ("Passwords stay on each person's computer and
are never stored in QAI Cloud."). Sharing passwords encrypted end to end (only the team's computers can read them) is parked.
Recorded scripts and logs never contain typed passwords: they name the account instead (BR-SECRET, D127; was "the engine's job", tech lead
draft E1).

## Roles (D97)
Two levels (BR-SYNC-15, `src/lib/accessRules.ts`): the company decides who exists and who oversees; each project decides who
works in it. Chosen after comparing Power BI workspaces (simple project roles), Cypress Cloud (organisation vs project) and
Allure TestOps / TestRail (a global role beside project access); finer options are parked.

| Level | Role | Can |
|---|---|---|
| Workspace (the company) | **Workspace admin** | Manage users and workspace roles, create cloud projects, see every project |
| Workspace | **Workspace viewer** | See every cloud project in QAI Cloud read-only, including new ones, without being added to each (management) |
| Workspace | **Member** | See only the projects they are in (the default for new users) |
| Project | **Admin** | Add and remove members, change roles; change the library; Sync (including Keep mine); view |
| Project | **Editor** (D106, was QA) | Change suites, tests, environments, knowledge and shared settings; Sync (including Keep mine); view |
| Project | **Tester** (D106) | Run tests, review results, override their own results, Looks fine and Known issue on any result (D117), enter own passwords; Sync (results, decisions, scripts); **no library changes** |
| Project | **Viewer** | View the project in QAI Cloud only (no desktop sync) |

| Action | Workspace admin | Workspace viewer | Project Admin | Editor | Tester | Viewer |
|---|---|---|---|---|---|---|
| Add or remove workspace users, set workspace roles | yes | | | | | |
| Create cloud projects (D110: Members too, unless the workspace setting says Workspace admins only) | yes | | yes | yes | yes | yes |
| See every project in QAI Cloud | yes | yes | | | | |
| See own projects in QAI Cloud (all tabs) | yes | yes | yes | yes | yes | yes |
| Add members, change roles, remove members | yes | | yes | | | |
| Sync in QAI Desktop | if a project member who syncs | | yes | yes | yes | |
| Change suites, tests, environments, knowledge, shared settings | if project Admin or Editor | | yes | yes | | |
| Override your own results; Looks fine and Known issue on any result (D117); enter own passwords | if a project member who syncs | | yes | yes | yes | |

**Tester on the desktop** (D106): in a connected project the library is locked: a note above Suites, Knowledge, Environments
and Edit test ("You're a Tester in this project. You can run tests, review results, override and mark known issues. Changing
suites, tests, environments and knowledge is locked; ask a project Admin."); New test, Import, New suite, Edit, Clone and Move
to Suites are disabled with that reason; Project settings shows the shared settings read-only ("Shared with your team ·
read-only for your role"); Environments shows platforms and environments read-only and opens each account as **Set password**
(only the password field, for this computer); the data layer refuses any other library change (the real product's server
refuses it). The desktop learns the role when it checks the cloud. A Tester's Sync sends results, result decisions (Known issue marks live on results, D116) and
scripts; library changes made before the role changed show in Sync review unticked and locked ("Stays on this
computer: your role is Tester", D114), so the Tester can still sync to get the team's changes; for a conflict Keep mine is
unavailable (Take cloud).

A workspace role alone never syncs: a Workspace admin or Workspace viewer who is not in a project sees it with their workspace
role as the chip in the project header ("Workspace viewer"); C.1 cards show a chip only for a project role (the workspace
role is the same on every card and is in the top bar). Environments and accounts follow the same project access as everything else; passwords stay on each computer (D103).
The last Admin of a project and the last Workspace admin cannot be removed (BR-SYNC-16).

## Sync model (D95)
- **One Sync per project**, on QAI Desktop › **Projects**: it gets the team's changes and sends this computer's, for every
  module. Manual and reviewed; items to send can be held back one by one (D114). Results upload by themselves (D101).
- **Item by item underneath**: **each test case** (D102), each suite (its name and ID prefix), each environment, platform,
  account and knowledge item is matched on its own, so two people changing different tests, even in the same suite, never
  conflict. A conflict is only the same item changed on both sides (and not to the same content). Moving a test to another
  suite is a change of that test. Not in a suite is no longer an item: a test simply has no suite.
- **Review before every Sync** (BR-SYNC-06): the Sync button opens the sync review; nothing changes until the person confirms.
- **No live status**: no per-suite sync states, no background refresh, no "teammate has unpushed changes" notes. The cloud is
  checked when Projects opens, on **Check again**, and when the sync review opens.
- **Numbered syncs**: a sync that sends library changes becomes **Sync #n** (result decisions never do, D117, even ones that waited offline) with
  who, when and an optional note; each item it changed gets its next stored version. Results never make a numbered Sync
  (D101). A sync that only gets changes leaves no entry.
- **Results and result decisions upload by themselves** (D101, BR-SYNC-20): the library stays manual and reviewed, but a run
  uploads as it goes: each finished result goes up at once (the light part; screenshots follow in the background at low
  priority so the tested site's pages load first), and the run's state, progress and "last seen" time stay up to date in
  QAI Cloud. An override, Looks fine or its Undo goes up the moment it is made. Offline (or without a role that syncs) they
  wait and go up when you're back online, when Projects checks the cloud, or with the next Sync. Teammates' finished runs
  arrive with your Sync, without their screenshots: those download when you open the run online and stay, in a 2 GB cache (D108, D123); offline
  the steps say "not downloaded". They never conflict.
- **Upload state, the only sync UI outside Projects** (D101): the Runs list shows it under the state of this computer's
  runs in a connected project (Uploading screenshots · Waiting to upload; Uploaded, the normal case, only in the run's header, D121), the run's header shows the state, and an
  **"↑ 3 to send"** chip in the project's top bar counts library changes not synced yet (opens the Sync review). QAI Cloud ›
  Runs shows a run in progress ("Running 34/83", "Paused at 34/83") and one whose computer stopped reporting for 2 minutes as
  "Interrupted · last seen 10:42"; the dashboard counts the results that have arrived. A manual run (D113) uploads the same
  way but shows "In progress 2/4" until its tester finishes it, never "last seen" (a person testing for hours is normal);
  QAI Cloud › Runs shows "Manual · <tested on>" instead of browsers and "–" for cost.
- **Test versions travel with the test**: getting a test sets its version to the cloud's. Keep mine gives it the next number
  above both sides (BR-SYNC-08). Keep mine on a test whose suite the cloud removed brings the suite back too.
- **After a sync the desktop matches the cloud**: teammates' results come down too, so History, the latest result, statuses and
  counts use the newest result across the team (BR-SYNC-10). Runs lists everyone's runs with Ran by (D98); a teammate's run
  arrives once it has finished.
- **Linked knowledge** travels by id with the test, and the knowledge item itself syncs, so links stay links (D95).
- **Visual comparison uses the team's latest replay** (D126, BR-VISUAL-02): the latest earlier replay of the same test,
  environment, browser and viewport by anyone, ordered by run start. A teammate's replay downloads its screenshots quietly
  before comparing (they then count in the 2 GB cache, D123); offline, the latest replay with screenshots on this computer is
  used. Nothing on screen says whose run it was. Assumes the company tests on one kind of computer (14 § 4, #27).
- **Skills sync like documents, codebase folders included** (D124): Load skill in a connected project says "This project syncs with QAI
  Cloud: the skill and its files go to your team with your next Sync, like documents." Developer note: a changed codebase sends only
  the files that changed; Get project from cloud downloads knowledge files with a progress bar (the AI needs them before a run).

## Desktop screens
### Projects (1.2) — where QAs sync
- A connected project shows its sync line under its name: icon + text ("Up to date", or "↑ 2 to send · ↓ 1 to get · 1 conflict", arrows next to the words, D114;
  results count once each way) · "synced Today 10:02" (offline: "offline, last known"; Viewer: "Viewer: view in QAI Cloud").
- **Sync** button in the row (primary when there is something to sync; unavailable offline; not shown to Viewers) opens the
  sync review.
- Above the table: "QAI Cloud · Checked 10:55 · **Check again**" (offline: "Offline · last checked 10:42").
- Row ⋯ menu: Export · **Sync history** · **Disconnect from cloud…** (connected) or **Connect to cloud…** (not connected) ·
  Rename · Delete. **Get project from cloud** stays a page action.
- After a Sync the page says what happened: "qcfixer.com: Synced (Sync #7): sent 2 suites; got Environments."
- Suites, test detail and every other screen have **no sync UI** (D95), except the "3 to send" chip in the top bar and the
  run upload state (D101).

### Sync review (1.5, BR-SYNC-06, BR-SYNC-13)
`Projects › Sync qcfixer.com`, a full page:
- Three counts: Conflicts · You'll send (+ results) · You'll get (+ results).
- **Conflicts** first, each a card: module chip, name, "Ali Rahman changed it in Sync #6 (Today 10:40), and you changed it on
  this computer.", both versions side by side (**Yours | Cloud**), and the choice **Keep mine – overwrite the cloud with your
  version** (names whose changes it replaces; they can bring them back from Sync history) or **Take cloud – discard your
  changes to this <item>**. A deletion reads "deleted it".
- **You'll send** and **You'll get**, grouped Suites · Environments · Knowledge · Scripts · Project settings; each item shows Added / Changed / Removed (and
  who changed it in which sync, for items to get) and opens its comparison: to send, **In the cloud now | After sync**; to get,
  **On this computer | After sync**. A test compares field by field under its suite's name (D102); a suite compares its name
  and ID prefix; an environment, platform, account or knowledge item compares field by field. Accounts compare without a
  password (D103). A get is named by what is coming (the cloud's test ID and title).
- **Hold back** (D114, BR-SYNC-22): each item under You'll send has a tick box, all ticked; "Untick what isn't ready: it stays
  on this computer and is listed again next time." Title and count read "You'll send (1 of 2)"; **Send all** ticks everything
  again. An unticked item is muted with "Stays on this computer this time." (or "… with <name>, which it needs."). Items that
  need each other move together. You'll get has no tick boxes.
- Sticky bar: **Note for your team (optional)** (only when something is sent) · "Choose for n conflicts to sync." or "Sends n,
  keeps k on this computer, gets m." · Cancel · **Sync** (**Get only** when nothing is sent; disabled until every conflict has
  a choice, or when there is nothing to send or get).
- If the cloud or this computer changed since the review opened, Sync refuses: "Something changed since you opened this review.
  Review the changes again, then sync." and the review reloads.
- Nothing to sync: "Everything is up to date".

### Sync history (1.6, BR-SYNC-16)
Projects › ⋯ › Sync history (and QAI Cloud › History, read-only). Newest first: "Sync #7 · Sam Tan · Today 10:05", the note,
"1 suite, Environments" (results never make a numbered Sync, D101). Opening a sync lists its changes; **View changes** compares the item before and after that
sync. Desktop only: **Bring this version back** (confirmation) makes the item as it was after that sync, as a change on this
computer; the next Sync sends it (a suite's tests that differ from the cloud get the next version, BR-SYNC-08).

### Test detail
- **Run names** (D105): in a connected project every run is named with its person's run code, "Run ST-12" (Sam Tan's 12th
  run), the same on every computer and in QAI Cloud. Teammates' runs open in Run results like this machine's runs. History,
  the Latest result card and Visual check link to them.
- **One person, two computers** (D132, BR-SYNC-11): a new run takes one above the highest of this person's runs the
  computer knows, their synced runs from their other computer included, so syncing before running avoids a clash. If both
  computers ran before syncing and used the same number, the first run to reach QAI Cloud keeps "ST-12" and the later one
  becomes **"ST-12b"** (then c, d…) on its first upload, before any teammate sees it; its run header says "Renamed from
  ST-12 when it uploaded: ST-12 was already used by your run on another computer." A letter, not "(1)": "(1)" reads as a
  copy of the same file, and these are two different runs.

### Runs and scripts (D98)
- **Runs list** (5.4): everyone's runs, with a **Ran by** column (You / the person) and a Ran by filter (shown when a
  teammate's run is there: Everyone · You · each person, with counts). The Run column shows "ST-12" / "AR-3" (D105).
  Subtitle adds "Teammates' runs arrive when you sync." on a connected project.
- **Run results** of a teammate's run: title "Run AR-3 · 29 tests", a "Ran by Ali Rahman · synced"
  fact; every action works (BR-SYNC-11; for a Tester, not Edit test). D117: not Override (only its runner overrides; re-run instead; the person's own run from another of their computers can be overridden, D132); Known issue and Looks fine work and go up at once (D101).

### Result decisions (D99, BR-SYNC-19)
- **Who decides** (D117): only the person who ran a result overrides it, from any computer where they are signed in (D132:
  ownership is the person's, told by their run code, not the computer's); a teammate re-runs the test instead (Run results says "<name>'s result. To change it, re-run the test."). Known issue and Looks fine are shared triage: anyone who can sync, on any result.
- An override, Looks fine or its Undo, or a Known issue mark (D116), follows its result. Made before the result was sent: it travels inside the result.
  Made after: it goes up at once (D101; offline, when back online), from any computer that can sync (Admin, Editor, Tester).
- Never a conflict: two copies of a result merge; every override is kept and the newest applies (D62); each step keeps the
  newer of Looks fine / Undo; the Known issue keeps both copies' history and the newer change (mark or removal) wins. Evidence never changes.
- A newer run does not drop an older result's override: the newer result decides the test's status (BR-SYNC-10); the old
  run keeps its decision on every computer, so it shows the same status everywhere.
- Sync review: "+ n result decisions" under You'll send / You'll get, with a line saying what they are; the module lists say
  "No suite, environment, knowledge or script changes." when only results or decisions travel. Projects line: decisions
  count as one, like results. Decisions never make a numbered Sync (D117), and a numbered Sync records only the library
  changes it sent (no results or decisions count); its note field shows only when the Sync will be numbered.
- QAI Cloud shows the override card and proof read-only (C.9 run detail).
- Proof files: the prototype keeps them in browser storage (images scaled down, other files up to 300 KB). The real product
  stores proof files in QAI Cloud with the result.
- **Scripts** (BR-SYNC-18) are a module of their own in the sync review ("Scripts · 3"), one row per test, compared as
  Recorded on (v3 of the test) · Recorded (date, time, by) · From (a passing AI run / AI explore). Technical › Script now
  names the run it came from ("from Run AR-3").

### Connecting projects (BR-SYNC-17)
**Create from the desktop** (D110): Connect to cloud offers **Create a cloud project from <name>** when the workspace allows
it (QAI Cloud › Users › Workspace settings: "Who can create cloud projects": Members and Workspace admins (default) or
Workspace admins only; Workspace viewers never). You become its Admin, everything goes up as Sync #1, and the dialog then
says "<name> is in QAI Cloud" with **Invite teammates** (QAI Cloud › Members) and Done. Inviting stays in QAI Cloud.
Projects › **Get project from cloud** and Projects › ⋯ › **Connect to cloud…** / **Disconnect from cloud…**, through one picker of
cloud projects you are Admin, Editor or Tester in ("Your role · Empty / Has content"; one already on this computer can't be picked again).
Connect sends everything as **Sync #1** ("First sync") and refuses a cloud project with content, pointing to Get project from
cloud. Connecting needs Admin or Editor in that cloud project: a Tester picking an empty one is told "You're a Tester in this cloud
project, so you can't send a project's library to it. Ask an Admin or Editor to connect one, then use 'Get project from cloud'." Get project from cloud brings suites, environments (accounts without passwords: enter them on this computer, D103), knowledge and results.

## QAI Cloud looks like a website (D92)
Products with a desktop app and a cloud version make the web version look like a website so people always know where they are
(Microsoft Office desktop vs Office for the web, Power BI Desktop vs Power BI service, Tableau Desktop vs Tableau Cloud, Axure RP
vs Axure Cloud, GitHub Desktop vs github.com). What they share, and QAI Cloud follows:
- **A full-width coloured top bar** with the product name and the signed-in person (desktop: neutral title bar / ribbon).
- **Top-level sections as tabs in that bar** and a person / workspace area on the right; no app-style left rail.
- **Browse first**: content as cards (workspaces, projects, reports) rather than dense work tables.
- **An item page with its own header and tabs** (repository, workspace, report).
- **Viewing and sharing on the web, authoring on the desktop**: an "Open in Desktop" hand-off.
- D107: QAI Cloud stays **read-only**: no Override, Looks fine, Known issue or edits in the browser (compared with the tech lead
  draft's "read-mostly" web build of the desktop screens).
QAI Cloud: deep violet top bar (`--cloud-bar`), "QAI Cloud" app tile, Projects · Users tabs, avatar; project
cards; project header with Dashboard · Suites · Runs · Environments · Knowledge · History · Members tabs (D93, D95, D98) and **Open in QAI Desktop** (opens the connected local project's Suites; "Get it in QAI Desktop" when it
is not on this computer; not shown to Viewers); browser tab "QAI Cloud". QAI Desktop is unchanged.

## Dashboard (D93, D94, BR-DASH)
A project's dashboard for team leads and management to oversee testing. It is **not** the desktop Overview synced: it is
computed in QAI Cloud from what the team synced (each suite's latest version in the cloud and the synced results). The desktop Overview is
unchanged and local. There is **no cross-project dashboard** (D94: removed; QAI Cloud opens on Projects).

- **C.5 Project dashboard**: a project's first tab (Dashboard · Suites · Runs · Environments · Knowledge · History · Members); a project opens on it.
- Members of the project, Workspace admins and Workspace viewers open it (BR-SYNC-15, D97), decided in one data-layer
  function (`visibleProjects`). Every member, including Viewers, sees it; management sees every project as Workspace viewers.

**What it shows** (every number is computed; BR-DASH)
- **Freshness first**: "Latest result: 25 Nov · Ali Rahman · UAT" under the title. Results arrive only from computers that
  are online and connected, so old data must never look healthy.
- **Environment** filter (above everything, in the address as `?env=`): All environments or one name. Runs are matched by
  environment name (any case). With All environments and results from more than one environment, a note says a pass in one can
  hide a failure in another (BR-DASH-03).
- **Five tiles**: Pass rate (BR-STATUS-02, with passed · failed) · Failed (not known issues; "+ 1 known issue") · Couldn't
  complete ("Not a product failure") · Not tested in 14 days (no result in 14 days, or never run) · Tests run in the last 7 days (each test once, with the number of
  runs; D111).
  Failed, Couldn't complete and Not tested in 14 days jump to the list behind the number.
- **Pass rate by week**: the last 8 rolling weeks; each test counts once a week (its newest result that week); a week without
  results has no point (gap). Hover a week for its numbers; a table carries them for screen readers (BR-DASH-07).
- **Status by suite**: the desktop Overview's bars (D77), from the cloud's latest statuses.
- **Needs attention**: one list with a segmented filter and counts: Failed (not known issues) · Couldn't complete · Known
  issues · Overridden · Older version (the latest result ran on an older version of the test, "Ran v1 · now v2"). It opens on
  the first group that has tests. Newest result first; each test opens its History tab in Suites. Chips: Known issue,
  Overridden, Older version, Stale (BR-DASH-05).
- **Not tested recently**: suites with stale or never-run tests, the largest share first ("17 of 17 tests stale (oldest 8 Nov)").
- **Recent activity**: syncs that changed something ("Sam Tan synced 1 suite, Environments (Sync #7)", with the note) and runs
  whose results reached the cloud ("Ali Rahman ran 29 tests on UAT · 26 passed, 3 failed"). **Activity only: no ranking or score per person** (BR-DASH-09).
- Footer: "Built from what the team synced. Results from computers that are offline arrive when they're back online."
  (D101: results upload as each finishes; runs still going count with the results that have arrived.)
- States: loading, error (Try again), Nothing synced yet (empty state), no results in 8 weeks (trend message).

**Deliberately left out** (product owner agreed, D93): a period filter (Stale already answers "how recent"; a second time window
would count the same test differently on one page), per-person statistics, AI cost, AI vs script share, export / PDF, scheduled
email summaries, custom widgets. D94: the cross-project dashboard.

## QAI Cloud screens
- **C.5 Project dashboard**: § Dashboard above.
- **C.1 Projects** (D96): a full-width grid of project cards. Each card: letter tile, name, "12 suites · 83 test cases", your role
  chip; **Pass rate** with a status bar of every test's latest status (passed, failed, couldn't complete, not run in grey) and
  its counts in words; a footer with member avatars and "Synced 25 Nov · Ali Rahman", and a chevron. The whole card opens the
  project's Dashboard; hover lifts it. Empty project: "Nothing synced yet. An Editor connects a local project in QAI Desktop." **New cloud project** for whoever may create projects (the workspace setting, D110; name; you become its Admin; opens Members).
- **C.2 Suites** (read-only chip): the desktop tree (pass/fail bars, status icons, Known issue) with each suite's line "Changed in
  Sync #7 · Sam Tan · 6 Nov" and an icon that opens that sync in History; no checkboxes, run, add, edit, delete or clone
  (hidden). Test detail: suite · "Changed in Sync #7", ID and title, version
  and source chips, Latest result ("Ran by Sam Tan · UAT · Chrome · 3 Nov 2026, 16:30", no link), tabs Definition · Test data ·
  Visual check (ignore areas, latest comparison with thumbnails and corner marks, the screenshot viewer without actions) · History
  (Ran by · When · Environment · Version · Mode · Browser(s) · Result). Linked knowledge reads as names (plain text).
- **C.6 Environments** (read-only, D95): Platforms and URLs (one column per environment, "Not used" when empty) and Accounts
  (Role · Platform · Environment · Username; no passwords, D103), with "Last changed in Sync #n by …".
- **C.7 Knowledge** (read-only, D95): a card per item: name, Type, Applies to, Used by, File (uploaded date), "Changed in Sync #n · who ·
  when". No download in the prototype.
- **C.8 History** (read-only, D95): the project's Sync history (§ Sync history), without Bring this version back.
- **C.9 Runs** (read-only, D98): every synced run, newest first: Run (name, start time underneath) · Ran by · Scope (environment
  and duration underneath, so the table fits without scrolling) · Browsers ("Manual · <tested on>" for a manual run) · Results
  (with "Running 2/4" / "In progress 2/4" / "Interrupted · last seen" underneath) · Cost · Open; a Ran by filter; empty state "No runs synced yet" · "Runs appear here as soon as someone starts one in QAI Desktop in a connected project." (D131). A run opens as Run results
  (`Runs › Run AR-3`, status tiles, results list and detail, Steps and evidence, Technical, screenshot viewer)
  with no actions: no selection, Re-run, Override, Known issue, Edit test or bug report; Open test and View test history
  go to C.2. C.2 History's When opens the run.
- **C.3 Members**: Name · Email · Role. Project Admins and Workspace admins add members (person + role), change roles inline and
  remove (confirmation: changes they haven't synced stay on their computer); the only Admin shows "Only Admin". A role legend explains
  Admin / Editor / Tester / Viewer (D106).
- **C.4 Users** (Workspace admins): Name (you) · Email · Workspace role (chip for Workspace admin / Workspace viewer, muted
  "Member") · Projects · ⋯ (Make Workspace admin / Make Workspace viewer / Make Member, the two it isn't; Remove from workspace).
  A legend under the table explains the three workspace roles and points to Members for project roles. **Add user** (name,
  email; joins as Member; prototype: no invitation email). The last Workspace admin stays.

- **C.10 Audit log** (D128, BR-AUDIT; top tab for Workspace admins, after Users): "Who did what in this workspace. What changed
  in tests, environments and knowledge is in each project's Sync history." Filters Person · Project · What, "n entries",
  Export CSV; a dense table When · Who · What ("Changed Mei Wong's role in qcfixer.com: Viewer → Tester"; "Synced qcfixer.com
  (Sync #1)" links to that Sync in Sync history). Starts with each project's creation and first members; everything after is
  recorded as it happens. Others see "Only Workspace admins see the audit log."

## Edge cases and errors (D131)
Decided while writing the QAI Cloud backlog (ClickUp epics CLOUD1–CLOUD6, 2026-12-03). Each story there carries the full
acceptance criteria; this list keeps the behaviour and texts the docs above did not state. The prototype shows only some of
them (marked "prototype"); the rest are for the real product.

**Signing in and people**
- Sign-in steps and errors: § Signing in (offline, cancelled, no workspace, QAI Cloud unreachable; another account).
- A person removed from the workspace: their desktop's sign-in ends at its next cloud call; signing in again shows "<email>
  isn't in a QAI Cloud workspace yet. …". Adding the same email back restores the same person and run code; they join as
  Member with no projects. No invitation email: the person signs in with the company account that has that email (matched
  ignoring case; the identity provider's id is stored at first sign-in).
- Factory reset signs out and starts a new local profile (signing in links it again); Reset settings keeps the link. A name
  changed in QAI Cloud reaches the desktop at its next cloud check; offline the last known name stays.
- QAI Cloud › Users › ⋯ › **Change name…** (Workspace admins): Name required, at most 60 characters; "Name changed to
  <name>."; audit "Renamed <old name> to <new name>".
- Run codes are never reused, a removed person's included (Siti ST2 removed → Sara gets ST3); a run keeps its code when the
  person's name changes; a one-word name takes its first two letters ("Sam" → SA).
- Changing your own role down asks first: "Stop being a Workspace admin?" ("You will no longer manage users or see the
  audit log.") or "Stop being an Admin of <project>?" ("You will no longer manage its members."), button **Change my role**.
- Changes that crossed another admin's: "This person is no longer in the workspace." / "This person is no longer a member
  of <project>." (the table reloads); two role changes at once: the later wins.

**QAI Cloud website**
- Cloud project names: unique in the workspace (ignoring case and surrounding spaces; taken → "(2)", "(3)"), at most 100
  characters ("Use 100 characters or fewer."; Create a cloud project from <name> with a longer local name: "Cloud project
  names have at most 100 characters. Rename this project, then try again."); network failure "Couldn't create the project. Check your connection and
  try again."; cards sorted by name A→Z.
- The website signs in through the same company login and returns to the page asked for; the avatar menu has name,
  "<email> · <workspace>" and **Sign out** (the web session only).
- Open in QAI Desktop is one `qai://` link: the project's Suites when it is on that computer, else Projects with Get project
  from cloud (a website can't see the computer; the prototype's "Get it in QAI Desktop" is a stand-in).
- Not a member: "You're not a member of this cloud project." and no project data reaches the browser; a removed or unknown
  project: "Cloud project not found."
- Pages and texts: Suites subtitle "Write, edit and run tests in QAI Desktop."; a search with no match `No tests match
  "<search>".`; Runs empty state "Runs appear here as soon as someone starts one in QAI Desktop in a connected project.";
  a step whose screenshot hasn't arrived "Screenshot not uploaded yet" (no viewer); Dashboard empty trend "No results in
  these 8 weeks. Results appear here as the team's runs upload."; Pass rate "–" with no passed or failed tests; open lists
  and running runs update by themselves, at most 30 s behind the uploads; a Ran by filter whose person has no runs left
  returns to Everyone; long URLs and usernames wrap; wide tables scroll inside their card.
- Audit log: pages of 200 with **Show older entries**; Export CSV writes every entry matching the filters (When in ISO 8601
  UTC, UTF-8); the Person filter lists removed people as "<name> (removed)"; an offline Disconnect is recorded when the
  computer next reaches QAI Cloud, with the time it happened; a Sync entry of a project no longer visible has no link.

**Connecting and getting projects**
- Connect is all or nothing: "Couldn't connect <name>: <reason>. Nothing was sent; try again." (a cloud project just
  created stays empty with you as Admin); progress "Connecting… sending files <n> of <m>". Two people connecting to one
  empty cloud project: the first Sync #1 wins, the second gets "This cloud project already has content. …".
- Get project from cloud is all or nothing: "Couldn't get <name>: <reason>. Nothing was added to this computer; try
  again."; no space: "There isn't enough space on this computer for <name> (<size> needed). Free up space, then try
  again."; an empty cloud project gives an empty connected project. The picker offline: "Couldn't load cloud projects" ·
  "You're offline. Try again when you're back online." · Retry.
- Disconnect works offline and signed out (its audit entry goes up later); with runs waiting the confirmation adds
  "<n> runs waiting to upload stay on this computer only."; afterwards runs keep their names ("Run ST-12"), new ones are
  "Run #<n>", and teammates' runs already here stay. No access (also for a cloud project that no longer exists) ranks above
  the signed-out and out-of-date lines and hides the "to send" chip; access coming back restores the line at the next check.
- Sync while no longer a member: "You no longer have access to this cloud project. It stays on this computer; ⋯ ›
  Disconnect from cloud keeps it as a local project." (prototype)

**Sync**
- Check failed: "Couldn't check QAI Cloud: QAI Cloud can't be reached right now. Try again in a few minutes." (each line
  keeps its last known status); Check again while checking starts nothing new; the "to send" chip follows local saves
  without a cloud check. Order of lines: offline, then signed out or sign-in ended, then out of date.
- A Sync is all or nothing: QAI Cloud handles one Sync per project at a time (a teammate's Sync in between makes the review
  stale); each request carries an id, so a retry never makes a second Sync #n; the desktop applies it only after QAI Cloud
  committed it, in one step. Interrupted: "The sync didn't finish, so nothing changed here or in QAI Cloud. Check your
  connection, then sync again."; the cloud failing: "QAI Cloud couldn't finish the sync. Nothing was changed. Try again in
  a few minutes."; a dependency it would break: "This sync would leave <name> pointing at <missing name>, which isn't in
  QAI Cloud. Review the changes again, then sync."
- Note: trimmed, at most 200 characters; only spaces is no note. Every item is listed; a comparison loads when opened.
- An item deleted on both sides is not a conflict. Tick choices are not kept after the review closes; a held-back test keeps
  its local version until the Sync that sends it. Scripts recorded at the same moment: the cloud's stays.
- Sync history: 50 newest, then **Show older syncs**; offline "Couldn't load Sync history" · "You're offline. Sync history
  opens when you're back online."; once loaded, Bring this version back works offline. Bringing back a test whose suite is
  gone brings the suite back too; an item already as it was: "<name> is already as it was in Sync #n." (prototype).
  Desktop subtitle: "Every Sync that sent library changes, newest first. Open a sync to compare what it changed."
- Project settings split: renaming a connected project renames it on this computer only; a run uses the shared values it
  started with.
- Knowledge files travel by content fingerprint (only new files move); an item counts as sent or got only when all its
  files arrived; transfers resume. Progress "Sending knowledge files · <n> of <total> (<x> MB of <y> MB)" /
  "Downloading knowledge files · …"; dropped: "The connection dropped while sending knowledge files. Nothing is lost: sync
  again to continue." (downloading likewise); too large: "<file name> is larger than QAI Cloud accepts (<limit>)." and
  the item stays unsent.
- Unknown fields: a change only in them still counts for sync; backups and exports keep them; an older desktop's comparison
  says "Changed in fields this version of QAI can't show. Update QAI to see them."; field names are never reused.
- Update QAI to sync: while the update downloads the banner ends "The update is downloading." (no Restart to update);
  restart blocked: "Run <run name> is running. Restart QAI to update when it finishes."; `minDesktopVersion` is QAI Cloud
  configuration (no admin screen).

**Runs and results**
- Uploads are keyed by run and result id (safe to repeat); a failed upload retries at the next cloud check and keeps its
  state, without an error dialog; uploads waiting when QAI closed go up at the next check; why a run waits shows only on
  the Projects line. A running or paused run reports "last seen" at least once a minute; a multi-browser test uploads its
  result when every browser finished; a test deleted here still uploads its result (with its snapshot); a Viewer or no
  access makes uploads wait. A proof file uploads with its override.
- Teammates' screenshots: "not downloaded" notes per cause ("… Sign in to QAI Cloud to view them; the steps and evidence
  are here.", "… Update QAI to view them; …", "… You no longer have access to this cloud project; …"); part failed: "Some
  screenshots of this teammate's run couldn't be downloaded. Try again; the steps and evidence are here." with **Try
  again**; a run over 2 GB keeps its screenshots while it is the last opened; Back up everything leaves them out; a bug
  report offline shows "Screenshot not downloaded".
- Visual comparison: a baseline that fails to download falls back to the latest earlier replay with screenshots here; a step
  missing in the chosen replay uses the latest earlier replay that has it; Looks fine never changes the baseline.
- Tester (and Viewer) lock also covers Edit suite, Delete suite, Test data, Visual check ignore areas and Knowledge
  Upload, Load skill, Edit, Replace and Delete; an editor open when the lock applies refuses Save ("Discard your
  changes?" on leaving); offline the last known role stays. In 5.5 an account without a password here shows "Not set".
- Passwords: a safety pass runs before saving, copying a bug report or uploading; scripts and results recorded before
  BR-SECRET are cleaned at the first start of that version and before a project's Sync #1.

**Proposals for the developer** (to confirm; not product rules): file links expire within 15 minutes; daily backups with a
restore drill before go-live; releases roll back by redeploying the previous images with reversible migrations and a
backup first; a Sync review of 1,000 tests and 200 changed items loads in ≤ 5 s and commits in ≤ 10 s on 10 Mbit/s
(files excluded); a 10 KB change in a 100 MB skill moves ≤ 1 MB; server refusals are 401 (no or bad token), 403 (role,
with the messages above) and 404 ("Cloud project not found."), checked on every request, last-admin checks in the same
transaction.

## Prototype controls
One **Prototype** menu in every masthead, with a dashed outline so it never reads as a product feature:
**Open QAI Cloud / Open QAI Desktop** · **Acting as** (switch user; each user has their own desktop data, as if on their own
computer; someone added in Users gets a fresh desktop) · **Simulate offline** · **Demo scenarios** (each resets every desktop and
the cloud to a ready state and opens the right screen as the right person, e.g. scenario 7 as Nadia in QAI Cloud) ·
**End this person's sign-in** (D119: as the company would; the desktop then shows Sign in again) · **This desktop is out of date** (D122: QAI Cloud
needs the next QAI version; teammates have it; this desktop gets Update to sync and Restart to update).

Demo users: **Sam Tan** (Editor, default "you") · **Ali Rahman** (Editor; Tester in scenario 12) · **Nadia Lee** (Workspace admin, project Admin) ·
**Mei Wong** (Viewer) · **Omar Hassan** (Workspace viewer, in no project; D97). The current user's own actions read "you" in sync texts.

**Default world** (scenario 1, every scenario starts from it): Sam's desktop is the classic seed (`07` § Sample data); Sam
connected qcfixer.com (Sync #1: every suite, environment, platform, account and knowledge item, and ended runs' results); Ali got
the project from the cloud. **D93 team history**, dated relative to now so the dashboard always looks live
(`mock/dashboardSeed.ts`): Ali ran qcfixer.com four times in the last three weeks and synced the results each time (results only): 01–03 on UAT 19 days ago (SVC-05, HOME-03 failed), 09–12 on UAT
12 days ago (CNT-04 failed, WA-02 couldn't complete), 01 Navigation on **Prod** 5 days ago (NAV-07 failed), 01, 03, 09 on UAT 2
days ago (HOME-06, CNT-02, CNT-04 failed; HOME-08 overridden to Passed with proof). Sam has synced all of it, so his History and
latest statuses include Ali's runs. Ali also connected a second project, **Client Retail Portal** (cloud project created by Nadia;
Nadia Admin, Ali and Sam Editor, Mei Viewer; not on Sam's computer): 11 tests in 01 Catalogue, 02 Checkout, 03 Account; runs on SIT 30
and 22 days ago; CHK-04 is a known issue (RET-88); CAT-02 was edited after its last result (older version). So qcfixer.com has
failing tests and Client Retail Portal has not been tested for three weeks.

| # | Scenario | Opens as |
|---|---|---|
| 1 | Everything up to date | Sam · Projects |
| 2 | Updates from Ali: two suites changed, a new suite, a UAT URL, a knowledge document, three results | Sam · Projects |
| 3 | Sync with a conflict: send HOME-02, get an account's new username, choose for CNT-02 (both changed it) | Sam · Projects |
| 4 | Suite deleted by Ali while Sam edited it | Sam · Projects |
| 5 | Offline (Check again after turning it off) | Sam · Projects |
| 6 | Wrong overwrite → Sync history › Bring this version back → Sync | Sam · Projects |
| 7 | Admin creates an empty cloud project → an Editor connects a local project (Sync #1) | Nadia · QAI Cloud |
| 8 | Another Editor gets the project from the cloud | Ali · Projects |
| 9 | Connect blocked: the cloud project already has content | Ali · Projects |
| 10 | A new failure just came in (Ali synced FTR-06 failed an hour ago; Sam's project dashboard) | Sam · QAI Cloud |
| 11 | Management overview: Omar (Workspace viewer) sees every project read-only; no sync, no member changes (D97) | Omar · QAI Cloud |
| 12 | A Tester runs and reviews: Ali is a Tester in qcfixer.com; the library is locked on his computer (D106) | Ali · Projects |

## Acceptance (D95)
- Projects: sync line under each connected project; Check again; Sync (primary when something waits; not offline; not Viewers);
  ⋯ Sync history, Connect / Disconnect. No sync UI anywhere else on the desktop.
- Sync review: conflicts first with both versions and a choice each; to send / to get grouped by module with comparisons;
  no passwords (they stay on each computer); note; Sync disabled until every conflict has a choice; a stale review refused.
- Item by item: two people changing different suites, environments, platforms, accounts or knowledge items never conflict.
- Sync #n with who, when, note; Sync history with comparisons; Bring this version back.
- QAI Cloud: Dashboard · Suites · Runs · Environments · Knowledge · History · Members, read-only; C.1, C.3, C.4.
- Result decisions (D99, D117): Sam overrides his own synced result (link as proof) and Ali marks a Known issue on it; after
  their syncs both computers and QAI Cloud show the same override and mark; two copies of a result merge without
  conflict (every override kept, the newest applies; the newer Known issue change wins). Ali can't override Sam's result.
- Runs and scripts (D98): teammates' runs in Runs (Ran by, filter) and openable (every action except Override, D117); QAI Cloud › Runs lists every
  synced run and opens its full results read-only; scripts travel and never conflict (newest wins; dropped when the steps
  change); Not in a suite travels; badges stay on each computer; shared settings sync, the rest stay (D104).
- Connect sends everything as Sync #1; Get project from cloud brings everything.
- Dashboard (D93, D94): tiles, trend, status by suite, Needs attention, Not tested recently, activity; Environment filter with the
  mixing note; the same latest statuses as C.2 Suites.
- Scenarios 1–12 in the Prototype menu; checked by `api.cloud.test.ts`.
- Roles (D97): a Workspace viewer sees every project with a "Workspace viewer" chip, cannot sync, add members or create
  projects; a Workspace admin sets workspace roles in Users; the last Workspace admin stays.
