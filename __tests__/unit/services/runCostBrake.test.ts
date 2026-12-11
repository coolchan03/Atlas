import { createCostBrake, estimateTokens } from '../../../src/services/runCostBrake';

describe('run cost brake', () => {
  it('estimates about four characters per token, rounded up', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });

  it('lets a run continue until its total passes the budget, then stops it with a reason', () => {
    const brake = createCostBrake(10);
    expect(brake.record('x'.repeat(20)).ok).toBe(true);
    expect(brake.spent()).toBe(5);
    const over = brake.record('x'.repeat(40));
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.reason).toMatch(/past its limit of 10/);
  });
});
