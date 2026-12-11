/**
 * D93: team history behind QAI Cloud › Dashboard (docs/16-cloud.md § Dashboard). Dated relative to "now" so the
 * dashboard always looks like a live team: Ali's regular runs on qcfixer.com (UAT and one Prod smoke run, an override;
 * results only), and a second project, Client Retail Portal, that nobody has tested for three weeks, with a known issue
 * and a test edited after its last result. Everything goes through the same sync engine the app uses (sync, connect).
 * Results are kept light (no actions, logs or AI thoughts) so the saved world stays small.
 */
import type { CcReason, FailReason, ID, Project, Result, Run, Status, TestCase } from '../types';
import { snapshotEnvironment } from '@/lib/runRules';
import { mockRunVersions, type MockDb } from './seed';
import { connectProject, desktopOf, syncProject } from './syncEngine';
import { ALI, MEI, NADIA, SAM, userName, userRunCode, type MockWorld } from './world';
import { scopeLabel } from '@/lib/runPlan';

const DAY = 86_400_000;
const QC = 'p-qcfixer';
export const RETAIL = 'p-retail';
export const CLOUD_RETAIL = 'cp-retail';

type Outcome = { status: Exclude<Status, 'not_run'>; reason?: FailReason | CcReason; found?: string; override?: { reason: string; proofLink: string } };

const at = (now: Date, daysAgo: number, hour = 9, minute = 0): string => {
  const d = new Date(now.getTime() - daysAgo * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};
const plus = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60_000).toISOString();

function library(db: MockDb, projectId: ID, prefixes: string[]): TestCase[] {
  const suiteIds = new Set(db.suites.filter((s) => s.projectId === projectId && prefixes.includes(s.idPrefix)).map((s) => s.id));
  return db.tests
    .filter((t) => t.projectId === projectId && t.location === 'suites' && t.suiteId !== null && suiteIds.has(t.suiteId))
    .sort((a, b) => a.testId.localeCompare(b.testId, undefined, { numeric: true }));
}

/** A finished AI run on someone's machine: one light result per test, outcomes by display ID (default Passed). */
function teamRun(w: MockWorld, userId: ID, projectId: ID, id: ID, envName: string, startedAt: string, tests: TestCase[], outcomes: Record<string, Outcome> = {}): Run {
  const db = desktopOf(w, userId);
  const project = db.projects.find((p) => p.id === projectId)!;
  const env = project.environments.find((e) => e.name === envName)!;
  const STEP_MS = 9_000;
  const total = tests.reduce((n, t) => n + Math.max(t.steps.length, 1) * STEP_MS, 0);
  const run: Run = {
    id,
    projectId,
    number: db.runs.filter((r) => r.projectId === projectId && !r.pulledAt).reduce((n, r) => Math.max(n, r.number), 0) + 1,
    environmentId: env.id,
    browsers: ['chrome'],
    viewport: { width: 1920, height: 1080 },
    environment: snapshotEnvironment(project, env.id),
    model: project.defaultModel,
    forceAi: false,
    state: 'completed',
    scopeLabel: scopeLabel(tests.map((t) => t.id), tests, db.suites), // as the run dialog names it ("3 suites", "01 Navigation")
    testIds: tests.map((t) => t.id),
    progress: { done: tests.length, total: tests.length },
    versions: mockRunVersions(['chrome']), // D135
    startedAt,
    finishedAt: plus(startedAt, Math.ceil(total / 60_000)),
    durationMs: total,
    cost: Math.round(tests.length * 6) / 100,
    ranBy: userName(w, userId),
    runCode: userRunCode(w, userId),
  };
  db.runs.push(run);
  for (const t of tests) {
    const o = outcomes[t.testId] ?? { status: 'passed' as const };
    const verdict: Status = o.override ? 'failed' : o.status;
    const stopAt = verdict === 'passed' ? -1 : t.steps.length - 1;
    const steps = t.steps.map((text, i) => ({
      index: i + 1,
      text,
      status: (i < stopAt || stopAt < 0 ? 'passed' : i === stopAt ? verdict : 'not_run') as Status,
      durationMs: STEP_MS,
      ...(i <= stopAt || stopAt < 0 ? { screenshotId: `shot-${id}-${t.id}-${i + 1}` } : {}),
      actions: [],
      notCompared: 'ai_run' as const,
    }));
    const result: Result = {
      id: `res-${id}-${t.id}`,
      runId: id,
      testId: t.id,
      testVersion: t.version,
      mode: 'ai',
      testSnapshot: { testId: t.testId, title: t.title },
      status: o.status,
      ...(o.reason && !o.override ? { reason: o.reason } : {}),
      aiVerdict: { status: verdict, ...(o.reason ? { reason: o.reason } : {}), confidence: o.override ? 'medium' : 'high' },
      perBrowser: [{ browser: 'chrome', status: o.status }],
      ...(verdict === 'failed' ? { failure: { stepIndex: steps.length, expected: t.expectedResult ?? 'As described', found: o.found ?? 'Something else' } } : {}),
      steps,
      cost: 0.06,
      durationMs: steps.length * STEP_MS,
      flags: {},
      stepsSource: 'test',
      ...(o.override ? { overrides: [{ status: 'passed' as const, reason: o.override.reason, proofLink: o.override.proofLink, by: userName(w, userId), byId: userId, at: plus(startedAt, 90) }] } : {}),
    };
    db.results.push(result);
  }
  return run;
}


/** qcfixer.com: Ali's runs over the last three weeks, synced as he went (results only). */
function qcfixerHistory(w: MockWorld, now: Date): void {
  const ali = desktopOf(w, ALI);
  const push = (when: string) => syncProject(w, ALI, QC, {}, when);

  // Week 3 ago: regression of the top menu and homepage on UAT.
  const r1 = at(now, 19);
  teamRun(w, ALI, QC, 'run-ali-h1', 'UAT', r1, library(ali, QC, ['NAV', 'SVC', 'HOME']), {
    'SVC-05': { status: 'failed', reason: 'product_bug', found: 'The Website Maintenance page shows a 404' },
    'HOME-03': { status: 'failed', reason: 'product_bug', found: 'The button scrolls to the footer instead of opening Contact Us' },
  });
  push(plus(r1, 60));

  // Two weeks ago: contact form, footer, chat and general pages.
  const r2 = at(now, 12, 10);
  teamRun(w, ALI, QC, 'run-ali-h2', 'UAT', r2, library(ali, QC, ['CNT', 'FTR', 'WA', 'GEN']), {
    'CNT-04': { status: 'failed', reason: 'needs_confirmation', found: 'The phone link opens WhatsApp instead of a tel: link' },
    'WA-02': { status: 'couldnt_complete', reason: 'environment_down', found: 'UAT returned 503 before the WhatsApp button loaded' },
  });
  push(plus(r2, 45));

  // Five days ago: navigation smoke test on Prod.
  const r3 = at(now, 5, 8, 30);
  teamRun(w, ALI, QC, 'run-ali-h3', 'Prod', r3, library(ali, QC, ['NAV']), {
    'NAV-07': { status: 'failed', reason: 'product_bug', found: 'On Prod the menu shows only three of the four groups (DIGITAL MARKETING is missing)' },
  });
  push(plus(r3, 30));

  // Two days ago: menu, homepage and contact form on UAT after the fixes.
  const r4 = at(now, 2, 9, 15);
  teamRun(w, ALI, QC, 'run-ali-h4', 'UAT', r4, library(ali, QC, ['NAV', 'HOME', 'CNT']), {
    'HOME-06': { status: 'failed', reason: 'product_bug', found: "'Founded In' stops at 2012" },
    'CNT-02': { status: 'failed', reason: 'product_bug', found: 'The form was sent with every field empty' },
    'CNT-04': { status: 'failed', reason: 'needs_confirmation', found: 'The phone link opens WhatsApp instead of a tel: link' },
    'HOME-08': { status: 'passed', reason: 'product_bug', override: { reason: 'Step names were reworded on purpose; the client approved the new wording.', proofLink: 'https://docs.example.com/client-approval/process-steps' } },
  });
  push(plus(r4, 40));
}

// ---------- Client Retail Portal: connected by Ali, not tested for three weeks ----------
const RETAIL_SUITES: { id: ID; name: string; prefix: string; tests: [string, string, string[], string][] }[] = [
  {
    id: 'suite-retail-cat',
    name: '01 Catalogue',
    prefix: 'CAT',
    tests: [
      ['CAT-01', 'Category page lists products', ['Open Women > Dresses.', 'Report the products shown.'], 'At least 12 products with a name, price and photo.'],
      ['CAT-02', 'Filter by size', ['Open Women > Dresses.', "Filter by size 'M'."], "Only products available in size M are listed."],
      ['CAT-03', 'Sort by price, low to high', ['Open Women > Dresses.', "Sort by 'Price: low to high'."], 'Products are ordered from the lowest price.'],
      ['CAT-04', 'Product page shows stock', ['Open the first product in Women > Dresses.'], 'Stock per size is shown.'],
    ],
  },
  {
    id: 'suite-retail-chk',
    name: '02 Checkout',
    prefix: 'CHK',
    tests: [
      ['CHK-01', 'Add to bag', ['Open a product.', "Choose a size and click 'Add to bag'."], 'The bag shows 1 item.'],
      ['CHK-02', 'Guest checkout', ['Add a product to the bag.', 'Check out as a guest with the test address.'], 'The payment step opens.'],
      ['CHK-03', 'Voucher code applies a discount', ['Add a product to the bag.', "Enter the voucher 'QATEST10'."], 'The total is 10% lower.'],
      ['CHK-04', 'Card payment with the test card', ['Check out as a guest.', 'Pay with the test card.'], 'An order confirmation with an order number.'],
    ],
  },
  {
    id: 'suite-retail-acc',
    name: '03 Account',
    prefix: 'ACC',
    tests: [
      ['ACC-01', 'Sign up', ['Open Sign up.', 'Create an account with a new test email.'], 'The account page opens.'],
      ['ACC-02', 'Order history', ['Log in as Customer.', 'Open Orders.'], 'Past orders are listed, newest first.'],
      ['ACC-03', 'Change the delivery address', ['Log in as Customer.', 'Change the default delivery address.'], 'The new address is saved.'],
    ],
  },
];

function retailProject(qc: Project, createdAt: string): Project {
  return {
    ...structuredClone(qc),
    id: RETAIL,
    name: 'Client Retail Portal',
    createdAt,
    environments: [
      { id: 'env-retail-sit', name: 'SIT' },
      { id: 'env-retail-uat', name: 'UAT' },
    ],
    platforms: [{ id: 'platform-retail-shop', name: 'Online shop', urls: { 'env-retail-sit': 'https://sit.shop.example.com', 'env-retail-uat': 'https://uat.shop.example.com' } }],
  };
}

function retailHistory(w: MockWorld, now: Date): void {
  const ali = desktopOf(w, ALI);
  const created = at(now, 34);
  w.cloud.projects.push({
    id: CLOUD_RETAIL,
    name: 'Client Retail Portal',
    createdAt: created,
    createdBy: NADIA,
    members: [
      { userId: NADIA, role: 'admin' },
      { userId: ALI, role: 'editor' },
      { userId: SAM, role: 'editor' },
      { userId: MEI, role: 'viewer' },
    ],
  });
  const qc = ali.projects.find((p) => p.id === QC)!;
  const { cloud: _cloud, ...base } = retailProject(qc, created);
  ali.projects.push(base);
  for (const s of RETAIL_SUITES) {
    ali.suites.push({ id: s.id, projectId: RETAIL, name: s.name, idPrefix: s.prefix });
    for (const [testId, title, steps, expectedResult] of s.tests) {
      ali.tests.push({
        id: `t-retail-${testId.toLowerCase()}`,
        projectId: RETAIL,
        suiteId: s.id,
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
        createdAt: created,
        updatedAt: created,
      });
    }
  }
  const r1 = at(now, 30, 14);
  teamRun(w, ALI, RETAIL, 'run-ali-retail-1', 'SIT', r1, library(ali, RETAIL, ['CAT', 'CHK', 'ACC']), {
    'CHK-03': { status: 'failed', reason: 'product_bug', found: 'The voucher is accepted but the total does not change' },
    'ACC-02': { status: 'couldnt_complete', reason: 'environment_down', found: 'Log in timed out on SIT' },
  });
  connectProject(w, ALI, RETAIL, CLOUD_RETAIL, plus(r1, 120));
  const r2 = at(now, 22, 11);
  teamRun(w, ALI, RETAIL, 'run-ali-retail-2', 'SIT', r2, library(ali, RETAIL, ['CAT', 'CHK']), {
    'CHK-04': { status: 'failed', reason: 'product_bug', found: 'The payment provider sandbox rejects the test card' },
  });
  // CHK-04 fails for a reported reason (known issue); CAT-02's expected result changes after its last result (older version).
  const marked = plus(r2, 90);
  // D116: Ali marked CHK-04's failed result as a known issue in Run results.
  const chk04Result = ali.results.find((r) => r.runId === 'run-ali-retail-2' && r.testId === 't-retail-chk-04');
  if (chk04Result) {
    const mark = { note: 'Payment sandbox rejects the test card; the client is fixing the sandbox.', ticketRef: 'RET-88' };
    chk04Result.knownIssue = { ...mark, markedAt: marked, by: userName(w, ALI), byId: ALI };
    chk04Result.knownIssueHistory = [{ ...mark, at: marked, by: userName(w, ALI), byId: ALI }];
  }
  const cat02 = ali.tests.find((t) => t.id === 't-retail-cat-02')!;
  cat02.expectedResult = 'Only products available in size M are listed, and the filter chip shows "Size: M".';
  cat02.version += 1;
  cat02.updatedAt = marked;
  syncProject(w, ALI, RETAIL, { note: 'CHK-04 known issue (RET-88); size filter chip' }, plus(r2, 100));
}

/** D93: add the team history to a world (called by createWorld, before Sam's final pull). */
export function addTeamHistory(w: MockWorld, now: Date): void {
  qcfixerHistory(w, now);
  retailHistory(w, now);
}

/** Demo scenario 14: Ali ran the footer on UAT an hour ago and pushed the results: one new failure. */
export function aliPushesNewFailure(w: MockWorld, now: Date): void {
  const ali = desktopOf(w, ALI);
  const started = new Date(now.getTime() - 70 * 60_000).toISOString();
  teamRun(w, ALI, QC, 'run-ali-new', 'UAT', started, library(ali, QC, ['FTR']), {
    'FTR-06': { status: 'failed', reason: 'product_bug', found: 'The Refund Policy page shows placeholder text (Lorem ipsum)' },
  });
  syncProject(w, ALI, QC, {}, plus(started, 40));
}
