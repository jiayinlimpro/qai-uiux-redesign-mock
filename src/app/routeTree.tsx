import { Navigate, type RouteObject } from 'react-router-dom';
import { paths, to } from './routes';
import type { RouteHandle } from './routeHandle';
import { ProjectsShell } from './shell/ProjectsShell';
import { ProjectShell } from './shell/ProjectShell';
import { ExploreWorkspace } from './shell/ExploreWorkspace';
import { RunRoute } from './RunRoute';
import { NotFound } from './NotFound';
import { RouteError } from './RouteError';
import { FirstLaunchGate, SettingsRoot } from './settings';
import { WelcomeScreen } from '@/screens/1-1-welcome/WelcomeScreen';
import { ProjectsScreen } from '@/screens/1-2-projects/ProjectsScreen';
import { NewProjectDialog } from '@/screens/1-3-new-project/NewProjectDialog';
import { GlobalSettingsScreen } from '@/screens/2-3-global-settings/GlobalSettingsScreen';
import { OverviewScreen } from '@/screens/1-4-overview/OverviewScreen';
import { KnowledgeScreen } from '@/screens/2-1-knowledge/KnowledgeScreen';
import { EnvironmentsScreen } from '@/screens/2-4-environments/EnvironmentsScreen';
import { ProjectSettingsScreen } from '@/screens/2-2-project-settings/ProjectSettingsScreen';
import { NoTestSelected, SuitesScreen } from '@/screens/3-1-suites/SuitesScreen';
import { TestDetail } from '@/screens/3-1-suites/TestDetail';
import { EditTestScreen } from '@/screens/3-2-edit-test/EditTestScreen';
import { ImportDialog } from '@/screens/3-3-import/ImportDialog';
import { AiExploreScreen } from '@/screens/3-4-ai-explore/AiExploreScreen';
import { RunsScreen } from '@/screens/5-4-runs/RunsScreen';
import { SyncReviewScreen } from '@/screens/1-5-sync-review/SyncReviewScreen';
import { SyncHistoryScreen } from '@/screens/1-6-sync-history/SyncHistoryScreen';
import { CloudShell } from './shell/CloudShell';
import { CloudProjectsScreen } from '@/screens/c-1-cloud-projects/CloudProjectsScreen';
import { CloudProjectLayout } from '@/screens/c-2-cloud-suites/CloudProjectLayout';
import { CloudNoTestSelected, CloudSuitesScreen } from '@/screens/c-2-cloud-suites/CloudSuitesScreen';
import { CloudTestDetail } from '@/screens/c-2-cloud-suites/CloudTestDetail';
import { MembersScreen } from '@/screens/c-3-members/MembersScreen';
import { UsersScreen } from '@/screens/c-4-users/UsersScreen';
import { AuditLogScreen } from '@/screens/c-10-audit/AuditLogScreen';
import { ProjectDashboardScreen } from '@/screens/c-5-project-dashboard/ProjectDashboardScreen';
import { CloudEnvironmentsScreen } from '@/screens/c-6-cloud-environments/CloudEnvironmentsScreen';
import { CloudKnowledgeScreen } from '@/screens/c-7-cloud-knowledge/CloudKnowledgeScreen';
import { CloudHistoryScreen } from '@/screens/c-8-cloud-history/CloudHistoryScreen';
import { CloudRunScreen, CloudRunsScreen } from '@/screens/c-9-cloud-runs/CloudRunsScreen';

const handle = (h: RouteHandle) => h;

/**
 * Screens and routes from docs/03-navigation.md. Paths come only from routes.ts (D26).
 * Dialog routes (1.3 New project, 3.3 Import) are children of the screen they open over.
 * Pathless roots: SettingsRoot loads global settings (+ error view so a crashing screen never leaves a blank window);
 * FirstLaunchGate sends every screen to Welcome while no AI provider exists (03 · First launch).
 */
const screens: RouteObject[] = [
  { path: '/', element: <Navigate to={to.projects()} replace /> },
  { path: paths.welcome, element: <WelcomeScreen /> },
  { path: paths.globalSettings, element: <GlobalSettingsScreen /> },
  {
    element: <ProjectsShell />,
    children: [
      {
        path: paths.projects,
        element: <ProjectsScreen />,
        children: [{ path: paths.newProject, element: <NewProjectDialog /> }],
      },
      // D95: QAs sync on Projects; the review and Sync history are project-level pages there.
      { path: paths.syncReview, element: <SyncReviewScreen /> },
      { path: paths.syncHistory, element: <SyncHistoryScreen /> },
    ],
  },
  {
    path: paths.overview,
    element: <ProjectShell />,
    children: [
      { index: true, element: <OverviewScreen />, handle: handle({ section: 'overview' }) },
      { path: paths.environments, element: <EnvironmentsScreen />, handle: handle({ section: 'environments' }) },
      { path: paths.knowledge, element: <KnowledgeScreen />, handle: handle({ section: 'knowledge' }) },
      { path: paths.projectSettings, element: <ProjectSettingsScreen />, handle: handle({ section: 'project-settings' }) },
      {
        path: paths.suites,
        element: <SuitesScreen />,
        handle: handle({ section: 'suites' }),
        children: [
          { index: true, element: <NoTestSelected /> },
          { path: paths.importTests, element: <ImportDialog /> },
          { path: paths.suiteTest, element: <TestDetail /> },
        ],
      },
      { path: paths.newTest, element: <EditTestScreen mode="new" />, handle: handle({ section: 'suites', crumb: 'New test' }) },
      { path: paths.editTest, element: <EditTestScreen mode="edit" />, handle: handle({ section: 'suites', crumb: 'Edit test' }) },
      { path: paths.runs, element: <RunsScreen />, handle: handle({ section: 'runs' }) },
      { path: paths.run, element: <RunRoute />, handle: handle({ section: 'runs' }) },
    ],
  },
  {
    path: paths.explore,
    element: <ExploreWorkspace />,
    children: [
      { index: true, element: <AiExploreScreen /> },
      { path: paths.exploreChat, element: <AiExploreScreen /> },
    ],
  },
  { path: '*', element: <NotFound /> },
];

/**
 * QAI Cloud (D91): a website in the real product, so it never needs a desktop AI provider: outside FirstLaunchGate.
 */
const cloud: RouteObject = {
  element: <CloudShell />,
  children: [
    { path: paths.cloud, element: <CloudProjectsScreen /> },
    { path: paths.cloudUsers, element: <UsersScreen /> },
    { path: paths.cloudAudit, element: <AuditLogScreen /> },
    {
      path: paths.cloudProject,
      element: <CloudProjectLayout />,
      children: [
        { index: true, element: <ProjectDashboardScreen /> },
        {
          element: <CloudSuitesScreen />,
          children: [
            { path: paths.cloudSuites, element: <CloudNoTestSelected /> },
            { path: paths.cloudTest, element: <CloudTestDetail /> },
          ],
        },
        { path: paths.cloudRuns, element: <CloudRunsScreen /> },
        { path: paths.cloudRun, element: <CloudRunScreen /> },
        { path: paths.cloudEnvironments, element: <CloudEnvironmentsScreen /> },
        { path: paths.cloudKnowledge, element: <CloudKnowledgeScreen /> },
        { path: paths.cloudHistory, element: <CloudHistoryScreen /> },
        { path: paths.cloudMembers, element: <MembersScreen /> },
      ],
    },
  ],
};

export const routeTree: RouteObject[] = [
  { element: <SettingsRoot />, errorElement: <RouteError />, children: [cloud, { element: <FirstLaunchGate />, children: screens }] },
];
