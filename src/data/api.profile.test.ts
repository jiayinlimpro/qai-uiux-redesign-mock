import * as api from './api';
import { resetMockDb, setMockLatency } from './mock/store';

beforeAll(() => setMockLatency(0));
beforeEach(() => resetMockDb());

describe('your profile (D118)', () => {
  it('records keep who made them; renaming the profile keeps them yours; reset settings keeps the profile', async () => {
    const before = await api.getGlobalSettings();
    expect(before.profile).toMatchObject({ id: 'person-local', name: 'Jia Yin' });
    const r = await api.overrideResult('res-12-abt-03', { status: 'passed', reason: 'Confirmed', proofLink: 'https://example.com/p' });
    expect(r.overrides!.at(-1)).toMatchObject({ by: 'Jia Yin', byId: 'person-local' });
    const [marked] = await api.markKnownIssue(['res-12-cnt-04'], { ticketRef: 'BUG-1' });
    expect(marked!.knownIssue).toMatchObject({ by: 'Jia Yin', byId: 'person-local' });
    await expect(api.saveProfile({ name: ' ' })).rejects.toThrow('Enter your name.');
    const after = await api.saveProfile({ name: ' Jia Yin Lim ' });
    expect(after.profile).toEqual({ id: 'person-local', name: 'Jia Yin Lim' });
    // New records carry the new name; the same person either way.
    const [again] = await api.markKnownIssue(['res-12-cnt-04'], { ticketRef: 'BUG-2' });
    expect(again!.knownIssue).toMatchObject({ by: 'Jia Yin Lim', byId: 'person-local' });
    expect((await api.resetSettings()).profile).toEqual({ id: 'person-local', name: 'Jia Yin Lim' });
    // Other settings saves never change it.
    expect((await api.saveGlobalSettings({ ...(await api.getGlobalSettings()), theme: 'dark' })).profile.name).toBe('Jia Yin Lim');
  });
});
