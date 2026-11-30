import { createContext, useContext } from 'react';
import type { CloudProjectView } from '@/data/api';

/** The cloud project being viewed (C.2 / C.3), loaded once by CloudProjectLayout. */
export interface CloudProjectContextValue {
  view: CloudProjectView;
  reload: () => void;
}

export const CloudProjectContext = createContext<CloudProjectContextValue | null>(null);

export function useCloudProject(): CloudProjectContextValue {
  const v = useContext(CloudProjectContext);
  if (!v) throw new Error('useCloudProject must be used inside CloudProjectLayout');
  return v;
}
