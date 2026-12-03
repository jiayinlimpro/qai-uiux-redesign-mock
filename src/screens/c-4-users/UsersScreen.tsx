import { useState } from 'react';
import { Ellipsis, UserPlus, UsersRound } from 'lucide-react';
import { addWorkspaceUser, getCurrentUser, getProjectCreation, listWorkspaceUsers, removeWorkspaceUser, renameWorkspaceUser, setProjectCreation, setWorkspaceRole } from '@/data/api';
import type { ID, WorkspaceRole } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Menu } from '@/components/ui/menu';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { StatusLine, errorText, type SaveStatus } from '@/components/StatusLine';
import { useConfirm } from '@/components/useConfirm';
import { useAsync } from '@/app/hooks/useAsync';
import { managesWorkspace, workspaceRoleLabels } from '@/lib/accessRules';
import { plural } from '@/lib/format';

/**
 * C.4 QAI Cloud › Users (16-cloud.md, BR-SYNC-15/16, D97): Workspace admins add people by email, set each person's
 * workspace role (Workspace admin, Workspace viewer, Member) and remove people (which removes them from every project).
 * The workspace keeps one Workspace admin.
 */
const roleOrder: WorkspaceRole[] = ['admin', 'viewer', 'member'];
const roleHelp: Record<WorkspaceRole, string> = {
  admin: 'manages users and creates projects; sees every project',
  viewer: 'sees every project, read-only (for management)',
  member: 'sees only the projects they are added to',
};
export function UsersScreen() {
  const data = useAsync(async () => {
    const [me, users, creation] = await Promise.all([getCurrentUser(), listWorkspaceUsers(), getProjectCreation()]);
    return { me, users, creation };
  }, []);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<{ id: ID; name: string } | null>(null);
  const [status, setStatus] = useState<SaveStatus>(null);
  const [confirm, confirmDialog] = useConfirm();

  if (data.status === 'loading') return <LoadingState label="Loading users…" />;
  if (data.status === 'error') return <ErrorState title="Couldn't load users" message={data.error.message} onRetry={data.retry} />;
  const { me, users } = data.data;
  if (!managesWorkspace(me.workspaceRole)) {
    return (
      <div className="p-10">
        <EmptyState icon={UsersRound} title="Users" headingLevel={1}>
          Only Workspace admins manage users.
        </EmptyState>
      </div>
    );
  }

  async function run(action: () => Promise<unknown>, ok: string) {
    try {
      await action();
      setStatus({ tone: 'ok', text: ok });
      data.retry();
    } catch (e) {
      setStatus({ tone: 'error', text: errorText(e) });
    }
  }
  async function remove(id: ID, name: string, projects: number) {
    const yes = await confirm({
      title: `Remove ${name} from the workspace?`,
      body: <p>{projects > 0 ? `${name} is removed from ${plural(projects, 'project')} too. ` : ''}Changes they haven't synced stay on their computer and are not sent.</p>,
      confirmLabel: 'Remove person',
      danger: true,
    });
    if (yes) await run(() => removeWorkspaceUser(id), `${name} removed.`);
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-8 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-h1">Users</h1>
          <p className="text-text-muted">Everyone in the workspace. Add people here, then add them to projects in each project's Members.</p>
        </div>
        <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
          Add user
        </Button>
      </div>
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border text-label text-text-muted">
              {['Name', 'Email', 'Run code', 'Workspace role', 'Projects', ''].map((h, i) => (
                <th key={i} scope="col" className="px-4 py-2.5">
                  {h || <span className="sr-only">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-border last:border-b-0">
                <td className="px-4 py-3 font-medium">
                  {u.name}
                  {u.id === me.id && <span className="font-normal text-text-muted"> (you)</span>}
                </td>
                <td className="px-4 py-3 text-text-muted">{u.email}</td>
                <td className="px-4 py-3 font-mono text-dense">{u.runCode}</td>
                <td className="px-4 py-3">{u.workspaceRole === 'member' ? <span className="text-text-muted">{workspaceRoleLabels.member}</span> : <Chip>{workspaceRoleLabels[u.workspaceRole]}</Chip>}</td>
                <td className="px-4 py-3 tabular-nums">{u.projects}</td>
                <td className="px-4 py-3 text-right">
                  <Menu
                    variant="ghost"
                    size="sm"
                    iconOnly
                    label={<Ellipsis aria-hidden="true" />}
                    accessibleLabel={`More actions for ${u.name}`}
                    items={[
                      { label: 'Change name…', onSelect: () => setRenaming({ id: u.id, name: u.name }) }, // D131
                      ...roleOrder
                        .filter((r) => r !== u.workspaceRole)
                        .map((r) => ({
                          label: `Make ${workspaceRoleLabels[r]}`,
                          onSelect: () => void run(() => setWorkspaceRole(u.id, r), `${u.name} is a ${workspaceRoleLabels[r]} now.`),
                        })),
                      ...(u.id !== me.id ? [{ label: 'Remove from workspace', danger: true, onSelect: () => void remove(u.id, u.name, u.projects) }] : []),
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label="Workspace roles" className="flex flex-col gap-1 text-label font-normal text-text-muted">
        {roleOrder.map((r) => (
          <li key={r}>
            <span className="font-medium text-text">{workspaceRoleLabels[r]}</span>: {roleHelp[r]}.
          </li>
        ))}
        <li>What someone can do inside a project (Admin, Editor, Tester, Viewer) is set in that project's Members.</li>
        <li>
          <span className="font-medium text-text">Run code</span>: names this person's runs in connected projects (Run ST-12), so a run has one name on every computer.
        </li>
      </ul>
      <section aria-labelledby="workspace-settings" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <h2 id="workspace-settings" className="text-h3">
          Workspace settings
        </h2>
        <Field label="Who can create cloud projects" hint="Members can also create one from a local project in QAI Desktop (Connect to cloud) and become its Admin. Workspace viewers never create projects." className="max-w-md">
          {(p) => (
            <Select
              {...p}
              value={data.data.creation.setting}
              onChange={(e) => void run(() => setProjectCreation(e.target.value as 'admins' | 'everyone'), 'Saved.')}
            >
              <option value="everyone">Members and Workspace admins</option>
              <option value="admins">Workspace admins only</option>
            </Select>
          )}
        </Field>
      </section>
      <StatusLine status={status} />
      {adding && <AddUserDialog onClose={() => setAdding(false)} onAdded={(name) => { setAdding(false); setStatus({ tone: 'ok', text: `${name} added. Add them to a project in its Members.` }); data.retry(); }} />}
      {renaming && (
        <ChangeNameDialog
          person={renaming}
          onClose={() => setRenaming(null)}
          onSaved={(name) => {
            setRenaming(null);
            setStatus({ tone: 'ok', text: `Name changed to ${name}.` });
            data.retry();
          }}
        />
      )}
      {confirmDialog}
    </div>
  );
}

/** D131: Users › ⋯ › Change name… The person's name everywhere (BR-PEOPLE-01); their desktop shows it after its next cloud check. */
function ChangeNameDialog({ person, onClose, onSaved }: { person: { id: ID; name: string }; onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(person.name);
  const [error, setError] = useState<string | null>(null);
  const tooLong = name.trim().length > 60;
  async function save() {
    try {
      onSaved((await renameWorkspaceUser(person.id, name)).name);
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <Dialog
      title={`Change name · ${person.name}`}
      size="sm"
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || tooLong}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Name" required error={tooLong ? 'Use 60 characters or fewer.' : (error ?? undefined)}>
        {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} data-autofocus />}
      </Field>
    </Dialog>
  );
}

function AddUserDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (name: string) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function add() {
    try {
      onAdded((await addWorkspaceUser({ name, email })).name);
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <Dialog
      title="Add user"
      size="sm"
      onClose={onClose}
      onSubmit={() => void add()}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || !email.trim()}>
            Add user
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Name" required>
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} data-autofocus />}
        </Field>
        <Field label="Email" required error={error ?? undefined}>
          {(p) => <Input {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <p className="text-label font-normal text-text-muted">Prototype: no invitation email is sent.</p>
      </div>
    </Dialog>
  );
}
