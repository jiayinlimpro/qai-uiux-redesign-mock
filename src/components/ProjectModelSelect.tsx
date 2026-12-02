import { useEffect } from 'react';
import { listModels } from '@/data/api';
import type { AiProvider } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/field';
import { useAsync } from '@/app/hooks/useAsync';
import { useGlobalSettings } from '@/app/settings';

/** Models from every configured provider, each provider's default model first. AWS Bedrock offers its typed model ID. */
export async function modelOptions(providers: AiProvider[]): Promise<{ provider: AiProvider; models: string[] }[]> {
  return Promise.all(
    providers.map(async (provider) => {
      const listed = provider.kind === 'aws_bedrock' ? [] : await listModels(provider.kind);
      return { provider, models: [provider.defaultModel, ...listed.filter((m) => m !== provider.defaultModel)] };
    }),
  );
}

interface ProjectModelSelectProps {
  label: string;
  hint?: string;
  /** Empty: the first provider's default model is chosen (New project). */
  value: string;
  onChange: (model: string) => void;
  disabled?: boolean;
}

/**
 * Default AI model of a project (1.3, 2.2), from the AI providers in Global settings.
 * A model no provider offers any more (e.g. after removing a provider) stays visible, marked as such.
 */
export function ProjectModelSelect({ label, hint, value, onChange, disabled }: ProjectModelSelectProps) {
  const { settings } = useGlobalSettings();
  const groups = useAsync(() => modelOptions(settings.providers), [settings.providers]);
  const offered = groups.status === 'ready' ? groups.data.flatMap((g) => g.models) : [];
  const first = groups.status === 'ready' ? groups.data[0]?.models[0] : undefined;

  useEffect(() => {
    if (!value && first) onChange(first);
  }, [value, first, onChange]);

  if (groups.status === 'ready' && groups.data.length === 0) {
    // D113/D120: no AI provider: no model to choose; the first provider added sets it.
    return (
      <p className="rounded-control border border-border bg-surface-muted px-3 py-2.5 text-text-muted">
        <span className="font-semibold text-text">{label}:</span> none yet. Add an AI provider in Global settings to run with AI; you can test manually now.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Field label={label} required hint={hint} error={groups.status === 'error' ? "Couldn't load the model list." : undefined}>
        {(p) => (
          <Select {...p} value={value} disabled={disabled || groups.status !== 'ready'} onChange={(e) => onChange(e.target.value)}>
            {groups.status === 'loading' && <option value={value}>Loading models…</option>}
            {groups.status === 'ready' && value && !offered.includes(value) && <option value={value}>{value} (not offered by your AI providers)</option>}
            {groups.status === 'ready' &&
              groups.data.map((g) => (
                <optgroup key={g.provider.id} label={g.provider.label}>
                  {g.models.map((m) => (
                    <option key={`${g.provider.id}-${m}`} value={m}>
                      {m}
                    </option>
                  ))}
                </optgroup>
              ))}
          </Select>
        )}
      </Field>
      {groups.status === 'error' && (
        <Button size="sm" className="self-start" onClick={groups.retry}>
          Retry<span className="sr-only"> loading the model list</span>
        </Button>
      )}
    </div>
  );
}
