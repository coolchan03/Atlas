/** Both phones show the same last-sync time: the later of the two snapshot times, and a garbage time is ignored. */
import { markSent, sharedSyncTime } from '../../../src/services/nearbySync/merge';

it('picks the later of this phone\'s send time and the other phone\'s', () => {
  const mine = markSent();
  expect(sharedSyncTime(mine - 5000)).toBe(new Date(mine).toISOString());
  expect(sharedSyncTime(mine + 5000)).toBe(new Date(mine + 5000).toISOString());
});

it('ignores a missing, odd or far-future time from the other phone', () => {
  const mine = markSent();
  for (const bad of [undefined, 'x', NaN, Date.now() + 10 * 86400000]) expect(sharedSyncTime(bad)).toBe(new Date(mine).toISOString());
});
