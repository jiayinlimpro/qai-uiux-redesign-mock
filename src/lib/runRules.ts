import type { Browser, EnvironmentSnapshot, ID, KnowledgeItem, Mode, Project, RunVersions, TestCase } from '@/data/types';
import { browserLabels } from './labels';

export interface ModeInput {
  scriptState: TestCase['script']['state'];
  hasTestData: boolean;
}

// BR-RUN-02: valid script and Force AI off → Script replay; otherwise → AI run.
// Glossary "Data rows": a test with test data runs once per row (row 1 by AI if no script, others replayed),
// and its mode label is "Data rows".
export function modeFor(test: ModeInput, forceAi: boolean): Exclude<Mode, 'manual'> {
  if (test.hasTestData) return 'data_rows';
  return test.scriptState === 'recorded' && !forceAi ? 'script' : 'ai';
}

/**
 * Knowledge a run gives the AI for one test (glossary "Knowledge item": scope project / suite / test; D58 Result.knowledgeUsed):
 * documents in scope or linked to the test, and skills in scope or linked whose "Used by" includes Runs.
 */
export function knowledgeForRun<K extends Pick<KnowledgeItem, 'id' | 'kind' | 'scope' | 'usedBy'>>(
  test: Pick<TestCase, 'id' | 'suiteId' | 'linkedKnowledge'>,
  knowledge: K[],
): K[] {
  const inScope = (k: K) =>
    k.scope.kind === 'project' || (k.scope.kind === 'suite' && k.scope.suiteId === test.suiteId) || (k.scope.kind === 'test' && k.scope.testId === test.id);
  return knowledge.filter((k) => (inScope(k) || test.linkedKnowledge.includes(k.id)) && (k.kind === 'document' || (k.usedBy ?? []).includes('runs')));
}

/**
 * BR-DATA-06 (D130): the FRS Suggest rows uses: the most specific one that applies to the test: linked to it, scoped to it,
 * to its suite, then project-wide.
 */
export function frsForTest<K extends Pick<KnowledgeItem, 'id' | 'scope' | 'docType'>>(test: Pick<TestCase, 'id' | 'suiteId' | 'linkedKnowledge'>, knowledge: K[]): K | undefined {
  const frs = knowledge.filter((k) => k.docType === 'frs');
  return (
    frs.find((k) => test.linkedKnowledge.includes(k.id)) ??
    frs.find((k) => k.scope.kind === 'test' && k.scope.testId === test.id) ??
    frs.find((k) => k.scope.kind === 'suite' && k.scope.suiteId === test.suiteId) ??
    frs.find((k) => k.scope.kind === 'project')
  );
}

/**
 * BR-ENV-04: a run stores a snapshot of its environment (name + every platform's URL in it) when it starts,
 * so history shows what was used even after the environment is renamed or deleted, or a URL changes.
 */
export function snapshotEnvironment(project: Pick<Project, 'environments' | 'platforms'>, environmentId: ID): EnvironmentSnapshot {
  const env = project.environments.find((e) => e.id === environmentId);
  if (!env) throw new Error(`Environment not found: ${environmentId}`);
  return { name: env.name, platforms: project.platforms.map((a) => ({ platformId: a.id, name: a.name, url: a.urls[environmentId] ?? null })) };
}

/**
 * BR-RUN-16 (D135): a browser named with the version its run recorded ("Chrome 131"); a run that recorded none (older
 * runs) names the browser alone.
 */
export function browserWithVersion(browser: Browser, versions?: Pick<RunVersions, 'browsers'>): string {
  const version = versions?.browsers[browser];
  return version ? `${browserLabels[browser]} ${version}` : browserLabels[browser];
}
