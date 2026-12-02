import { useMemo } from 'react';
import { nameOfFrom, type NameOf } from '@/lib/people';
import { useGlobalSettings } from './settings';

/** D118: names on records as the people are called now (this computer's profile; the stored name for anyone else). */
export function useNameOf(): NameOf {
  const { settings } = useGlobalSettings();
  return useMemo(() => nameOfFrom(settings.profile ? [settings.profile] : []), [settings.profile]);
}
