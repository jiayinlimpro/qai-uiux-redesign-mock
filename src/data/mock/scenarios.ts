/**
 * D91: Prototype menu › Demo scenarios (docs/16-cloud.md). Each builds a whole world (every desktop and the cloud)
 * in a ready state, by acting as the demo users through the same sync engine the app uses.
 */
import type { GlobalSettings, ID, Result, Run, Status, TestCase } from '../types';
import { snapshotEnvironment } from '@/lib/runRules';
import { mockRunVersions, type MockDb } from './seed';
import { QC, createWorld } from './cloudSeed';
import { audit, checkCloud, connectProject, desktopOf, syncProject } from './syncEngine';
import { ALI, MEI, NADIA, OMAR, SAM, userName, userRunCode, type MockWorld } from './world';
import { aliPushesNewFailure } from './dashboardSeed';
import { changeEffect } from '@/lib/suiteRules';
import { scopeLabel } from '@/lib/runPlan';

/** Who a scenario opens as, and where (the UI turns this into a route). */
export interface ScenarioOpen {
  userId: ID;
  /** `projects`: QAI Desktop › Projects (where Sync lives, D95); `cloud`: QAI Cloud › Projects; `cloud-project`: a cloud project's Dashboard. */
  screen: 'projects' | 'cloud' | 'cloud-project';
  cloudProjectId?: ID;
}

export interface DemoScenario {
  id: number;
  title: string;
  /** What is set up and what to do next, shown in the menu. */
  description: string;
  open: ScenarioOpen;
}

const SAM_PROJECTS: ScenarioOpen = { userId: SAM, screen: 'projects' };

/** 16-cloud.md § Prototype controls (D95: one Sync per project on QAI Desktop › Projects). */
export const DEMO_SCENARIOS: DemoScenario[] = [
  { id: 1, title: 'Everything up to date', description: 'Sam and Ali have the same suites, environments and knowledge as the cloud.', open: SAM_PROJECTS },
  {
    id: 2,
    title: 'Updates from Ali',
    description: 'Ali changed two suites, added the suite 13 Careers, changed a UAT URL, added a knowledge document and ran three tests. Sync qcfixer.com to review and get it all.',
    open: SAM_PROJECTS,
  },
  {
    id: 3,
    title: 'Sync with a conflict',
    description: "Sam changed CNT-02 and HOME-02; Ali changed CNT-02 too, and an account's username, and synced first. Sync: send HOME-02, get the account, choose for CNT-02.",
    open: SAM_PROJECTS,
  },
  {
    id: 4,
    title: 'Suite deleted by Ali',
    description: 'Ali deleted 08 News Feed while Sam edited NWS-01. Sync: keep it with your version, or take the deletion.',
    open: SAM_PROJECTS,
  },
  {
    id: 5,
    title: 'Offline',
    description: "Sam is offline with a change in 03 Homepage; Ali synced after Sam's last check. Turn off Simulate offline, then Check again.",
    open: SAM_PROJECTS,
  },
  {
    id: 6,
    title: 'Wrong overwrite, recover',
    description: "Sam's Keep mine replaced Ali's change to CNT-02. Open Sync history, bring Ali's version back, then Sync.",
    open: SAM_PROJECTS,
  },
  {
    id: 7,
    title: 'Admin creates a cloud project, an Editor connects',
    description: 'As Nadia: New cloud project "Client HRMS", add Sam and Ali. Then as Sam: Projects › Client HRMS › ⋯ › Connect to cloud.',
    open: { userId: NADIA, screen: 'cloud' },
  },
  {
    id: 8,
    title: 'Another Editor gets the project',
    description: 'Sam connected Client HRMS. As Ali: Projects › Get project from cloud › Client HRMS.',
    open: { userId: ALI, screen: 'projects' },
  },
  {
    id: 9,
    title: 'Connect blocked: cloud project has content',
    description: "Ali has his own local Client HRMS. Connect to cloud is refused because Sam's project is already there; use Get project from cloud.",
    open: { userId: ALI, screen: 'projects' },
  },
  {
    id: 10,
    title: 'A new failure just came in',
    description: "Ali ran 10 Footer on UAT an hour ago and synced: FTR-06 failed. Sam's project Dashboard in QAI Cloud shows it first under Needs attention.",
    open: { userId: SAM, screen: 'cloud-project', cloudProjectId: 'cp-qcfixer' },
  },
  {
    id: 11,
    title: 'Management overview',
    description: 'Omar is a Workspace viewer: he sees every cloud project read-only without being a member of any, and cannot sync or manage members.',
    open: { userId: OMAR, screen: 'cloud' },
  },
  {
    id: 12,
    title: 'A Tester runs and reviews',
    description: "Ali is a Tester in qcfixer.com: he can run tests, override results and mark known issues, but changing suites, tests, environments or knowledge is locked on his computer.",
    open: { userId: ALI, screen: 'projects' },
  },
];

const minutesAgo = (now: Date, min: number) => new Date(now.getTime() - min * 60_000).toISOString();

function suiteIdOf(db: MockDb, prefix: string): ID {
  const s = db.suites.find((x) => x.projectId === QC && x.idPrefix === prefix);
  if (!s) throw new Error(`No suite with prefix ${prefix}`);
  return s.id;
}

function testOf(db: MockDb, displayId: string): TestCase {
  const t = db.tests.find((x) => x.projectId === QC && x.location === 'suites' && x.testId === displayId);
  if (!t) throw new Error(`No test ${displayId}`);
  return t;
}

/** A saved edit on someone's machine: the change, then a new version (BR-VERSION-01); the script resets as BR-SCRIPT-02 says. */
function edit(db: MockDb, displayId: string, at: string, change: (t: TestCase) => void): TestCase {
  const t = testOf(db, displayId);
  const before = structuredClone(t);
  change(t);
  if (changeEffect(before, t).resetScript && t.script.state === 'recorded') t.script = { state: 'reset' }; // BR-SCRIPT-02
  t.version += 1;
  t.updatedAt = at;
  return t;
}

function newTest(db: MockDb, suiteId: ID, id: ID, testId: string, title: string, steps: string[], expectedResult: string, at: string): TestCase {
  const t: TestCase = {
    id,
    projectId: QC,
    suiteId,
    location: 'suites',
    testId,
    title,
    steps,
    expectedResult,
    linkedKnowledge: [],
    version: 1,
    source: 'written',
    isNew: false,
    script: { state: 'none' },
    visual: { excluded: false, ignoreAreas: [] },
    createdAt: at,
    updatedAt: at,
  };
  db.tests.push(t);
  return t;
}

/** A finished AI run on someone's machine, with one result per test (built from an earlier result of the same suite). */
function addRun(w: MockWorld, userId: ID, id: ID, tests: { test: TestCase; status: Status }[], startedAt: string, finishedAt: string): Run {
  const db = desktopOf(w, userId);
  const project = db.projects.find((p) => p.id === QC)!;
  const uat = project.environments.find((e) => e.name === 'UAT')!;
  const run: Run = {
    id,
    projectId: QC,
    number: db.runs.filter((r) => r.projectId === QC && !r.pulledAt).reduce((n, r) => Math.max(n, r.number), 0) + 1,
    environmentId: uat.id,
    browsers: ['chrome'],
    viewport: { width: 1920, height: 1080 },
    environment: snapshotEnvironment(project, uat.id),
    model: project.defaultModel,
    forceAi: false,
    state: 'completed',
    scopeLabel: scopeLabel(tests.map((x) => x.test.id), tests.map((x) => x.test), db.suites),
    testIds: tests.map((x) => x.test.id),
    progress: { done: tests.length, total: tests.length },
    versions: mockRunVersions(['chrome']), // D135
    startedAt,
    finishedAt,
    durationMs: new Date(finishedAt).getTime() - new Date(startedAt).getTime(),
    cost: 0.07 * tests.length,
    ranBy: userName(w, userId),
    runCode: userRunCode(w, userId),
  };
  db.runs.push(run);
  for (const { test, status } of tests) {
    const template = db.results.find((r) => r.testId === test.id) ?? db.results.find((r) => db.tests.some((t) => t.id === r.testId && t.suiteId === test.suiteId))!;
    const failed = status === 'failed';
    const steps = test.steps.map((text, i) => ({
      index: i + 1,
      text,
      status: (failed && i === test.steps.length - 1 ? 'failed' : 'passed') as Status,
      durationMs: 12_000,
      screenshotId: `shot-${id}-${test.id}-${i + 1}`,
      actions: [],
      notCompared: 'ai_run' as const,
    }));
    const result: Result = {
      id: `res-${id}-${test.id}`,
      runId: id,
      testId: test.id,
      testVersion: test.version,
      mode: 'ai',
      testSnapshot: { testId: test.testId, title: test.title },
      status,
      ...(failed ? { reason: 'product_bug' as const } : {}),
      aiVerdict: { status, ...(failed ? { reason: 'product_bug' as const } : {}), confidence: 'high' },
      perBrowser: [{ browser: 'chrome', status }],
      ...(failed ? { failure: { stepIndex: steps.length, expected: test.expectedResult ?? 'As described', found: 'Only one message for the whole form' } } : {}),
      steps,
      cost: 0.07,
      durationMs: steps.length * 12_000,
      flags: {},
      stepsSource: template?.stepsSource ?? 'test',
    };
    db.results.push(result);
  }
  return run;
}

/** Scenario 2: Ali changed two suites, added one, changed a UAT URL, added a knowledge document, ran three tests and synced. */
function aliSyncsUpdates(w: MockWorld, now: Date): void {
  const ali = desktopOf(w, ALI);
  const cnt = suiteIdOf(ali, 'CNT');
  const editedAt = minutesAgo(now, 120);
  const cnt02 = edit(ali, 'CNT-02', editedAt, (t) => {
    t.steps = [...t.steps, 'Check that each required field shows its own message under the field, not one message for the whole form.'];
  });
  const cnt05 = newTest(
    ali,
    cnt,
    't-ali-cnt-05',
    'CNT-05',
    'Contact form thanks the sender after sending',
    ["Click 'Contact Us' in the header.", "Fill every required field with 'QA Test - please ignore' values and send the form.", 'Report the message shown after sending.'],
    'A thank-you message confirms the form was sent.',
    editedAt,
  );
  edit(ali, 'NAV-03', editedAt, (t) => {
    t.expectedResult = "The Our Process page opens and 'Our Process' is highlighted in the header menu.";
  });
  ali.suites.push({ id: 'suite-careers', projectId: QC, name: '13 Careers', idPrefix: 'CAR' });
  newTest(ali, 'suite-careers', 't-ali-car-01', 'CAR-01', 'Careers page lists open positions', ['Open the Careers page from the footer.', 'Report every open position listed.'], 'At least one open position with a title and location.', editedAt);
  newTest(ali, 'suite-careers', 't-ali-car-02', 'CAR-02', 'Apply opens the application form', ['Open the Careers page from the footer.', "Click 'Apply' on the first position.", 'Report what opens.'], 'An application form opens with name, email and CV upload.', editedAt);
  const admin = ali.projects.find((p) => p.id === QC)!.platforms.find((p) => p.name === 'Admin portal')!;
  admin.urls['env-uat'] = 'https://uat-admin2.qcfixer.com';
  ali.knowledge.push({ id: 'k-ali-frs-12', projectId: QC, kind: 'document', docType: 'frs', name: 'Contact form FRS v1.2.pdf', scope: { kind: 'suite', suiteId: cnt }, uploadedAt: editedAt });
  addRun(
    w,
    ALI,
    'run-ali-1',
    [
      { test: testOf(ali, 'CNT-01'), status: 'passed' },
      { test: cnt02, status: 'failed' },
      { test: cnt05, status: 'passed' },
    ],
    minutesAgo(now, 95),
    minutesAgo(now, 82),
  );
  syncProject(w, ALI, QC, { note: 'Contact form checks updated for FRS v1.2; new Careers suite; new admin UAT address' }, minutesAgo(now, 40));
}

// ---------- Client HRMS (scenarios 7-9) ----------
const HRMS = 'p-hrms';
const HRMS_SUITES: { id: ID; name: string; prefix: string; tests: [string, string, string[], string][] }[] = [
  {
    id: 'suite-hrms-lgn',
    name: '01 Login',
    prefix: 'LGN',
    tests: [
      ['LGN-01', 'Employee logs in', ['Open the HR portal.', 'Log in as Employee.'], 'The dashboard shows the employee name.'],
      ['LGN-02', 'Wrong password shows an error', ['Open the HR portal.', "Log in as Employee with the password 'wrong'."], 'An error says the email or password is wrong.'],
      ['LGN-03', 'Forgot password sends a reset link', ["Click 'Forgot password'.", "Enter the Employee's email and send."], 'A message says a reset link was sent.'],
    ],
  },
  {
    id: 'suite-hrms-lv',
    name: '02 Leave',
    prefix: 'LV',
    tests: [
      ['LV-01', 'Apply for annual leave', ['Log in as Employee.', 'Apply for 2 days of annual leave next month.'], 'The request shows as Pending.'],
      ['LV-02', 'Manager approves leave', ['Log in as Manager.', "Approve the employee's pending leave."], 'The request shows as Approved.'],
      ['LV-03', 'Balance updates after approval', ['Log in as Employee.', 'Open Leave balance.'], 'Annual leave is 2 days lower.'],
      ['LV-04', 'More days than the balance are refused', ['Log in as Employee.', 'Apply for 40 days of annual leave.'], 'An error says the balance is too low.'],
    ],
  },
  {
    id: 'suite-hrms-pay',
    name: '03 Payroll',
    prefix: 'PAY',
    tests: [
      ['PAY-01', "Employee sees this month's payslip", ['Log in as Employee.', 'Open Payslips.'], "This month's payslip is listed."],
      ['PAY-02', 'Download a payslip as PDF', ['Log in as Employee.', "Open this month's payslip and download it."], 'A PDF downloads.'],
      ['PAY-03', 'HR runs payroll for the month', ['Log in as HR.', 'Run payroll for this month.'], 'Payroll shows as Completed.'],
    ],
  },
];

function hrmsTest(projectId: ID, suiteId: ID, id: ID, testId: string, title: string, steps: string[], expectedResult: string, at: string): TestCase {
  return {
    id,
    projectId,
    suiteId,
    location: 'suites',
    testId,
    title,
    steps,
    expectedResult,
    linkedKnowledge: [],
    version: 1,
    source: 'written',
    isNew: false,
    script: { state: 'none' },
    visual: { excluded: false, ignoreAreas: [] },
    createdAt: at,
    updatedAt: at,
  };
}

/** Sam's local Client HRMS gets its three suites (the classic seed leaves it empty). */
function addHrmsSuites(db: MockDb, at: string): void {
  for (const s of HRMS_SUITES) {
    db.suites.push({ id: s.id, projectId: HRMS, name: s.name, idPrefix: s.prefix });
    for (const [testId, title, steps, expected] of s.tests) db.tests.push(hrmsTest(HRMS, s.id, `t-hrms-${testId.toLowerCase()}`, testId, title, steps, expected, at));
  }
}

/** Nadia created the cloud project Client HRMS (empty) with Sam and Ali as Editors and Mei as Viewer. */
function addHrmsCloudProject(w: MockWorld, at: string): ID {
  const id = 'cp-hrms';
  w.cloud.projects.push({
    id,
    name: 'Client HRMS',
    createdAt: at,
    createdBy: NADIA,
    members: [
      { userId: NADIA, role: 'admin' },
      { userId: SAM, role: 'editor' },
      { userId: ALI, role: 'editor' },
      { userId: MEI, role: 'viewer' },
    ],
  });
  return id;
}

/**
 * `keepSettings`: each person's global settings (AI providers, theme) from the world being replaced, so a reset never
 * sends anyone back to Welcome or changes their theme. A desktop without providers gets the first one that has some.
 */
export function buildScenario(id: number, now: Date = new Date(), keepSettings?: Record<ID, GlobalSettings>): { world: MockWorld; open: ScenarioOpen } {
  const scenario = DEMO_SCENARIOS.find((x) => x.id === id);
  if (!scenario) throw new Error(`Unknown demo scenario ${id}`);
  const iso = now.toISOString();
  const ago = (min: number) => minutesAgo(now, min);
  const w = createWorld(iso);
  if (keepSettings) {
    const fallback = Object.values(keepSettings).find((g) => g.providers.length > 0);
    for (const [userId, db] of Object.entries(w.desktops)) {
      const own = keepSettings[userId];
      const settings = own && own.providers.length > 0 ? own : fallback ? { ...fallback, theme: own?.theme ?? fallback.theme } : own;
      if (settings) db.globalSettings = structuredClone(settings);
    }
  }
  const sam = desktopOf(w, SAM);
  const ali = desktopOf(w, ALI);
  const samEdits = (displayId: string, at: string) =>
    edit(sam, displayId, at, (t) => {
      t.title = `${t.title} (checked on mobile too)`;
    });
  const aliEditsCnt02 = (at: string) =>
    edit(ali, 'CNT-02', at, (t) => {
      t.steps = [...t.steps, 'Check that each required field shows its own message under the field.'];
    });
  const sync = (userId: ID, at: string, opts: Parameters<typeof syncProject>[3] = {}) => syncProject(w, userId, QC, opts, at);
  switch (id) {
    case 1:
      break;
    case 2:
      aliSyncsUpdates(w, now);
      break;
    case 3:
      samEdits('CNT-02', ago(60)); // D102: a conflict is the same test changed on both sides
      samEdits('HOME-02', ago(55));
      checkCloud(w, SAM, QC, ago(50));
      aliEditsCnt02(ago(40));
      ali.accounts.find((a) => a.id === 'acc-customer')!.username = 'qa.customer2@qcfixer.test'; // D103: passwords don't travel; a username does
      sync(ALI, ago(20), { note: 'Required field messages under each field; new customer account' });
      break;
    case 4: {
      samEdits('NWS-01', ago(60));
      const nws = suiteIdOf(ali, 'NWS');
      ali.tests = ali.tests.filter((t) => t.suiteId !== nws);
      ali.suites = ali.suites.filter((s) => s.id !== nws);
      sync(ALI, ago(30), { note: 'News Feed page was removed from the site' });
      break;
    }
    case 5: {
      edit(sam, 'HOME-01', ago(30), (t) => {
        t.title = `${t.title} (all words)`;
      });
      checkCloud(w, SAM, QC, ago(25));
      edit(ali, 'NAV-05', ago(15), (t) => {
        t.expectedResult = 'The News Feed page opens and lists the latest posts, newest first.';
      });
      sync(ALI, ago(10), { note: 'News Feed: newest first' });
      sam.offline = true;
      break;
    }
    case 6: {
      samEdits('CNT-02', ago(110)); // D102: the same test as Ali, so Keep mine overwrites his change
      aliEditsCnt02(ago(100));
      newTest(ali, suiteIdOf(ali, 'CNT'), 't-ali-cnt-05', 'CNT-05', 'Contact form thanks the sender after sending', ["Click 'Contact Us' in the header.", 'Fill every required field and send the form.', 'Report the message shown after sending.'], 'A thank-you message confirms the form was sent.', ago(100));
      sync(ALI, ago(90), { note: 'Field messages; new thank-you check CNT-05' });
      sync(SAM, ago(60), { note: 'Mobile checks', resolutions: { 'test:t-cnt-02': 'keep_mine' } });
      sync(ALI, iso);
      break;
    }
    case 7:
    case 8:
    case 9: {
      addHrmsSuites(sam, ago(240));
      if (id === 7) break;
      const cp = addHrmsCloudProject(w, ago(120));
      connectProject(w, SAM, HRMS, cp, ago(60));
      if (id === 8) break;
      const own = structuredClone(sam.projects.find((p) => p.id === HRMS)!);
      delete own.cloud;
      ali.projects.push({ ...own, id: 'p-hrms-ali' });
      ali.suites.push({ id: 'suite-ali-hrms-lgn', projectId: 'p-hrms-ali', name: '01 Login', idPrefix: 'LGN' });
      ali.tests.push(hrmsTest('p-hrms-ali', 'suite-ali-hrms-lgn', 't-ali-lgn-01', 'LGN-01', 'Log in to the HR portal', ['Open the HR portal.', 'Log in as Employee.'], 'The dashboard opens.', ago(300)));
      break;
    }
    case 10:
      aliPushesNewFailure(w, now);
      break;
    case 12: {
      // D106: Ali becomes a Tester in qcfixer.com.
      const cp = w.cloud.projects.find((p) => p.id === 'cp-qcfixer');
      const m = cp?.members.find((x) => x.userId === ALI);
      if (cp && m) {
        audit(w, cp.createdBy, now.toISOString(), { action: 'member_role_changed', cloudProjectId: cp.id, projectName: cp.name, targetId: ALI, targetName: userName(w, ALI), fromRole: m.role, role: 'tester' }); // D128
        m.role = 'tester';
      }
      break;
    }
  }
  // The person it opens as sees a fresh status (offline: the last known one stays).
  const opener = desktopOf(w, scenario.open.userId);
  if (opener.projects.some((p) => p.id === QC && p.cloud) && !opener.offline) checkCloud(w, scenario.open.userId, QC, iso);
  w.currentUserId = scenario.open.userId;
  return { world: w, open: scenario.open };
}
