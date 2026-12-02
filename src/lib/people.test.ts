import { nameOfFrom, validateProfileName } from './people';

describe('one person, one name (BR-PEOPLE, D118)', () => {
  it('a record shows the current name of a known person, else the name it was made with', () => {
    const nameOf = nameOfFrom([{ id: 'p1', name: 'Jia Yin Lim' }]);
    expect(nameOf('Jia Yin', 'p1')).toBe('Jia Yin Lim');
    expect(nameOf('Sam Tan', 'someone-else')).toBe('Sam Tan');
    expect(nameOf('Old record')).toBe('Old record');
    expect(nameOf(undefined)).toBe('');
  });
  it('a profile name is required and short', () => {
    expect(validateProfileName('  ')).toBe('Enter your name.');
    expect(validateProfileName('x'.repeat(61))).toMatch(/60 characters or fewer/);
    expect(validateProfileName('Jia Yin Lim')).toBeUndefined();
  });
});
