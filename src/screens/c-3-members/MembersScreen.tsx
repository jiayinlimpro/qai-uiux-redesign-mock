import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { addProjectMember, listWorkspaceUsers, removeProjectMember, setProjectMemberRole } from '@/data/api';
import type { ID, ProjectRole } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Select } from '@/components/ui/field';
import { StatusLine, errorText, type SaveStatus } from '@/components/StatusLine';
import { useConfirm } from '@/components/useConfirm';
import { useAsync } from '@/app/hooks/useAsync';
import { useCloudProject } from '../c-2-cloud-suites/cloudContext';

const roleText: Record<ProjectRole, string> = { admin: 'Admin', qa: 'QA', viewer: 'Viewer' };
const roleHelp: Record<ProjectRole, string> = {
  admin: 'Manages members and roles; syncs in QAI Desktop',
  qa: 'Syncs in QAI Desktop',
  viewer: 'Views the project in QAI Cloud only',
};
const ROLES: ProjectRole[] = ['admin', 'qa', 'viewer'];

/**
 * C.3 QAI Cloud › project › Members (16-cloud.md, BR-SYNC-15/16): who is in the project and their role. A project Admin
 * or Workspace admin adds people, changes roles and removes members; everyone else sees the list. A project always keeps
 * one Admin.
 */
export function MembersScreen() {
  const { view, reload } = useCloudProject();
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState<SaveStatus>(null);
  const [confirm, confirmDialog] = useConfirm();

  async function run(action: () => Promise<void>, ok: string) {
    try {
      await action();
      setStatus({ tone: 'ok', text: ok });
      reload();
    } catch (e) {
      setStatus({ tone: 'error', text: errorText(e) });
    }
  }

  async function remove(userId: ID, name: string) {
    const yes = await confirm({
      title: `Remove ${name} from ${view.project.name}?`,
      body: <p>{name} can no longer sync or view this project. Changes they haven't synced stay on their computer and are not sent.</p>,
      confirmLabel: 'Remove member',
      danger: true,
    });
    if (yes) await run(() => removeProjectMember(view.project.id, userId), `${name} removed.`);
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-8 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-h2">Members</h2>
          <p className="text-text-muted">Who works on {view.project.name}, and who can sync it. Workspace admins and Workspace viewers see every project.</p>
        </div>
        {view.canManage && (
          <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
            Add member
          </Button>
        )}
      </div>
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border text-label text-text-muted">
              {['Name', 'Email', 'Role', ...(view.canManage ? [''] : [])].map((h, i) => (
                <th key={i} scope="col" className="px-4 py-2.5">
                  {h || <span className="sr-only">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.members.map((m) => (
              <tr key={m.user.id} className="border-b border-border last:border-b-0">
                <td className="px-4 py-3 font-medium">{m.user.name}</td>
                <td className="px-4 py-3 text-text-muted">{m.user.email}</td>
                <td className="px-4 py-3">
                  {view.canManage ? (
                    <Select
                      aria-label={`Role of ${m.user.name}`}
                      value={m.role}
                      className="h-8 w-36"
                      onChange={(e) => void run(() => setProjectMemberRole(view.project.id, m.user.id, e.target.value as ProjectRole), `${m.user.name} is ${roleText[e.target.value as ProjectRole]} now.`)}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {roleText[r]}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    roleText[m.role]
                  )}
                </td>
                {view.canManage && (
                  <td className="px-4 py-3 text-right">
                    {/* BR-SYNC-16: the only Admin can't be removed, so it isn't offered. */}
                    {m.role === 'admin' && view.members.filter((x) => x.role === 'admin').length === 1 ? (
                      <span className="text-label font-normal text-text-muted">Only Admin</span>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => void remove(m.user.id, m.user.name)}>
                        Remove<span className="sr-only"> {m.user.name}</span>
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid gap-1 text-label font-normal text-text-muted sm:grid-cols-3">
        {ROLES.map((r) => (
          <div key={r}>
            <dt className="inline font-medium text-text">{roleText[r]}:</dt> <dd className="inline">{roleHelp[r]}</dd>
          </div>
        ))}
      </dl>
      <StatusLine status={status} />
      {adding && (
        <AddMemberDialog
          memberIds={view.members.map((m) => m.user.id)}
          onClose={() => setAdding(false)}
          onAdd={async (userId, role, name) => {
            setAdding(false);
            await run(() => addProjectMember(view.project.id, userId, role), `${name} added as ${roleText[role]}.`);
          }}
        />
      )}
      {confirmDialog}
    </div>
  );
}

function AddMemberDialog({ memberIds, onClose, onAdd }: { memberIds: ID[]; onClose: () => void; onAdd: (userId: ID, role: ProjectRole, name: string) => void }) {
  const users = useAsync(listWorkspaceUsers, []);
  const candidates = users.status === 'ready' ? users.data.filter((u) => !memberIds.includes(u.id)) : [];
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<ProjectRole>('qa');
  const chosen = candidates.find((u) => u.id === userId) ?? candidates[0];
  return (
    <Dialog
      title="Add member"
      size="sm"
      onClose={onClose}
      onSubmit={() => chosen && onAdd(chosen.id, role, chosen.name)}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!chosen}>
            Add member
          </Button>
        </>
      }
    >
      {users.status === 'ready' && candidates.length === 0 ? (
        <p className="text-text-muted">Everyone in the workspace is already a member. A Workspace admin adds new people in Users.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <Field label="Person">
            {(p) => (
              <Select {...p} value={chosen?.id ?? ''} onChange={(e) => setUserId(e.target.value)}>
                {candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.email}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Role" hint={roleHelp[role]}>
            {(p) => (
              <Select {...p} value={role} onChange={(e) => setRole(e.target.value as ProjectRole)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleText[r]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      )}
    </Dialog>
  );
}
