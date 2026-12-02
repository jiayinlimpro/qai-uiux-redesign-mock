import type { ID, Profile } from '@/data/types';

/**
 * D118 (BR-PEOPLE-01): one person, one name. Records keep who made them (`byId`) and the name at the time (`by`); screens
 * show the person's current name when they know the person, else the stored name (older records, people they don't know).
 */
export type NameOf = (by: string | undefined, byId?: ID) => string;

export function nameOfFrom(people: Pick<Profile, 'id' | 'name'>[]): NameOf {
  const names = new Map(people.map((p) => [p.id, p.name]));
  return (by, byId) => (byId && names.get(byId)) || by || '';
}

/** BR-PEOPLE-02: a profile name is required, trimmed, at most 60 characters. */
export function validateProfileName(name: string): string | undefined {
  const t = name.trim();
  if (!t) return 'Enter your name.';
  if (t.length > 60) return 'Keep it under 60 characters.';
  return undefined;
}
