/** Damaged saved data must be skipped, not crash the screen or stop a backup. */
import { decodeTrail } from '../../../src/trail/background';

describe('damaged trail snapshot', () => {
  it('returns nothing for text that is not JSON', () => {
    expect(decodeTrail('{not json')).toBeNull();
    expect(decodeTrail('')).toBeNull();
    expect(decodeTrail(null)).toBeNull();
  });
  it('still reads a good snapshot', () => {
    const good = JSON.stringify({ id: 't1', startedAt: 1000, points: [{ lat: 1, lon: 2, t: 1001 }] });
    expect(decodeTrail(good)?.id).toBe('t1');
  });
});
