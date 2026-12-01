import { CheckCheck, CircleStop, Hand, LoaderCircle, Pause, Unplug } from 'lucide-react';
import type { Run } from '@/data/types';
import { Chip } from '@/components/ui/chip';

/** Run state (screens/06-runs.md 5.4): Running x/y · In progress x/y (manual, D113) · Paused · Interrupted at x/y · Completed · Stopped at x/y (D55), each with its icon (D80). */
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
  if (run.stoppedAt) return <Chip icon={CircleStop}>Stopped at {`${run.stoppedAt.done}/${run.stoppedAt.total}`}</Chip>;
  return <Chip icon={CheckCheck}>Completed</Chip>;
}
