import { matchPath } from 'react-router-dom';
import { paths, to } from './routes';

const pathOnly = (url: string) => url.split('?')[0]!;

describe('routes (D26)', () => {
  it('every builder produces a path its pattern matches', () => {
    const cases: [string, string][] = [
      [paths.overview, to.overview('p-1')],
      [paths.projectSettings, to.projectSettings('p-1')],
      [paths.knowledge, to.knowledge('p-1')],
      [paths.suites, to.suites('p-1')],
      [paths.suiteTest, to.suiteTest('p-1', 't-cnt-04', 'history')],
      [paths.importTests, to.importTests('p-1')],
      [paths.newTest, to.newTest('p-1')],
      [paths.editTest, to.editTest('p-1', 't-cnt-04')],
      [paths.explore, to.explore('p-1')],
      [paths.exploreChat, to.exploreChat('p-1', 'chat-1', 2)],
      [paths.runs, to.runs('p-1')],
      [paths.run, to.run('p-1', 'run-12', 'res-12-cnt-04')],
      [paths.syncReview, to.syncReview('p-1')],
      [paths.syncHistory, to.syncHistory('p-1', 3)],
      [paths.cloud, to.cloud()],
      [paths.cloudUsers, to.cloudUsers()],
      [paths.cloudProject, to.cloudProject('cp-1')],
      [paths.cloudSuites, to.cloudSuites('cp-1')],
      [paths.cloudTest, to.cloudTest('cp-1', 't-1', 'history')],
      [paths.cloudRuns, to.cloudRuns('cp-1')],
      [paths.cloudRun, to.cloudRun('cp-1', 'run-1', 'res-1', 'firefox')],
      [paths.cloudEnvironments, to.cloudEnvironments('cp-1')],
      [paths.cloudKnowledge, to.cloudKnowledge('cp-1')],
      [paths.cloudHistory, to.cloudHistory('cp-1', 2)],
      [paths.cloudMembers, to.cloudMembers('cp-1')],
    ];
    for (const [pattern, url] of cases) expect(matchPath(pattern, pathOnly(url))).not.toBeNull();
  });

  it('adds query parameters only when given', () => {
    expect(to.run('p-1', 'run-12')).toBe('/p/p-1/runs/run-12');
    expect(to.run('p-1', 'run-12', 'res-1')).toBe('/p/p-1/runs/run-12?result=res-1');
    expect(to.suiteTest('p-1', 't-1', 'test-data')).toBe('/p/p-1/suites/t-1?tab=test-data');
    expect(to.exploreChat('p-1', 'chat-3', 2)).toBe('/p/p-1/explore/chat-3?message=2');
    expect(to.editTest('p-1', 't-1', 'res-1')).toBe('/p/p-1/tests/t-1/edit?from=res-1');
  });

  it('encodes ids', () => {
    expect(to.overview('a/b')).toBe('/p/a%2Fb');
  });
});
