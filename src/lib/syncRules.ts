/**
 * Cloud sync rules (D91, D95, docs/16-cloud.md, BR-SYNC). Pure functions: what travels, what changed, which way each
 * item goes in a sync (send, get, conflict), how differences read, and how teammates' runs are named.
 */
import type {
  AccountContent,
  EnvironmentContent,
  ID,
  KnowledgeContent,
  PlatformContent,
  ProjectSyncStatus,
  Result,
  Run,
  ScriptContent,
  SettingsContent,
  Suite,
  SuiteContent,
  SuiteItemContent,
  TestContent,
  SyncChange,
  SyncContent,
  SyncItem,
  SyncKind,
  SyncModule,
  SyncedTest,
  TestCase,
} from '@/data/types';
import { formatClock, formatDate, formatStarted, plural } from './format';

// ---------- what travels (BR-SYNC-01) ----------
/** A library test as it travels. Linked knowledge by id: knowledge items sync too (D95). */
export function toSyncedTest(t: TestCase): SyncedTest {
  const out: SyncedTest = {
    id: t.id,
    testId: t.testId,
    title: t.title,
    steps: [...t.steps],
    version: t.version,
    source: t.source,
    visual: structuredClone(t.visual),
    linkedKnowledge: [...t.linkedKnowledge].sort(),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
  if (t.description !== undefined) out.description = t.description;
  if (t.preconditions !== undefined) out.preconditions = t.preconditions;
  if (t.expectedResult !== undefined) out.expectedResult = t.expectedResult;
  if (t.expectedKeywords !== undefined) out.expectedKeywords = t.expectedKeywords;
  if (t.startPage !== undefined) out.startPage = t.startPage;
  if (t.browserPreference !== undefined) out.browserPreference = [...t.browserPreference];
  if (t.testData !== undefined) out.testData = structuredClone(t.testData);
  if (t.clonedFromId !== undefined) out.clonedFromId = t.clonedFromId;
  return out;
}

/** D98: Not in a suite travels as one more suite item with this id (its tests have no suite; BR-SYNC-01). */
export const NO_SUITE_ID = 'not-in-a-suite';
export const NO_SUITE_NAME = 'Not in a suite';

/**
 * BR-SCRIPT-02, BR-SYNC-18 (D98): a fingerprint of the fields a script depends on (steps, preconditions, expected
 * result, expected keywords, test data fields, the recorded row). Equal fingerprints: the script still fits the test.
 */
export function scriptBasis(t: Pick<SyncedTest, 'steps' | 'preconditions' | 'expectedResult' | 'expectedKeywords' | 'testData'>): string {
  const row1 = t.testData?.rows.find((r) => r.index === 1);
  return stable({
    steps: t.steps,
    preconditions: t.preconditions ?? '',
    expectedResult: t.expectedResult ?? '',
    expectedKeywords: t.expectedKeywords ?? '',
    fields: t.testData?.fields ?? [],
    row1: row1 ? { values: row1.values, expected: row1.expected, pageShows: row1.pageShows } : null,
  });
}

/** BR-SYNC-18 (D98): a test's script as it travels, or undefined when it has none (Recorded is valid by BR-SCRIPT-02). */
export function toScriptContent(t: Pick<TestCase, 'id' | 'createdAt' | 'script' | 'steps' | 'preconditions' | 'expectedResult' | 'expectedKeywords' | 'testData'>): ScriptContent | undefined {
  if (t.script.state !== 'recorded') return undefined;
  // Older scripts have no recorded version or time: leave the version out and use the test's creation, so they stay stable.
  const out: ScriptContent = { testId: t.id, basis: scriptBasis(t), at: t.script.at ?? t.createdAt };
  if (t.script.version !== undefined) out.version = t.script.version;
  if (t.script.by) out.by = t.script.by;
  if (t.script.fromRunId) out.fromRunId = t.script.fromRunId;
  return out;
}

/**
 * BR-SYNC-18 (D98): a script never conflicts. Both sides have one: the newest recording wins. Only the cloud has one:
 * get it (it is taken only if it fits this computer's steps). Only this computer has one (the cloud dropped its own
 * because the steps changed): send it. A computer never sends a removal; the cloud drops scripts whose steps changed.
 */
export function scriptDirection(here: ScriptContent | undefined, cloud: { removed: boolean; recordedAt?: string }): 'send' | 'get' {
  if (!here) return 'get';
  if (cloud.removed) return 'send';
  return here.at > (cloud.recordedAt ?? '') ? 'send' : 'get';
}

/** D102: a library test as it travels: its synced fields and its suite. */
export function toTestContent(t: TestCase): TestContent {
  return { ...toSyncedTest(t), suiteId: t.suiteId };
}

/** A suite with its library tests, sorted by internal id so two copies compare equal (comparisons, QAI Cloud views). */
export function toSuiteContent(suite: Pick<Suite, 'name' | 'idPrefix'>, tests: TestCase[]): SuiteContent {
  return {
    name: suite.name,
    idPrefix: suite.idPrefix,
    tests: tests.map(toSyncedTest).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

/** JSON with sorted keys and without undefined, so equal content gives equal text. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
    return `{${entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** BR-SYNC-02: two copies of a test are the same when every synced field matches (`updatedAt` ignored). */
export function sameTest(a: SyncedTest, b: SyncedTest): boolean {
  const { updatedAt: _a, ...x } = a;
  const { updatedAt: _b, ...y } = b;
  return stable(x) === stable(y);
}

export interface ContentChanges {
  added: string[];
  changed: string[];
  removed: string[];
  /** Name or ID prefix changed. */
  renamed: boolean;
}

/** What changed from `base` to `current` (display test IDs, sorted). Either side absent = the suite is new or deleted. */
export function contentChanges(base: SuiteContent | undefined, current: SuiteContent | undefined): ContentChanges {
  const b = new Map((base?.tests ?? []).map((t) => [t.id, t]));
  const c = new Map((current?.tests ?? []).map((t) => [t.id, t]));
  const byId = (xs: string[]) => xs.sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
  return {
    added: byId([...c.values()].filter((t) => !b.has(t.id)).map((t) => t.testId)),
    changed: byId([...c.values()].filter((t) => b.has(t.id) && !sameTest(b.get(t.id)!, t)).map((t) => t.testId)),
    removed: byId([...b.values()].filter((t) => !c.has(t.id)).map((t) => t.testId)),
    renamed: Boolean(base && current && (base.name !== current.name || base.idPrefix !== current.idPrefix)),
  };
}

/** BR-SYNC-02: content changed here (including a suite new here or deleted here). */
export function hasContentChanges(base: SuiteContent | undefined, current: SuiteContent | undefined): boolean {
  if (!base || !current) return Boolean(base) !== Boolean(current);
  const ch = contentChanges(base, current);
  return ch.renamed || ch.added.length + ch.changed.length + ch.removed.length > 0;
}

/** "2 changed, 1 added, 1 removed, renamed" (only the parts that are there). */
export function changesText(c: Pick<ContentChanges, 'added' | 'changed' | 'removed'> & { renamed?: boolean }): string {
  return [c.changed.length && `${c.changed.length} changed`, c.added.length && `${c.added.length} added`, c.removed.length && `${c.removed.length} removed`, c.renamed && 'renamed']
    .filter(Boolean)
    .join(', ');
}

/** Names the current user "you" in sync texts; everyone else by name. */
export const personName = (name: string, me: string) => (name === me ? 'you' : name);

// ---------- items and modules (D95, BR-SYNC-01, BR-SYNC-02) ----------
/** "suite:suite-9", "account:acc-admin". */
export const itemKey = (kind: SyncKind, itemId: ID) => `${kind}:${itemId}`;
export function parseItemKey(key: string): { kind: SyncKind; itemId: ID } {
  const i = key.indexOf(':');
  return { kind: key.slice(0, i) as SyncKind, itemId: key.slice(i + 1) };
}
export const moduleOf: Record<SyncKind, SyncModule> = { suite: 'suites', test: 'suites', environment: 'environments', platform: 'environments', account: 'environments', knowledge: 'knowledge', script: 'scripts', settings: 'settings' };
export const moduleLabels: Record<SyncModule, string> = { suites: 'Suites', environments: 'Environments', knowledge: 'Knowledge', scripts: 'Scripts', settings: 'Project settings' };
export const MODULES: readonly SyncModule[] = ['suites', 'environments', 'knowledge', 'scripts', 'settings'];
export const kindLabels: Record<SyncKind, string> = { suite: 'Suite', test: 'Test case', environment: 'Environment', platform: 'Platform', account: 'Account', knowledge: 'Knowledge item', script: 'Script', settings: 'Shared settings' };
/** D104: the one shared-settings item of a project. */
export const SETTINGS_ID = 'project';

/** D104: the project settings that are shared with the team. */
export const toSettingsContent = (settings: { visualComparison: boolean; runDefaults: { maxAiSteps: number; maxActionsPerStep: number } }): SettingsContent => ({
  visualComparison: settings.visualComparison,
  maxAiSteps: settings.runDefaults.maxAiSteps,
  maxActionsPerStep: settings.runDefaults.maxActionsPerStep,
});

/** A fingerprint of an item's synced content: equal content, equal text (a test's `updatedAt` ignored). */
export function contentHash(kind: SyncKind, content: SyncContent): string {
  if (kind !== 'test') return stable(content);
  const { updatedAt: _u, ...t } = content as TestContent;
  return stable(t);
}

/** BR-SYNC-02: two copies of an item are the same when every synced field matches (a test's `updatedAt` ignored). */
export function sameContent(kind: SyncKind, a: SyncContent | undefined, b: SyncContent | undefined): boolean {
  if (!a || !b) return !a && !b;
  return contentHash(kind, a) === contentHash(kind, b);
}

/** What a review showed, so Sync can refuse when the cloud or this computer changed since (BR-SYNC-06). */
export function reviewToken(s: SyncCounts): string {
  return stable({
    items: s.items.map((i) => [i.key, i.direction, i.change, i.cloud?.sync ?? 0]).sort(),
    send: s.resultsToSend,
    get: s.resultsToGet,
    ...(s.decisionsToSend || s.decisionsToGet ? { decisions: [s.decisionsToSend ?? 0, s.decisionsToGet ?? 0] } : {}),
  });
}

/** From `before` to `after`: an item new, removed or changed (undefined when the same). */
export function changeOf(kind: SyncKind, before: SyncContent | undefined, after: SyncContent | undefined): SyncChange['change'] | undefined {
  if (!before && after) return 'added';
  if (before && !after) return 'removed';
  return sameContent(kind, before, after) ? undefined : 'changed';
}

/**
 * BR-SYNC-02 (D95): which way an item goes in a sync. Changed here and the cloud has a newer revision → conflict (unless
 * both now hold the same content); changed here → send; newer in the cloud → get; otherwise nothing.
 */
export function syncDirection(i: { changedHere: boolean; cloudMovedOn: boolean; sameAsCloud: boolean }): SyncItem['direction'] | null {
  if (i.changedHere && i.cloudMovedOn) return i.sameAsCloud ? null : 'conflict';
  if (i.changedHere) return 'send';
  if (i.cloudMovedOn) return 'get';
  return null;
}

/** Context to name things inside items (environments, platforms, suites, tests, knowledge items by id). */
export interface NameContext {
  environment: (id: ID) => string | undefined;
  platform: (id: ID) => string | undefined;
  suite: (id: ID) => string | undefined;
  test: (id: ID) => string | undefined;
  knowledge: (id: ID) => string | undefined;
}

/** An item's name as people read it: "09 Contact Us", "UAT", "Customer website", "Admin · Admin portal · UAT", "FRS.pdf". */
export function itemName(kind: SyncKind, content: SyncContent, ctx: NameContext): string {
  switch (kind) {
    case 'suite':
      return (content as SuiteItemContent).name;
    case 'test': {
      const t = content as TestContent;
      return `${t.testId} · ${t.title}`;
    }
    case 'environment':
      return (content as EnvironmentContent).name;
    case 'platform':
      return (content as PlatformContent).name;
    case 'account': {
      const a = content as AccountContent;
      return [a.role, ctx.platform(a.platformId), ctx.environment(a.environmentId)].filter(Boolean).join(' · ');
    }
    case 'knowledge':
      return (content as KnowledgeContent).name;
    case 'script': {
      const sc = content as ScriptContent;
      return ctx.test(sc.testId) ?? 'A removed test';
    }
    case 'settings':
      return 'Shared settings';
  }
}

const docTypeLabels = { frs: 'FRS', user_stories: 'User stories', other: 'Other' } as const;
const skillKindLabels = { instructions: 'Instructions', codebase: 'Codebase', reference: 'Reference' } as const;
const usedByLabels = { runs: 'Runs', ai_explore: 'AI explore' } as const;

/** An environment, platform, account or knowledge item as labelled fields (sync review, Sync history, QAI Cloud). */
export function itemFields(kind: Exclude<SyncKind, 'test'>, content: SyncContent, ctx: NameContext): { label: string; value: string }[] {
  switch (kind) {
    case 'suite': {
      const s = content as SuiteItemContent;
      return [
        { label: 'Name', value: s.name },
        { label: 'ID prefix', value: s.idPrefix },
      ];
    }
    case 'environment':
      return [{ label: 'Name', value: (content as EnvironmentContent).name }, { label: 'Position', value: String((content as EnvironmentContent).order + 1) }];
    case 'platform': {
      const p = content as PlatformContent;
      return [
        { label: 'Name', value: p.name },
        ...Object.entries(p.urls).map(([envId, url]) => ({ label: `URL · ${ctx.environment(envId) ?? 'an environment'}`, value: url ?? '' })),
        { label: 'Position', value: String(p.order + 1) },
      ];
    }
    case 'account': {
      const a = content as AccountContent;
      return [
        { label: 'Role', value: a.role },
        { label: 'Platform', value: ctx.platform(a.platformId) ?? '' },
        { label: 'Environment', value: ctx.environment(a.environmentId) ?? '' },
        { label: 'Username', value: a.username },
      ];
    }
    case 'knowledge': {
      const k = content as KnowledgeContent;
      const scope = k.scope.kind === 'project' ? 'Whole project' : k.scope.kind === 'suite' ? `Suite: ${ctx.suite(k.scope.suiteId) ?? 'a suite'}` : `Test: ${ctx.test(k.scope.testId) ?? 'a test'}`;
      return [
        { label: 'Name', value: k.name },
        { label: 'Type', value: k.kind === 'document' ? `Document · ${docTypeLabels[k.docType ?? 'other']}` : `Skill · ${skillKindLabels[k.skillKind ?? 'instructions']}` },
        { label: 'Applies to', value: scope },
        { label: 'Used by', value: (k.usedBy ?? []).map((u) => usedByLabels[u]).join(', ') },
        { label: 'File', value: `Uploaded ${formatDate(k.uploadedAt)}` },
      ];
    }
    case 'script': {
      const sc = content as ScriptContent;
      return [
        { label: 'Recorded on', value: sc.version !== undefined ? `v${sc.version} of the test` : 'Not recorded' },
        { label: 'Recorded', value: `${formatDate(sc.at)}, ${formatClock(sc.at)}${sc.by ? ` by ${sc.by}` : ''}` },
        { label: 'From', value: sc.fromRunId ? 'A passing AI run' : 'AI explore' },
      ];
    }
    case 'settings': {
      const s = content as SettingsContent;
      return [
        { label: 'Visual comparison', value: s.visualComparison ? 'On' : 'Off' },
        { label: 'Max AI steps per test', value: String(s.maxAiSteps) },
        { label: 'Max actions per step', value: String(s.maxActionsPerStep) },
      ];
    }
  }
}

/** Two states of a non-suite item side by side, field by field (a side may be missing: added or removed). */
export function itemDiff(kind: Exclude<SyncKind, 'test'>, left: SyncContent | undefined, right: SyncContent | undefined, ctx: NameContext): DiffField[] {
  const l = new Map((left ? itemFields(kind, left, ctx) : []).map((f) => [f.label, f.value]));
  const r = new Map((right ? itemFields(kind, right, ctx) : []).map((f) => [f.label, f.value]));
  const labels = [...new Set([...l.keys(), ...r.keys()])];
  return labels.map((label) => {
    const mine = l.get(label) ?? '';
    const cloud = r.get(label) ?? '';
    return { label, mine, cloud, changed: Boolean(left && right) && mine !== cloud };
  });
}

/** "1 suite, Environments, 2 knowledge items, 3 scripts" (what a list of items or changes touches). */
export function itemsText(items: Pick<SyncItem, 'kind'>[]): string {
  const suites = items.filter((i) => i.kind === 'suite').length;
  const tests = items.filter((i) => i.kind === 'test').length;
  const env = items.some((i) => moduleOf[i.kind] === 'environments');
  const knowledge = items.filter((i) => i.kind === 'knowledge').length;
  const scripts = items.filter((i) => i.kind === 'script').length;
  const settings = items.some((i) => i.kind === 'settings');
  return [suites && plural(suites, 'suite'), tests && plural(tests, 'test case'), env && 'Environments', knowledge && plural(knowledge, 'knowledge item'), scripts && plural(scripts, 'script'), settings && 'Project settings']
    .filter(Boolean)
    .join(', ');
}

/** What the sync summaries count. D99: result decisions are optional here so older callers still fit. */
export type SyncCounts = Pick<ProjectSyncStatus, 'items' | 'resultsToSend' | 'resultsToGet'> & Partial<Pick<ProjectSyncStatus, 'decisionsToSend' | 'decisionsToGet'>>;

/**
 * Projects list (D95): "Up to date" · "3 to send · 2 to get · 1 conflict". Results count as one each way, and so do
 * scripts (D98: they are recorded by runs, many at a time) and result decisions (D99).
 */
export function projectSyncText(s: SyncCounts): string {
  const c = projectSyncCounts(s);
  const parts = [c.send && `${c.send} to send`, c.get && `${c.get} to get`, c.conflicts && plural(c.conflicts, 'conflict')].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Up to date';
}

/** The numbers behind projectSyncText, so the Projects line can put ↑ / ↓ next to the words (D114). */
export function projectSyncCounts(s: SyncCounts): { send: number; get: number; conflicts: number } {
  const n = (d: SyncItem['direction']) => s.items.filter((i) => i.direction === d && i.kind !== 'script').length;
  const scripts = (d: SyncItem['direction']) => (s.items.some((i) => i.direction === d && i.kind === 'script') ? 1 : 0);
  return {
    send: n('send') + scripts('send') + (s.resultsToSend > 0 ? 1 : 0) + ((s.decisionsToSend ?? 0) > 0 ? 1 : 0),
    get: n('get') + scripts('get') + (s.resultsToGet > 0 ? 1 : 0) + ((s.decisionsToGet ?? 0) > 0 ? 1 : 0),
    conflicts: n('conflict'),
  };
}

/**
 * BR-SYNC-22 (D114): for each item to send, the other items to send it can't go without: a test needs its new suite; an
 * account its new platform and environment; a platform the new environments it has addresses for; a knowledge item the
 * new suite or test it applies to; a script the test it was recorded for, whenever that test is being sent. A removal
 * needs the changes of what pointed at the removed item (`baseOf`: as last synced): a removed suite the tests that left it,
 * a removed platform or environment the accounts and platforms that used it, a removed suite or test the knowledge
 * scoped to it; otherwise the cloud would keep items pointing at something gone.
 */
export function sendNeeds(
  items: Pick<SyncItem, 'key' | 'kind' | 'direction' | 'change'>[],
  contentOf: (key: string) => SyncContent | undefined,
  baseOf: (key: string) => SyncContent | undefined = () => undefined,
): Record<string, string[]> {
  const sends = new Map(items.filter((i) => i.direction === 'send').map((i) => [i.key, i]));
  const added = (key: string) => sends.get(key)?.change === 'added';
  const out: Record<string, string[]> = {};
  const need = (key: string, wants: string) => {
    if (key === wants || !sends.has(wants)) return;
    (out[key] ??= []).includes(wants) || out[key]!.push(wants);
  };
  // Removals first: what pointed at the removed item, as last synced.
  for (const r of sends.values()) {
    if (r.change !== 'removed') continue;
    const [kind, id] = [r.kind, r.key.slice(r.key.indexOf(':') + 1)];
    for (const i of sends.values()) {
      const b = baseOf(i.key);
      if (!b || i.key === r.key) continue;
      if (kind === 'suite' && i.kind === 'test' && (b as TestContent).suiteId === id) need(r.key, i.key);
      if (kind === 'platform' && i.kind === 'account' && (b as AccountContent).platformId === id) need(r.key, i.key);
      if (kind === 'environment' && i.kind === 'account' && (b as AccountContent).environmentId === id) need(r.key, i.key);
      if (kind === 'environment' && i.kind === 'platform' && id in ((b as PlatformContent).urls ?? {})) need(r.key, i.key);
      if (i.kind === 'knowledge') {
        const sc = (b as KnowledgeContent).scope;
        if ((kind === 'suite' && sc?.kind === 'suite' && sc.suiteId === id) || (kind === 'test' && sc?.kind === 'test' && sc.testId === id)) need(r.key, i.key);
      }
    }
  }
  for (const i of sends.values()) {
    const c = contentOf(i.key);
    if (!c) continue;
    let wants: string[] = [];
    if (i.kind === 'test') wants = [(c as TestContent).suiteId ? `suite:${(c as TestContent).suiteId}` : ''];
    else if (i.kind === 'account') wants = [`platform:${(c as AccountContent).platformId}`, `environment:${(c as AccountContent).environmentId}`];
    else if (i.kind === 'platform') wants = Object.keys((c as PlatformContent).urls).map((e) => `environment:${e}`);
    else if (i.kind === 'knowledge') {
      const sc = (c as KnowledgeContent).scope;
      wants = [sc.kind === 'suite' ? `suite:${sc.suiteId}` : sc.kind === 'test' ? `test:${sc.testId}` : ''];
    }
    for (const k of wants) if (k && added(k)) need(i.key, k);
    if (i.kind === 'script') need(i.key, `test:${(c as ScriptContent).testId}`);
  }
  return out;
}

/** BR-SYNC-22: what stays on this computer: the items held back, and everything that needs one of them. */
export function heldWithDependents(held: Iterable<string>, needs: Record<string, string[]>): Set<string> {
  const out = new Set(held);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [key, wants] of Object.entries(needs)) if (!out.has(key) && wants.some((w) => out.has(w))) (out.add(key), (grew = true));
  }
  return out;
}

/** BR-SYNC-22: ticking an item to send ticks what it needs too. */
export function releaseWithNeeds(key: string, held: Set<string>, needs: Record<string, string[]>): Set<string> {
  const out = new Set(held);
  const visit = (k: string) => {
    if (!out.delete(k) && k !== key) return;
    for (const w of needs[k] ?? []) visit(w);
  };
  visit(key);
  return out;
}

/** D101: library changes waiting to be sent from this computer ("3 to send"): items to send or in conflict; scripts count as one. Results and decisions upload by themselves. */
export function libraryToSend(s: Pick<ProjectSyncStatus, 'items'>): number {
  const own = s.items.filter((i) => (i.direction === 'send' || i.direction === 'conflict') && i.kind !== 'script').length;
  return own + (s.items.some((i) => i.direction === 'send' && i.kind === 'script') ? 1 : 0);
}

/** Something to sync at all. */
export const hasSomethingToSync = (s: SyncCounts) => s.items.length > 0 || s.resultsToSend > 0 || s.resultsToGet > 0 || (s.decisionsToSend ?? 0) > 0 || (s.decisionsToGet ?? 0) > 0;

/** D99: "2 result decisions" (overrides, Known issue marks, Looks fine and its Undo). */
export const decisionsText = (n: number) => plural(n, 'result decision');

/** "1 suite, 5 results and 2 result decisions": the parts that are there, the last joined with "and". */
function andList(parts: (string | false | 0 | undefined)[]): string {
  const p = parts.filter(Boolean) as string[];
  return p.length < 2 ? (p[0] ?? '') : `${p.slice(0, -1).join(', ')} and ${p[p.length - 1]}`;
}

/** Toast after Sync: "Synced: sent 1 suite and 5 results; got Environments and 12 results." / "Already up to date." */
export function syncOutcomeText(o: { sent: Pick<SyncItem, 'kind'>[]; got: Pick<SyncItem, 'kind'>[]; resultsSent: number; resultsGot: number; decisionsSent?: number; decisionsGot?: number; sync?: number; kept?: number }): string {
  const side = (items: Pick<SyncItem, 'kind'>[], results: number, decisions = 0) =>
    andList([itemsText(items), results && plural(results, 'result'), decisions && decisionsText(decisions)]);
  const sent = side(o.sent, o.resultsSent, o.decisionsSent);
  const got = side(o.got, o.resultsGot, o.decisionsGot);
  // D114: what was held back stays on this computer and still counts as "to send".
  const kept = o.kept ? `kept ${plural(o.kept, 'change')} on this computer` : '';
  if (!sent && !got) return kept ? `Nothing synced; ${kept}.` : 'Already up to date.';
  return `Synced${o.sync ? ` (Sync #${o.sync})` : ''}: ${[sent && `sent ${sent}`, got && `got ${got}`, kept].filter(Boolean).join('; ')}.`;
}

// ---------- results and runs (BR-SYNC-09, BR-SYNC-10, BR-SYNC-11) ----------
/** BR-SYNC-09 (D98): a result travels whole: steps, evidence, actions, AI thoughts, usage, knowledge used and logs. */
export function resultForCloud(r: Result): Result {
  return structuredClone(r);
}

/** BR-SYNC-09: a run as it travels with its results: everything but its working state (Advanced run settings, pause). */
export function runForCloud(run: Run, ranBy: string): Run {
  const { advanced: _a, pauseReason: _p, pulledAt: _pa, ...rest } = run;
  return { ...structuredClone(rest), ranBy: run.ranBy ?? ranBy, progress: { done: run.progress.done, total: run.progress.total } };
}

/** BR-SYNC-11: a teammate's run (came with a sync; read-only here, D98). */
export const isPulledRun = (run: Pick<Run, 'pulledAt'>) => Boolean(run.pulledAt);

/**
 * BR-SYNC-19 (D117, D132): a run by the person signed in here: one this computer ran, or one they ran on another of their
 * computers that came with a sync (their run code; codes are never reused, D131). Only its runner overrides its results.
 */
export const isOwnRun = (run: Pick<Run, 'pulledAt' | 'runCode'>, myRunCode: string | undefined): boolean =>
  !run.pulledAt || (Boolean(run.runCode) && run.runCode === myRunCode);

/** BR-SYNC-11: a run named by when and who: "26 Nov 2026, 14:32 · Ali Rahman" (run numbers are per computer). */
export const teamRunName = (run: Pick<Run, 'startedAt' | 'ranBy'>): string => `${formatDate(run.startedAt)}, ${formatClock(run.startedAt)} · ${run.ranBy ?? 'a teammate'}`;

type NamedRun = Pick<Run, 'number' | 'startedAt' | 'ranBy' | 'pulledAt' | 'runCode' | 'numberSuffix'>;

/**
 * BR-SYNC-11 (D105): a run's name. In a connected project every run carries its person's run code, so one run has one
 * name on every computer and in QAI Cloud: "Run ST-12" ("Run ST-12b" after a clash, D132). A project that is not
 * connected: "Run #12". A teammate's run without a code (synced before D105): "26 Nov 2026, 14:32 · Ali Rahman".
 */
export function runName(run: NamedRun): string {
  if (run.runCode) return `Run ${runShortName(run)}`;
  return isPulledRun(run) ? teamRunName(run) : `Run #${run.number}`;
}

/** D105: the short form for tables and links: "ST-12", "ST-12b", "#12" (a teammate's run without a code: its full name). */
export function runShortName(run: NamedRun): string {
  if (run.runCode) return `${run.runCode}-${run.number}${run.numberSuffix ?? ''}`;
  return isPulledRun(run) ? teamRunName(run) : `#${run.number}`;
}

/**
 * BR-SYNC-11 (D132): a new run's number: one above the highest of this person's runs this computer knows in the project.
 * In a connected project that includes their runs from their other computers that came with a sync (same run code);
 * otherwise only this computer's runs count.
 */
export function nextRunNumber(runs: Pick<Run, 'number' | 'pulledAt' | 'runCode'>[], runCode?: string): number {
  return runs.filter((r) => !r.pulledAt || (runCode !== undefined && r.runCode === runCode)).reduce((n, r) => Math.max(n, r.number), 0) + 1;
}

const suffixLetters = (i: number): string => (i >= 26 ? suffixLetters(Math.floor(i / 26) - 1) : '') + String.fromCharCode(97 + (i % 26));

/**
 * BR-SYNC-11 (D132): the letter QAI Cloud gives a run whose name this person's other computer already used. `used` holds
 * the suffixes of the runs already in QAI Cloud with the same code and number (undefined = the plain name, the implied
 * "a"). The first run keeps "ST-12"; later ones get b, c… Undefined when the plain name is free.
 */
export function clashSuffix(used: (string | undefined)[]): string | undefined {
  const taken = new Set(used.map((s) => s ?? 'a'));
  if (!taken.has('a')) return undefined;
  for (let i = 1; ; i++) if (!taken.has(suffixLetters(i))) return suffixLetters(i);
}

/** D132: the note on a run renamed on upload. */
export const renamedRunNote = (run: Pick<Run, 'runCode' | 'number'>): string =>
  `Renamed from ${run.runCode}-${run.number} when it uploaded: ${run.runCode}-${run.number} was already used by your run on another computer.`;

/** D105: a unique run code for a new person: their initials ("Sam Tan" → "ST"), then ST2, ST3… when taken. */
export function runCodeFor(name: string, taken: string[]): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const base = ((words[0]?.[0] ?? 'X') + (words.length > 1 ? words[words.length - 1]![0]! : (words[0]?.[1] ?? 'X'))).toUpperCase();
  const used = new Set(taken.map((c) => c.toUpperCase()));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}${n}`)) return `${base}${n}`;
}

/** D106: a test whose only change is its Known issue mark (a Tester may send that). */
/** D101: a run that stops reporting for this long while running or paused reads as interrupted in QAI Cloud. */
export const LAST_SEEN_LIMIT_MS = 2 * 60_000;

/**
 * BR-SYNC-20 (D101): a run's state as QAI Cloud shows it. Results upload as they finish, so a run can be in progress:
 * "Running 34/83", "Paused at 34/83", "Interrupted at 34/83"; a running or paused run whose computer stopped reporting
 * reads "Interrupted · last seen 10:42". A completed run has no state text (null).
 */
export function cloudRunState(run: Pick<Run, 'state' | 'progress' | 'lastSeenAt' | 'manual'>, nowMs: number): { text: string; tone: 'running' | 'paused' | 'interrupted' } | null {
  if (run.state === 'completed') return null;
  const at = `${run.progress.done}/${run.progress.total}`;
  // D113: a manual run is In progress until its tester finishes it; a person testing for hours is not "last seen".
  if (run.manual) return { text: `In progress ${at}`, tone: 'running' };
  if ((run.state === 'running' || run.state === 'paused') && run.lastSeenAt && nowMs - Date.parse(run.lastSeenAt) > LAST_SEEN_LIMIT_MS) {
    return { text: `Interrupted · last seen ${formatClock(run.lastSeenAt)}`, tone: 'interrupted' };
  }
  if (run.state === 'running') return { text: `Running ${at}`, tone: 'running' };
  if (run.state === 'paused') return { text: `Paused at ${at}`, tone: 'paused' };
  return { text: `Interrupted at ${at}`, tone: 'interrupted' };
}

/** BR-SYNC-11 (D98): who ran a run, as the Runs list shows it: "You" for this machine's runs, else the person. */
export const ranByLabel = (run: Pick<Run, 'pulledAt' | 'ranBy'>): string => (isPulledRun(run) ? (run.ranBy ?? 'A teammate') : 'You');

/** BR-SYNC-11 (D98): the Runs list's "Ran by" filter: You first, then people by name, each with their run count. */
export function ranByOptions(runs: Pick<Run, 'pulledAt' | 'ranBy'>[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of runs) counts.set(ranByLabel(r), (counts.get(ranByLabel(r)) ?? 0) + 1);
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => Number(b.label === 'You') - Number(a.label === 'You') || a.label.localeCompare(b.label));
}

/** BR-SYNC-10: each test's latest result, by the newest run start time. Results whose run is unknown are left out. */
export function latestResultsByStart<R extends Pick<Result, 'testId' | 'runId'>>(results: R[], runStart: Map<ID, string>): Record<ID, R> {
  const out: Record<ID, R> = {};
  for (const r of results) {
    const at = runStart.get(r.runId);
    if (at === undefined) continue;
    const prev = out[r.testId];
    if (!prev || at > (runStart.get(prev.runId) ?? '')) out[r.testId] = r;
  }
  return out;
}

/** BR-SYNC-08: the version a test gets when Keep mine overwrites the cloud: above both sides, never reused. */
export const keepMineVersion = (mine: number, cloud: number | undefined) => (cloud === undefined ? mine : Math.max(mine, cloud) + 1);

// ---------- texts ----------
/** BR-SYNC-03: "Checked 10:42", or offline "Offline · last checked 10:42" (an earlier day: "Yesterday 16:40"). */
export function checkedText(lastCheckedAt: string | undefined, offline: boolean, now: Date = new Date()): string {
  if (!lastCheckedAt) return offline ? 'Offline · not checked yet' : 'Not checked yet';
  const sameDay = new Date(lastCheckedAt).toDateString() === now.toDateString();
  const t = sameDay ? formatClock(lastCheckedAt) : formatStarted(lastCheckedAt, now);
  return offline ? `Offline · last checked ${t}` : `Checked ${t}`;
}

// ---------- comparison (BR-SYNC-13: sync review, conflicts, Sync history) ----------
const browserName: Record<string, string> = { chrome: 'Chrome', firefox: 'Firefox', webkit: 'Safari (WebKit)' };

/** A test's synced content as labelled, readable fields (conflict review, revision view, QAI Cloud). Empty → "". */
export function testFields(t: SyncedTest, knowledgeName: (id: ID) => string | undefined = () => undefined): { label: string; value: string }[] {
  const td = t.testData;
  const testData = td
    ? [
        `Fields: ${td.fields.map((f) => f.name).join(', ') || 'none'}`,
        ...td.rows.map((r) => `Row ${r.index}: ${Object.entries(r.values).map(([k, v]) => `${k} = ${v || '(empty)'}`).join(', ')} → ${r.expected}${r.use ? '' : ' (not used)'}`),
      ].join('\n')
    : '';
  const visual = t.visual.excluded
    ? 'Excluded from comparison'
    : t.visual.ignoreAreas.length
      ? `Compared · ignores ${t.visual.ignoreAreas.map((a) => `${a.label} (step ${a.stepIndex})`).join(', ')}`
      : 'Compared';
  return [
    { label: 'Title', value: t.title },
    { label: 'Description', value: t.description ?? '' },
    { label: 'Preconditions', value: t.preconditions ?? '' },
    { label: 'Steps', value: t.steps.map((s, i) => `${i + 1}. ${s}`).join('\n') },
    { label: 'Expected result', value: t.expectedResult ?? '' },
    { label: 'Text that must appear', value: t.expectedKeywords ?? '' },
    { label: 'Start page', value: t.startPage ?? '' },
    { label: 'Browser preference', value: (t.browserPreference ?? []).map((b) => browserName[b] ?? b).join(', ') },
    // BR-SYNC-12: links travel by id; one to an item that no longer exists reads "A removed knowledge item".
    { label: 'Linked knowledge', value: t.linkedKnowledge.map((id) => knowledgeName(id) ?? 'A removed knowledge item').join(', ') },
    { label: 'Test data', value: testData },
    { label: 'Visual check', value: visual },
    { label: 'Version', value: `v${t.version}` },
  ];
}

export interface DiffField {
  label: string;
  mine: string;
  cloud: string;
  changed: boolean;
}
export interface DiffRow {
  id: ID;
  testId: string;
  title: string;
  state: 'same' | 'changed' | 'only_mine' | 'only_cloud';
  fields: DiffField[];
}

/** BR-SYNC-13: two states of a suite side by side, test by test, sorted by test ID; unchanged tests marked same. */
export function suiteDiff(mine: SuiteContent | undefined, cloud: SuiteContent | undefined, knowledgeName?: (id: ID) => string | undefined): { suite: DiffField[]; rows: DiffRow[] } {
  const a = new Map((mine?.tests ?? []).map((t) => [t.id, t]));
  const b = new Map((cloud?.tests ?? []).map((t) => [t.id, t]));
  const ids = [...new Set([...a.keys(), ...b.keys()])];
  const rows = ids.map((id): DiffRow => {
    const x = a.get(id);
    const y = b.get(id);
    const fx = new Map((x ? testFields(x, knowledgeName) : []).map((f) => [f.label, f.value]));
    const fy = new Map((y ? testFields(y, knowledgeName) : []).map((f) => [f.label, f.value]));
    const labels = testFields((x ?? y)!, knowledgeName).map((f) => f.label);
    const fields = labels.map((label) => {
      const m = fx.get(label) ?? '';
      const c = fy.get(label) ?? '';
      return { label, mine: m, cloud: c, changed: Boolean(x && y) && m !== c };
    });
    const state = !y ? 'only_mine' : !x ? 'only_cloud' : sameTest(x, y) ? 'same' : 'changed';
    return { id, testId: (x ?? y)!.testId, title: (x ?? y)!.title, state, fields };
  });
  rows.sort((p, q) => p.testId.localeCompare(q.testId, undefined, { numeric: true }));
  const suite =
    mine && cloud
      ? [
          { label: 'Suite name', mine: mine.name, cloud: cloud.name, changed: mine.name !== cloud.name },
          { label: 'ID prefix', mine: mine.idPrefix, cloud: cloud.idPrefix, changed: mine.idPrefix !== cloud.idPrefix },
        ]
      : [];
  return { suite, rows };
}
