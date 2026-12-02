import { CheckCheck, CircleStop, Hand, LoaderCircle, Pause, Unplug } from 'lucide-react';
import type { Run } from '@/data/types';
import { Chip } from '@/components/ui/chip';

/** Run state (screens/06-runs.md 5.4): Running x/y · In progress x/y (manual, D113) · Paused · Interrupted at x/y · Completed · Stopped at x/y (D55), each with its icon (D80). D121: ended runs are muted text, not chips. */
export function RunStateChip({ run }: { run: Pick<Run, 'state' | 'progress' | 'stoppedAt' | 'manual'> }) {
  const at = `${run.progress.done}/${run.progress.total}`;
  // D113: a manual run is In progress (a person is testing; nothing spins).
  if (run.state === 'running' && run.manual) return <Chip tone="info" icon={Hand}>In progress {at}</Chip>;
  if (run.state === 'running')
    return (
      <Chip tone="info" icon={LoaderCircle} className="[&_svg]:animate-spin motion-reduce:[&_svg]:animate-none">
        Running {at}
      </Chip>
    );
  if (run.state === 'paused') return <Chip tone="cc" icon={Pause}>Paused</Chip>;
  if (run.state === 'interrupted') return <Chip tone="cc" icon={Unplug}>Interrupted at {at}</Chip>;
  // Ended runs read as plain text, so the runs that need someone stand out in a long list.
  if (run.stoppedAt)
    return (
      <span className="inline-flex items-center gap-1.5 text-text-muted">
        <CircleStop aria-hidden="true" className="size-3.5" />
        Stopped at {`${run.stoppedAt.done}/${run.stoppedAt.total}`}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-text-muted">
      <CheckCheck aria-hidden="true" className="size-3.5" />
      Completed
    </span>
  );
}
