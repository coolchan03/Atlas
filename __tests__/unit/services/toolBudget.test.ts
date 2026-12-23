/** How long one turn may keep calling tools: a coding chat needs room for write, test, read the error, fix and test again. */
import { toolBudgetFor } from '../../../src/services/generationToolLoop';

describe('toolBudgetFor', () => {
  it('keeps an ordinary chat short', () => {
    expect(toolBudgetFor(['web_search', 'calculator'], true)).toEqual({ iterations: 3, calls: 5 });
  });

  it('gives a library research chat more rounds', () => {
    expect(toolBudgetFor(['library_search'], false)).toEqual({ iterations: 6, calls: 12 });
  });

  it('gives an Agent Mode chat more rounds and calls than an ordinary chat, still bounded (audit F10)', () => {
    const plainLocal = toolBudgetFor(['web_search', 'browse_open'], false);
    const agentLocal = toolBudgetFor(['web_search', 'browse_open', 'goal', 'work_plan'], false, true);
    const agentRemote = toolBudgetFor(['web_search', 'browse_open', 'goal'], true, true);
    expect(agentLocal.iterations).toBeGreaterThan(plainLocal.iterations);
    expect(agentLocal.calls).toBeGreaterThan(plainLocal.calls);
    expect(agentRemote.iterations).toBeGreaterThanOrEqual(agentLocal.iterations);
    expect(agentRemote.iterations).toBeLessThanOrEqual(24);
    expect(agentRemote.calls).toBeLessThanOrEqual(40);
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
