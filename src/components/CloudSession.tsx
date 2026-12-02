import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Building2, LoaderCircle, LogIn } from 'lucide-react';
import { getSession, signIn, signOut, type CloudSession } from '@/data/api';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { errorText } from '@/components/StatusLine';
import { useAsync } from '@/app/hooks/useAsync';

/**
 * D119: QAI Cloud sign-in on this computer. One provider at the top of the app, so the top bar, Projects and Global
 * settings show the same state and any of them can open Sign in or Sign out.
 */
interface SessionApi {
  session: CloudSession | null;
  /** Open the sign-in step; `then` runs after signing in (e.g. the action that needed it). */
  requestSignIn: (then?: () => void) => void;
  requestSignOut: () => void;
}
const SessionContext = createContext<SessionApi>({ session: null, requestSignIn: () => undefined, requestSignOut: () => undefined });
export const useCloudSession = () => useContext(SessionContext);

export function CloudSessionProvider({ children }: { children: ReactNode }) {
  const loaded = useAsync(getSession, []);
  const [latest, setLatest] = useState<CloudSession | null>(null);
  const [dialog, setDialog] = useState<{ kind: 'in'; then?: () => void } | { kind: 'out' } | null>(null);
  const session = latest ?? (loaded.status === 'ready' ? loaded.data : null);
  const requestSignIn = useCallback((then?: () => void) => setDialog({ kind: 'in', ...(then ? { then } : {}) }), []);
  const requestSignOut = useCallback(() => setDialog({ kind: 'out' }), []);
  return (
    <SessionContext.Provider value={{ session, requestSignIn, requestSignOut }}>
      {children}
      {dialog?.kind === 'in' && session && (
        <SignInDialog
          session={session}
          onClose={() => setDialog(null)}
          onDone={(next) => {
            const then = dialog.then;
            setLatest(next);
            setDialog(null);
            // Carry on with what needed signing in; otherwise every screen reads the new state (statuses, uploads).
            if (then) then();
            else window.location.reload();
          }}
        />
      )}
      {dialog?.kind === 'out' && (
        <SignOutDialog
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            window.location.reload();
          }}
        />
      )}
    </SessionContext.Provider>
  );
}

/**
 * D119: sign in through the company's login page. The real product opens it in the system browser and comes back to QAI;
 * the prototype shows that page inside the dialog (step 2) and signs in as the person on this computer.
 */
function SignInDialog({ session, onClose, onDone }: { session: CloudSession; onClose: () => void; onDone: (next: CloudSession) => void }) {
  const [step, setStep] = useState<'intro' | 'company'>('intro');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function finish() {
    setBusy(true);
    setError(null);
    try {
      onDone(await signIn());
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={session.state === 'expired' ? 'Sign in again to QAI Cloud' : 'Sign in to QAI Cloud'}
      size="sm"
      onClose={onClose}
      footer={
        step === 'intro' ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" icon={LogIn} onClick={() => setStep('company')}>
              Continue in your browser
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={() => void finish()}>
              {busy ? 'Signing in…' : `Continue as ${session.user.name}`}
            </Button>
          </>
        )
      }
    >
      {step === 'intro' ? (
        <div className="flex flex-col gap-2">
          <p>{session.state === 'expired' ? 'Your company ended your sign-in. Sign in again to sync your projects.' : 'Sign in to sync projects with your team.'}</p>
          <p className="text-text-muted">QAI opens your company's sign-in page in your browser, then brings you back here. Your projects keep working while you're signed out.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-card border border-border">
          {/* Prototype: stands in for the company's sign-in page in the browser. */}
          <p className="border-b border-border bg-surface-muted px-3 py-1.5 font-mono text-label font-normal text-text-muted">login.example.com</p>
          <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
            <Building2 aria-hidden="true" className="size-7 text-text-muted" />
            <p className="font-semibold">{session.workspace}</p>
            <p className="text-text-muted">
              Signed in to your company account as <span className="font-medium text-text">{session.user.email}</span>
            </p>
            {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-text-muted motion-reduce:animate-none" />}
          </div>
          <p className="border-t border-border px-3 py-1.5 text-label font-normal text-text-muted">Prototype: in QAI this page opens in your browser.</p>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-failed-text">
          {error}
        </p>
      )}
    </Dialog>
  );
}

/** D119: sign out keeps every project on this computer; syncing and uploads wait until you sign in again. */
function SignOutDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      title="Sign out of QAI Cloud?"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={() => (setBusy(true), void signOut().then(onDone))}>
            {busy ? 'Signing out…' : 'Sign out'}
          </Button>
        </>
      }
    >
      <p>Your projects stay on this computer and keep working. Syncing and uploads wait until you sign in again.</p>
    </Dialog>
  );
}
