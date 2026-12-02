import { useMemo } from 'react';
import { listPeople } from '@/data/api';
import { nameOfFrom, type NameOf } from '@/lib/people';
import { useGlobalSettings } from './settings';
import { useAsync } from './hooks/useAsync';

/** D118: names on records as the people are called now (this computer's profile and the workspace's people). */
export function useNameOf(): NameOf {
  const { settings } = useGlobalSettings();
  const people = useAsync(listPeople, []);
  const known = people.status === 'ready' ? people.data : [];
  return useMemo(() => nameOfFrom([...known, ...(settings.profile ? [settings.profile] : [])]), [known, settings.profile]);
}
