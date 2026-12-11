import { browserWithVersion, frsForTest, modeFor, snapshotEnvironment } from './runRules';

describe('BR-RUN-02 modeFor', () => {
  it('replays a recorded script unless Force AI is on', () => {
    expect(modeFor({ scriptState: 'recorded', hasTestData: false }, false)).toBe('script');
    expect(modeFor({ scriptState: 'recorded', hasTestData: false }, true)).toBe('ai');
  });
  it('uses AI when there is no valid script', () => {
    for (const scriptState of ['none', 'reset', 'failed_ai'] as const) {
      expect(modeFor({ scriptState, hasTestData: false }, false)).toBe('ai');
    }
  });
  it('labels tests with test data as Data rows', () => {
    expect(modeFor({ scriptState: 'reset', hasTestData: true }, false)).toBe('data_rows');
  });
});

describe('BR-ENV-04 snapshotEnvironment', () => {
  const project = {
    environments: [{ id: 'uat', name: 'UAT' }, { id: 'prod', name: 'Prod' }],
    platforms: [
      { id: 'web', name: 'Customer website', urls: { uat: 'https://uat.x', prod: 'https://x' } },
      { id: 'admin', name: 'Admin portal', urls: { uat: 'https://uat-admin.x', prod: null } },
    ],
  };
  it('records the environment name and each platform URL used', () => {
    expect(snapshotEnvironment(project, 'prod')).toEqual({
      name: 'Prod',
      platforms: [
        { platformId: 'web', name: 'Customer website', url: 'https://x' },
        { platformId: 'admin', name: 'Admin portal', url: null },
      ],
    });
  });
  it('is a copy: later renames do not change it', () => {
    const snap = snapshotEnvironment(project, 'uat');
    project.environments[0]!.name = 'SIT';
    expect(snap.name).toBe('UAT');
  });
});

describe('BR-RUN-16 browserWithVersion (D135)', () => {
  const versions = { browsers: { chrome: '131', webkit: '18.2' } };
  it('names the browser with the version its run recorded', () => {
    expect(browserWithVersion('chrome', versions)).toBe('Chrome 131');
    expect(browserWithVersion('webkit', versions)).toBe('Safari (WebKit) 18.2');
  });
  it('names the browser alone when the run recorded no version for it (older runs)', () => {
    expect(browserWithVersion('firefox', versions)).toBe('Firefox');
    expect(browserWithVersion('chrome', undefined)).toBe('Chrome');
  });
});

describe('BR-DATA-06 frsForTest (D130)', () => {
  const k = (id: string, scope: { kind: 'project' } | { kind: 'suite'; suiteId: string } | { kind: 'test'; testId: string }) => ({ id, docType: 'frs' as const, scope });
  const test = { id: 't1', suiteId: 's1', linkedKnowledge: [] as string[] };
  it('takes the most specific FRS that applies: linked, the test, its suite, then project-wide', () => {
    const all = [k('proj', { kind: 'project' }), k('suite', { kind: 'suite', suiteId: 's1' }), k('mine', { kind: 'test', testId: 't1' }), k('linked', { kind: 'suite', suiteId: 'other' })];
    expect(frsForTest({ ...test, linkedKnowledge: ['linked'] }, all)?.id).toBe('linked');
    expect(frsForTest(test, all)?.id).toBe('mine');
    expect(frsForTest(test, all.slice(0, 2))?.id).toBe('suite');
    expect(frsForTest(test, all.slice(0, 1))?.id).toBe('proj');
    expect(frsForTest(test, [k('elsewhere', { kind: 'suite', suiteId: 'other' })])).toBeUndefined();
  });
});
