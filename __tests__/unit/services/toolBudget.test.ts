/** How long one turn may keep calling tools: a coding chat needs room for write, test, read the error, fix and test again. */
import { toolBudgetFor } from '../../../src/services/generationToolLoop';

describe('toolBudgetFor', () => {
  it('keeps an ordinary chat short', () => {
    expect(toolBudgetFor(['web_search', 'calculator'], true)).toEqual({ iterations: 3, calls: 5 });
  });

  it('gives a library research chat more rounds', () => {
    expect(toolBudgetFor(['library_search'], false)).toEqual({ iterations: 6, calls: 12 });
  });

  it('gives a coding chat enough rounds for a full write, test and fix loop', () => {
    const local = toolBudgetFor(['coding_task', 'run_code', 'library_search'], false);
    const remote = toolBudgetFor(['coding_task', 'run_code'], true);
    // One pass is: plan, write, test, fix, test again, and the final answer, at least six rounds.
    expect(local.iterations).toBeGreaterThanOrEqual(8);
    expect(remote.iterations).toBeGreaterThan(local.iterations);
    expect(remote.calls).toBeGreaterThan(local.calls);
  });
});
