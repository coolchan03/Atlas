import { SwarmBudgetTracker, addUsage, estimateOf } from '../../../src/swarm/budget';
import { SwarmBudgetError } from '../../../src/swarm/errors';

it('sanitizes estimates and adds usage with cost rounding', () => {
  expect(estimateOf({ tokens: -5, costUsd: 0.1, toolCalls: 2 })).toEqual({ tokens: 0, costUsd: 0.1, toolCalls: 2, wallMs: 0 });
  const sum = addUsage({ tokens: 1, costUsd: 0.1, toolCalls: 2, wallMs: 0 }, { tokens: 2, costUsd: 0.2, toolCalls: 1 });
  expect(sum).toEqual({ tokens: 3, costUsd: 0.3, toolCalls: 3, wallMs: 0 });
});

it('refuses estimated budgets before work starts', () => {
  const tracker = new SwarmBudgetTracker({ tokens: 10, toolCalls: 2 }, () => 1000);
  expect(() => tracker.preflight([{ id: 'a', estimatedUsage: { tokens: 8, toolCalls: 2 } }])).not.toThrow();
  expect(() => tracker.preflight([{ id: 'a', estimatedUsage: { tokens: 11 } }])).toThrow(/Estimated tokens/);
  try {
    tracker.preflight([{ id: 'a', estimatedUsage: { toolCalls: 3 } }]);
  } catch (error) {
    expect(error).toBeInstanceOf(SwarmBudgetError);
    expect((error as SwarmBudgetError).kind).toBe('preflight');
  }
  // Finished tasks are not estimated a second time when resuming.
  expect(() => tracker.preflight([{ id: 'a', estimatedUsage: { tokens: 999 } }], new Set(['a']))).not.toThrow();
});

it('tracks live tokens, cost, tool calls and wall time, and throws once over a limit', () => {
  let now = 1000;
  const tracker = new SwarmBudgetTracker({ tokens: 100, costUsd: 1, toolCalls: 3, wallMs: 5000 }, () => now);
  expect(() => new SwarmBudgetTracker({ tokens: 0 }, () => now)).toThrow(/positive/);
  tracker.markStarted(now);
  tracker.add({ tokens: 40, costUsd: 0.25, toolCalls: 1 });
  now += 1000;
  expect(tracker.snapshot()).toMatchObject({ used: { tokens: 40, costUsd: 0.25, toolCalls: 1, wallMs: 1000 }, remaining: { tokens: 60, toolCalls: 2, wallMs: 4000 } });
  expect(() => tracker.add({ tokens: 61 })).toThrow(SwarmBudgetError);
  expect(tracker.snapshot().exceeded).toMatch(/tokens/);
  const fresh = new SwarmBudgetTracker({ costUsd: 1, wallMs: 100 }, () => now);
  fresh.markStarted(now);
  now += 250;
  expect(() => fresh.check()).toThrow(/wall time/);
  const quiet = new SwarmBudgetTracker({ toolCalls: 1 }, () => now);
  quiet.addQuietly({ toolCalls: 2 });
  expect(quiet.snapshot().exceeded).toMatch(/tool calls/);
});
