/** Two devices opened together must not keep refusing each other every minute. Pure timing rules. */
import { BUSY_REFUSAL, collisionRetryDelay, isBusyRefusal, pollInterval } from '../../../src/services/nearbySync/timing';

describe('sync timing', () => {
  it('polls about once a minute, each device at its own rate', () => {
    expect(pollInterval(() => 0)).toBe(50_000);
    expect(pollInterval(() => 0.999)).toBeLessThan(70_000);
    expect(pollInterval(() => 0.25)).not.toBe(pollInterval(() => 0.75));
  });

  it('retries a refused-while-busy sync after a short random wait', () => {
    expect(collisionRetryDelay(() => 0)).toBe(1_000);
    expect(collisionRetryDelay(() => 0.999)).toBeLessThan(6_000);
  });

  it('recognises only the busy refusal', () => {
    expect(isBusyRefusal(new Error(BUSY_REFUSAL))).toBe(true);
    expect(isBusyRefusal(new Error('Device has not been paired'))).toBe(false);
    expect(isBusyRefusal(BUSY_REFUSAL)).toBe(false);
  });
});
