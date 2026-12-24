/** Goal mode rules: set a goal, continue until it is done, or stop only for a real blocker. */
import { applyGoalAction, goalContinueMessage, GOAL_TOOL_SPECS, MAX_GOAL_ROUNDS } from '../../../src/goals/goal';

describe('goal mode rules', () => {
  it('sets an active goal and refuses an empty one', () => {
    expect(() => applyGoalAction(null, { action: 'set', text: '  ' })).toThrow('Say what the goal is');
    const set = applyGoalAction(null, { action: 'set', text: 'Build a working todo site' }, 100);
    expect(set.goal).toMatchObject({ text: 'Build a working todo site', status: 'active', rounds: 0 });
    expect(set.text).toContain('Goal set: Build a working todo site');
  });

  it('marks the goal complete only with proof, and blocked only with a reason', () => {
    const { goal } = applyGoalAction(null, { action: 'set', text: 'Ship the game' });
    expect(() => applyGoalAction(goal, { action: 'complete' })).toThrow('proves the goal is reached');
    expect(() => applyGoalAction(goal, { action: 'blocked' })).toThrow('what blocks the goal');
    expect(applyGoalAction(goal, { action: 'complete', text: 'Tests pass and the page opens' }).goal).toMatchObject({ status: 'done' });
    expect(applyGoalAction(goal, { action: 'blocked', reason: 'Needs a paid API key' }).goal).toMatchObject({ status: 'blocked', note: 'Needs a paid API key' });
  });

  it('reports status and clears the goal', () => {
    const { goal } = applyGoalAction(null, { action: 'set', text: 'Learn Rust' });
    expect(applyGoalAction(goal, { action: 'status' }).text).toContain('Goal (active): Learn Rust');
    expect(applyGoalAction(goal, { action: 'clear' }).goal).toBeNull();
    expect(applyGoalAction(null, { action: 'status' }).text).toBe('No goal is set in this chat.');
    expect(() => applyGoalAction(goal, { action: 'jump' })).toThrow('Unknown action');
  });

  it('tells the model to continue and exposes the goal tool', () => {
    const { goal } = applyGoalAction(null, { action: 'set', text: 'Finish the app' });
    const nudge = goalContinueMessage(goal!);
    expect(nudge).toContain('GOAL MODE');
    expect(nudge).toContain('Finish the app');
    expect(nudge).toContain('blocked');
    expect(GOAL_TOOL_SPECS[0].id).toBe('goal');
    expect(MAX_GOAL_ROUNDS).toBeGreaterThan(0);
  });

  it('keeps a managed preflight plan on the goal and in the continue nudge', () => {
    const { goal, text } = applyGoalAction(null, {
      action: 'set', text: 'Research, compare and save a report', managed: true,
      plan: ['Find sources', 'Compare claims', 'Save the report'], maxRounds: 5,
    });
    expect(goal).toMatchObject({ managed: true, plan: ['Find sources', 'Compare claims', 'Save the report'] });
    expect(text).toContain('Plan:');
    expect(text).toContain('Save the report');
    expect(goalContinueMessage({ ...goal!, rounds: 1 })).toContain('Planned steps: 1. Find sources');
  });
});
