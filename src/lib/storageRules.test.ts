import { describe, expect, it } from 'vitest';
import { screenshotIdsOf } from './storageRules';

describe('BR-KEEP-01 screenshotIdsOf', () => {
  it('counts each screenshot once, every browser included', () => {
    const r = { steps: [{ screenshotId: 'a' }, { screenshotId: 'b' }, {}], perBrowser: [{ steps: [{ screenshotId: 'a' }, { screenshotId: 'c' }] }, {}] };
    expect(screenshotIdsOf([r] as never).size).toBe(3);
  });
});
