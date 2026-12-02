import { describe, expect, it } from 'vitest';
import { canReadFormat, compareVersions, needsUpdateToSync, nextMinorVersion, runBlockingRestart } from './versions';

describe('BR-UPDATE-01 compareVersions', () => {
  it('compares each part as a number', () => {
    expect(compareVersions('3.10.0', '3.9.2')).toBeGreaterThan(0);
    expect(compareVersions('3.0.0', '3.1.0')).toBeLessThan(0);
    expect(compareVersions('3.1', '3.1.0')).toBe(0);
  });
});

describe('BR-UPDATE-02 canReadFormat', () => {
  it('reads its own and older formats, refuses newer ones', () => {
    expect(canReadFormat(1, 1)).toBe(true);
    expect(canReadFormat(undefined, 1)).toBe(true);
    expect(canReadFormat(2, 1)).toBe(false);
  });
});

describe('BR-UPDATE-03 runBlockingRestart', () => {
  it('an AI run in progress blocks the restart; a manual run does not', () => {
    expect(runBlockingRestart([{ state: 'running', manual: true, number: 15 }])).toBeUndefined();
    expect(runBlockingRestart([{ state: 'completed', number: 12 }, { state: 'running', number: 14 }])?.number).toBe(14);
    expect(runBlockingRestart([{ state: 'paused', number: 13 }])).toBeUndefined();
  });
});

describe('BR-UPDATE-04 needsUpdateToSync', () => {
  it('only below QAI Cloud\'s minimum', () => {
    expect(needsUpdateToSync('3.0.0', undefined)).toBe(false);
    expect(needsUpdateToSync('3.0.0', '3.1.0')).toBe(true);
    expect(needsUpdateToSync('3.1.0', '3.1.0')).toBe(false);
  });
});

describe('nextMinorVersion', () => {
  it('bumps the minor version', () => expect(nextMinorVersion('3.0.0')).toBe('3.1.0'));
});
