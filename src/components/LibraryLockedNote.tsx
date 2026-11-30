import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useProject } from '@/app/projectContext';
import { canChangeLibrary, projectRoleLabels } from '@/lib/accessRules';

/** D106: whether this connected project's library is locked for you (a Tester), and why, for disabled buttons. */
export function useLibraryLock(): { locked: boolean; reason?: string } {
  const project = useProject();
  const role = project.cloud?.role;
  if (canChangeLibrary(role)) return { locked: false };
  return { locked: true, reason: `Your role in this project is ${projectRoleLabels[role!]}. Ask a project Admin to change test cases.` };
}

/**
 * D106: shown above the library (Suites, Knowledge, Environments, Edit test, Ready for Suites) when your role is Tester:
 * what you can do and what is locked. Locked buttons say why in their tooltip.
 */
export function LibraryLockedNote({ className }: { className?: string }) {
  const project = useProject();
  const { locked } = useLibraryLock();
  if (!locked) return null;
  return (
    <p role="note" className={`flex items-start gap-2 rounded-card border border-border bg-surface-muted px-4 py-2.5 ${className ?? ''}`}>
      <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-muted" />
      <span>
        <span className="font-semibold">You're a {projectRoleLabels[project.cloud!.role!]} in this project.</span>{' '}
        <span className="text-text-muted">
          You can run tests, review results, override and mark known issues. Changing suites, tests, environments and knowledge is locked; ask a project Admin.
        </span>
      </span>
    </p>
  );
}

/**
 * D106: a library action that is a link (New test, Import, Edit): disabled with the reason when the library is locked.
 */
export function LibraryLink({ to: href, className, children, ...rest }: { to: string; className: string; children: ReactNode; 'aria-label'?: string; title?: string; state?: unknown }) {
  const { locked, reason } = useLibraryLock();
  if (locked) {
    return (
      <button type="button" disabled title={reason} aria-label={rest['aria-label']} className={className}>
        {children}
      </button>
    );
  }
  return (
    <Link to={href} className={className} aria-label={rest['aria-label']} title={rest.title} state={rest.state}>
      {children}
    </Link>
  );
}
