import { CloudCheck, CloudOff, CloudUpload } from 'lucide-react';
import type { RunUpload } from '@/data/api';

const view: Record<RunUpload, { Icon: typeof CloudCheck; text: string; title: string; className: string }> = {
  uploaded: { Icon: CloudCheck, text: 'Uploaded', title: 'Results and screenshots are in QAI Cloud', className: 'text-text-muted' },
  uploading: { Icon: CloudUpload, text: 'Uploading screenshots', title: 'Results are in QAI Cloud; screenshots are still going up in the background', className: 'text-accent' },
  waiting: { Icon: CloudOff, text: 'Waiting to upload', title: 'Uploads by itself when you are online', className: 'text-cc-text' },
};

/**
 * D101: how one of this computer's runs is uploading to QAI Cloud (Runs list, run header). Results upload as each test
 * finishes; screenshots follow at low priority; offline they wait and go up when you're back online.
 */
export function RunUploadState({ state }: { state: RunUpload }) {
  const v = view[state];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${v.className}`} title={v.title}>
      <v.Icon aria-hidden="true" className="size-4 shrink-0" />
      {v.text}
    </span>
  );
}
