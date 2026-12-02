import { useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Bot, Ellipsis, HardDrive, Info, type LucideIcon, Pencil, PiggyBank, Plus, SunMoon, UserRound, Wrench } from 'lucide-react';
import { getGlobalSettings, saveGlobalSettings, saveProfile, type ModelSwitch } from '@/data/api';
import type { AiProvider, GlobalSettings } from '@/data/types';
import { Button, buttonClasses } from '@/components/ui/button';
import { Checkbox, Field, Input, RadioGroup } from '@/components/ui/field';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { Menu } from '@/components/ui/menu';
import { CostSavingFields } from '@/components/CostSavingFields';
import { StatusLine, type SaveStatus } from '@/components/StatusLine';
import { SectionHeading } from '@/components/SectionCard';
import { useGlobalSettings } from '@/app/settings';
import { to } from '@/app/routes';
import { isCostSavingComplete, type CostSavingForm } from '@/lib/providers';
import { validateProfileName } from '@/lib/people';
import { useCloudSession } from '@/components/CloudSession';
import { ProviderDialog } from './ProviderDialog';
import { RemoveProviderDialog } from './RemoveProviderDialog';
import { DataActions } from './DataActions';
import { SampleDataAction } from './SampleDataAction';
import { AboutSection } from './AboutSection';

type Save = (change: (current: GlobalSettings) => GlobalSettings, secrets?: { typeSafeKey?: string }) => Promise<SaveStatus>;

/**
 * 2.3 Global settings (screens/01-global.md): header "← Back" + "Global settings · Applies to all projects".
 * Back returns to the screen it was opened from, or Projects.
 * Saving (D32): toggles save at once with "Saved."; providers and the Browser Use + Jev fields use explicit Save / Cancel.
 */
export function GlobalSettingsScreen() {
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { settings, reload } = useGlobalSettings();
  const [editing, setEditing] = useState<AiProvider | 'new' | null>(null);
  const [removing, setRemoving] = useState<AiProvider | null>(null);
  const [providerStatus, setProviderStatus] = useState<SaveStatus>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /**
   * Saves run one after another, each applying its change to the latest saved settings,
   * so quick successive changes neither overtake nor undo each other.
   */
  const save: Save = (change, secrets) => {
    const run = queue.current.then(async (): Promise<SaveStatus> => {
      try {
        await saveGlobalSettings(change(await getGlobalSettings()), secrets);
        await reload();
        return { tone: 'ok', text: 'Saved.' };
      } catch (e) {
        return { tone: 'error', text: `Couldn't save: ${e instanceof Error ? e.message : String(e)}` };
      }
    });
    queue.current = run;
    return run;
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-topbar shrink-0 items-center gap-4 border-b border-border bg-surface px-5">
        <Link to={from ?? to.projects()} className={buttonClasses({ size: 'sm' })}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back
        </Link>
        <h1 className="text-h3">Global settings</h1>
        <p className="text-text-muted">Applies to all projects</p>
      </header>
      <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-auto bg-bg focus:outline-none">
        <div className="mx-auto flex max-w-[900px] flex-col gap-5 p-6">
          <Section icon={UserRound} title="Account" description="Your name on the runs, results and marks you make on this computer.">
            <ProfileSection />
          </Section>

          <Section
            icon={Bot}
            title="AI providers"
            action={
              <Button icon={Plus} size="sm" onClick={() => setEditing('new')}>
                Add provider
              </Button>
            }
          >
            {settings.providers.length > 0 && (
              <Table>
                <thead>
                  <tr>
                    <Th>Provider</Th>
                    <Th>Key</Th>
                    <Th>Default model</Th>
                    <Th>
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {settings.providers.map((p) => (
                    <Tr key={p.id}>
                      <Td>{p.label}</Td>
                      <Td>{p.hasSecret ? <span aria-label="Saved">••••••••</span> : <span className="text-text-muted">Not set</span>}</Td>
                      <Td>{p.defaultModel}</Td>
                      <Td className="whitespace-nowrap text-right">
                        <div className="inline-flex gap-2">
                          <Button icon={Pencil} size="sm" onClick={() => setEditing(p)}>
                            Edit<span className="sr-only"> {p.label}</span>
                          </Button>
                          <Menu
                            variant="ghost"
                            iconOnly
                            label={<Ellipsis aria-hidden="true" />}
                            accessibleLabel={`More actions for ${p.label}`}
                            items={[{ label: 'Remove', danger: true, onSelect: () => setRemoving(p) }]}
                          />
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
            {settings.providers.length === 0 && (
              // D120: no AI provider (Skip for now, or the last one removed): manual testing still works.
              <p className="text-text-muted">No AI provider yet. You can still test manually; running with AI and AI explore need one.</p>
            )}
            <StatusLine status={providerStatus} />
          </Section>

          <Section icon={PiggyBank} title="Cost saving (optional)" description="Browser Use + Jev: a cheaper, faster agent for AI runs and failure classification.">
            <CostSavingSection settings={settings} save={save} />
          </Section>

          <Section icon={SunMoon} title="Appearance">
            <AutoSave>
              {(report) => (
                <RadioGroup
                  legend="Theme"
                  hideLegend
                  name="theme"
                  value={settings.theme}
                  options={[
                    { value: 'system', label: 'Follow system' },
                    { value: 'light', label: 'Light' },
                    { value: 'dark', label: 'Dark' },
                  ]}
                  onChange={(theme) => void save((s) => ({ ...s, theme })).then(report)}
                />
              )}
            </AutoSave>
          </Section>

          <Section icon={Info} title="About QAI">
            <AboutSection developerMode={settings.developerMode} />
          </Section>

          <Section icon={HardDrive} title="Data on this computer">
            <DataActions />
          </Section>

          <Section icon={Wrench} title="Advanced">
            <AutoSave>
              {(report) => (
                <div>
                  <Checkbox
                    label="Developer mode"
                    checked={settings.developerMode}
                    aria-describedby="dev-mode-help"
                    onChange={(e) => {
                      const developerMode = e.target.checked;
                      void save((s) => ({ ...s, developerMode })).then(report);
                    }}
                  />
                  <p id="dev-mode-help" className="ml-6 text-label font-normal text-text-muted">
                    Opens a log window during runs.
                  </p>
                </div>
              )}
            </AutoSave>
            {settings.developerMode && <SampleDataAction />}
          </Section>
        </div>
      </main>

      {editing && (
        <ProviderDialog
          provider={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setProviderStatus({ tone: 'ok', text: 'Saved.' });
            void reload();
          }}
        />
      )}
      {removing && (
        <RemoveProviderDialog
          provider={removing}
          providers={settings.providers}
          onClose={() => setRemoving(null)}
          onRemoved={(switched) => {
            setRemoving(null);
            setProviderStatus({ tone: 'ok', text: removedMessage(removing.label, switched) });
            void reload();
          }}
        />
      )}
    </div>
  );
}

/** BR-PROVIDER-03: tell the user which projects switched model. */
function removedMessage(label: string, switched: ModelSwitch[]): string {
  if (switched.length === 0) return `Removed ${label}.`;
  const names = switched.map((s) => s.projectName).join(', ');
  if (!switched[0]!.to) return `Removed ${label}. ${names} ${switched.length === 1 ? 'has' : 'have'} no default AI model until you add a provider.`;
  return `Removed ${label}. ${names} ${switched.length === 1 ? 'now uses' : 'now use'} ${switched[0]!.to} as the default model.`;
}

function Section({ icon, title, description, action, children }: { icon?: LucideIcon; title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  const id = `section-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="rounded-card border border-border bg-surface p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <SectionHeading id={id} icon={icon} title={title} description={description} />
        {action}
      </div>
      {children}
    </section>
  );
}

/** Shows "Saved." / errors for a toggle that saves on change. */
function AutoSave({ children }: { children: (report: (s: SaveStatus) => void) => ReactNode }) {
  const [status, setStatus] = useState<SaveStatus>(null);
  return (
    <>
      {children(setStatus)}
      <StatusLine status={status} />
    </>
  );
}


/**
 * Browser Use + Jev (D32). The on/off box saves at once when that leaves a working setup:
 * turning off always; turning on only if a TypeSafe key is already saved. The key, model and reasoning use Save / Cancel,
 * and Save stays disabled until the required fields are filled, so partial secrets are never saved.
 */
function CostSavingSection({ settings, save }: { settings: GlobalSettings; save: Save }) {
  const saved = settings.costSaving;
  const fromSaved = (enabled: boolean): CostSavingForm => ({ enabled, typeSafeModel: saved.typeSafeModel, reasoning: saved.reasoning, typeSafeKey: '' });
  const [form, setForm] = useState<CostSavingForm>(() => fromSaved(saved.enabled));
  const [status, setStatus] = useState<SaveStatus>(null);
  const [busy, setBusy] = useState(false);

  const dirty = form.enabled !== saved.enabled || form.typeSafeKey !== '' || form.typeSafeModel !== saved.typeSafeModel || form.reasoning !== saved.reasoning;
  const complete = isCostSavingComplete(form, { keySaved: saved.hasKey });

  async function persist(next: CostSavingForm) {
    setBusy(true);
    const { typeSafeKey, ...rest } = next;
    const result = await save((s) => ({ ...s, costSaving: { ...rest, typeSafeModel: rest.typeSafeModel.trim(), hasKey: s.costSaving.hasKey } }), { typeSafeKey });
    setBusy(false);
    if (result?.tone === 'ok') setForm({ ...next, typeSafeKey: '' });
    setStatus(result);
  }

  function onToggle(enabled: boolean) {
    if (!enabled) return void persist(fromSaved(false)); // off: saved at once, unsaved field edits dropped
    if (saved.hasKey && saved.typeSafeModel.trim() !== '') return void persist(fromSaved(true)); // on with a saved key
    setForm(fromSaved(true));
    setStatus({ tone: 'info', text: 'Enter the TypeSafe API key, then Save to turn this on.' });
  }

  return (
    <>
      <CostSavingFields
        form={form}
        checkboxLabel="Browser Use + Jev"
        keySaved={saved.hasKey}
        onChange={(next) => {
          if (next.enabled !== form.enabled) return onToggle(next.enabled);
          setForm(next);
          setStatus(null); // an earlier "Saved." must not suggest these new edits are saved
        }}
      />
      {form.enabled && (
        <div className="ml-6 mt-3 flex gap-2">
          <Button variant="primary" size="sm" disabled={!dirty || !complete || busy} onClick={() => void persist(form)}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          <Button
            size="sm"
            disabled={!dirty || busy}
            onClick={() => {
              setForm(fromSaved(saved.enabled));
              setStatus(null);
            }}
          >
            Cancel
          </Button>
        </div>
      )}
      <StatusLine status={status} />
    </>
  );
}

/** D118: your profile. Changing the name changes it on everything you made, earlier records too (they keep who, not just a name). */
function ProfileSection() {
  const { settings, reload } = useGlobalSettings();
  const { session, requestSignIn, requestSignOut } = useCloudSession();
  // D119: a profile linked to a QAI Cloud account takes its name from there.
  if (session && session.user.id === settings.profile?.id) {
    const signedIn = session.state === 'signed_in';
    return (
      <div className="flex flex-col gap-3">
        <div>
          <p className="text-label text-text-muted">Your name</p>
          <p className="font-medium">{settings.profile.name}</p>
          <p className="text-label font-normal text-text-muted">From your QAI Cloud account. A Workspace admin changes it in QAI Cloud › Users.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <p className="min-w-0 flex-1">
            <span className="text-label text-text-muted">QAI Cloud</span>
            <span className="block">
              {signedIn ? `Signed in as ${session.user.email} · ${session.workspace}` : session.state === 'expired' ? 'Your sign-in ended. Your projects keep working; syncing waits.' : 'Not signed in. Your projects keep working; syncing waits.'}
            </span>
          </p>
          {signedIn ? (
            <Button size="sm" onClick={requestSignOut}>
              Sign out
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={() => requestSignIn()}>
              {session.state === 'expired' ? 'Sign in again' : 'Sign in'}
            </Button>
          )}
        </div>
      </div>
    );
  }
  return <LocalProfileName settings={settings} reload={reload} />;
}

/** D118: a profile not linked to QAI Cloud: the name is edited here. */
function LocalProfileName({ settings, reload }: { settings: GlobalSettings; reload: () => Promise<unknown> }) {
  const saved = settings.profile?.name ?? '';
  const [name, setName] = useState(saved);
  const [status, setStatus] = useState<SaveStatus>(null);
  const error = validateProfileName(name);
  const dirty = name.trim() !== saved;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (error || !dirty) return;
        void saveProfile({ name })
          .then(reload)
          .then(() => setStatus({ tone: 'ok', text: 'Saved. Your runs, results and marks show the new name.' }))
          .catch((err: unknown) => setStatus({ tone: 'error', text: `Couldn't save: ${err instanceof Error ? err.message : String(err)}` }));
      }}
    >
      <Field label="Your name" error={dirty ? error : undefined} className="max-w-sm">
        {(p) => <Input {...p} value={name} autoComplete="name" onChange={(e) => (setName(e.target.value), setStatus(null))} />}
      </Field>
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={!dirty || Boolean(error)}>
          Save
        </Button>
        <Button size="sm" disabled={!dirty} onClick={() => (setName(saved), setStatus(null))}>
          Cancel
        </Button>
      </div>
      <StatusLine status={status} />
    </form>
  );
}
