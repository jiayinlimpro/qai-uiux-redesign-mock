import { Server } from 'lucide-react';
import { getCloudEnvironments } from '@/data/api';
import { Chip } from '@/components/ui/chip';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useAsync } from '@/app/hooks/useAsync';
import { formatStarted } from '@/lib/format';
import { useCloudProject } from '../c-2-cloud-suites/cloudContext';

/**
 * C.6 QAI Cloud › project › Environments (D95): the environments, platforms (a URL per environment) and accounts the
 * team synced, read-only. Passwords are never shown. QAs change them in QAI Desktop and sync.
 */
export function CloudEnvironmentsScreen() {
  const { view } = useCloudProject();
  const data = useAsync(() => getCloudEnvironments(view.project.id), [view.project.id]);
  if (data.status === 'loading') return <LoadingState label="Loading environments…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load environments" message={data.error.message} onRetry={data.retry} />;
  const d = data.data;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-h2">Environments</h2>
          <Chip>Read-only</Chip>
        </div>
        <p className="text-text-muted">
          Where tests run, as the team synced it. Change environments in QAI Desktop and sync.
          {d.lastChange && ` Last changed in Sync #${d.lastChange.sync} by ${d.lastChange.by}, ${formatStarted(d.lastChange.at)}.`}
        </p>
      </div>
      {d.environments.length === 0 && d.platforms.length === 0 ? (
        <EmptyState icon={Server} title="No environments synced yet">
          They appear once a QA sets them up in QAI Desktop and syncs.
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="platforms-title" className="flex flex-col gap-2">
            <h3 id="platforms-title" className="text-h3">
              Platforms and URLs
            </h3>
            <div className="overflow-x-auto rounded-card border border-border bg-surface">
              <Table dense>
                <thead>
                  <tr>
                    <Th>Platform</Th>
                    {d.environments.map((e) => (
                      <Th key={e.id}>{e.name}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.platforms.map((p) => (
                    <Tr key={p.id}>
                      <Td className="font-medium">{p.name}</Td>
                      {d.environments.map((e) => (
                        <Td key={e.id} className="break-all">
                          {p.urls[e.id] ?? <span className="text-text-muted">Not used</span>}
                        </Td>
                      ))}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </section>
          <section aria-labelledby="accounts-title" className="flex flex-col gap-2">
            <h3 id="accounts-title" className="text-h3">
              Accounts
            </h3>
            {d.accounts.length === 0 ? (
              <p className="text-text-muted">No accounts.</p>
            ) : (
              <div className="overflow-x-auto rounded-card border border-border bg-surface">
                <Table dense>
                  <thead>
                    <tr>
                      <Th>Role</Th>
                      <Th>Platform</Th>
                      <Th>Environment</Th>
                      <Th>Username</Th>
                      <Th>Password</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.accounts.map((a) => (
                      <Tr key={a.id}>
                        <Td className="font-medium">{a.role}</Td>
                        <Td>{a.platform}</Td>
                        <Td>{a.environment}</Td>
                        <Td className="break-all">{a.username}</Td>
                        <Td>{a.hasPassword ? <span aria-label="Set, hidden">••••••••</span> : <span className="text-text-muted">Not set</span>}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
