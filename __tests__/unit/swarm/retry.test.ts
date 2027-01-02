import { maxAttemptsFor, retryDelayMs } from '../../../src/swarm/retry';

it('bounds attempts and exponential backoff', () => {
  expect(maxAttemptsFor(undefined, { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 100 })).toBe(3);
  expect(maxAttemptsFor(0, { maxRetries: 5, baseDelayMs: 10, maxDelayMs: 100 })).toBe(1);
  expect(maxAttemptsFor(99, { maxRetries: 0, baseDelayMs: 10, maxDelayMs: 100 })).toBe(11);
  expect(retryDelayMs(1, { baseDelayMs: 100, maxDelayMs: 350 })).toBe(100);
  expect(retryDelayMs(2, { baseDelayMs: 100, maxDelayMs: 350 })).toBe(200);
  expect(retryDelayMs(3, { baseDelayMs: 100, maxDelayMs: 350 })).toBe(350);
  expect(retryDelayMs(1, { baseDelayMs: 0, maxDelayMs: 350 })).toBe(0);
});
