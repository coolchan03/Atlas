import {
  applyGoalAction, goalBackoffMs, goalBackoffRemaining, goalBudgetReason, goalElapsedMs, goalProgressNote, parseGoalBudget, verifyGoalOutcome,
} from '../../../src/goals/goal';
import { getActiveGoal, getGoal, stopGoalAtLimit, useGoalStore } from '../../../src/goals/goalStore';

describe('goal mode budgets, pause and verification (A02)', () => {
  it('parses user budgets and clamps them to safe limits', () => {
    expect(parseGoalBudget({ maxRounds: 40, maxDurationMinutes: 90, maxToolCalls: 25 })).toEqual({ maxRounds: 40, maxDurationMs: 90 * 60000, maxToolCalls: 25 });
    const clamped = parseGoalBudget({ maxRounds: 9999, maxDurationMinutes: -5 });
    expect(clamped.maxRounds).toBe(200);
    expect(clamped.maxDurationMs).toBeGreaterThan(0);
    expect(parseGoalBudget({}).maxRounds).toBe(12);
  });

  it('stops at the round, time and tool-call budgets with a plain reason', () => {
    const set = applyGoalAction(null, { action: 'set', text: 'Close the books', maxRounds: 3, maxDurationMinutes: 10, maxToolCalls: 5 }, 1000);
    const goal = set.goal!;
    expect(goal.budget).toEqual({ maxRounds: 3, maxDurationMs: 600000, maxToolCalls: 5 });
    expect(goalBudgetReason(goal, 2000)).toBe('');
    expect(goalBudgetReason({ ...goal, rounds: 3 }, 2000)).toContain('round budget (3)');
    expect(goalBudgetReason({ ...goal, toolCalls: 5 }, 2000)).toContain('tool call budget (5)');
    expect(goalBudgetReason(goal, 1000 + 600001)).toContain('time budget (10 minutes)');
  });

  it('counts only active time when a goal is paused and resumed', () => {
    const { goal } = applyGoalAction(null, { action: 'set', text: 'Reconcile ledger' }, 0);
    const paused = applyGoalAction(goal, { action: 'pause' }, 1000).goal!;
    expect(paused.status).toBe('paused');
    const resumed = applyGoalAction(paused, { action: 'resume' }, 5000).goal!;
    expect(resumed.status).toBe('active');
    expect(resumed.pausedTotalMs).toBe(4000);
    expect(goalElapsedMs(resumed, 6000)).toBe(2000);
    expect(goalElapsedMs(paused, 3000)).toBe(1000);
    expect(applyGoalAction(resumed, { action: 'budget', maxRounds: 30 }, 6000).goal?.budget?.maxRounds).toBe(30);
  });

  it('reports truthful progress with real round, time and verification numbers', () => {
    const { goal } = applyGoalAction(null, { action: 'set', text: 'File VAT return', maxRounds: 4 }, 0);
    const note = goalProgressNote({ ...goal!, rounds: 2, toolCalls: 7, verification: { verifiedBy: 'proof check', ok: true, note: 'ok', checkedAt: 1 } }, 120000);
    expect(note).toContain('Round 2 of 4, 7 tool calls');
    expect(note).toContain('2 of 240 minutes');
    expect(note).toContain('Verification: passed');
  });

  it('turns a done goal into blocked when its independent proof check fails', () => {
    const done = applyGoalAction(null, { action: 'set', text: 'Ship report' }, 1).goal!;
    const closed = applyGoalAction(done, { action: 'complete', text: 'Tests pass and report saved', evidence: ['test log', 'report path'] }, 2).goal!;
    expect(closed.evidence).toEqual(['test log', 'report path']);
    expect(verifyGoalOutcome(closed, { verifiedBy: 'checker', ok: true, note: 'evidence found' }, 3)?.status).toBe('done');
    const failed = verifyGoalOutcome(closed, { verifiedBy: 'checker', ok: false, note: 'no artifact found' }, 3);
    expect(failed?.status).toBe('blocked');
    expect(failed?.note).toContain('Proof check failed: no artifact found');
  });

  it('computes capped exponential backoff and remaining wait', () => {
    expect(goalBackoffMs(1)).toBe(2000);
    expect(goalBackoffMs(3)).toBe(8000);
    expect(goalBackoffMs(50)).toBe(60000);
    const { goal } = applyGoalAction(null, { action: 'set', text: 'Wait' }, 0);
    expect(goalBackoffRemaining({ ...goal!, nextRoundAt: 1500 }, 1000)).toBe(500);
    expect(goalBackoffRemaining(goal!, 1000)).toBe(0);
  });

  it('keeps budgets, rounds, tool calls and verification in the goal store', () => {
    const chatId = 'goal-store-chat';
    useGoalStore.getState().clear(chatId);
    const set = useGoalStore.getState().run(chatId, { action: 'set', text: 'Monthly close', maxRounds: 5 });
    expect(set.goal?.budget?.maxRounds).toBe(5);
    useGoalStore.getState().countRound(chatId);
    useGoalStore.getState().countRound(chatId);
    useGoalStore.getState().countToolCall(chatId);
    useGoalStore.getState().countToolCall(chatId);
    useGoalStore.getState().countToolCall(chatId);
    expect(getActiveGoal(chatId)).toMatchObject({ rounds: 2, toolCalls: 3 });
    expect(getActiveGoal(chatId)?.lastRoundAt).toBeGreaterThan(0);

    useGoalStore.getState().run(chatId, { action: 'complete', text: 'Ledger reconciled and checked' });
    const verified = useGoalStore.getState().verify(chatId, { verifiedBy: 'checker', ok: true, note: 'evidence present' });
    expect(verified?.status).toBe('done');
    expect(getGoal(chatId)?.verification?.ok).toBe(true);

    useGoalStore.getState().run(chatId, { action: 'set', text: 'Another goal' });
    stopGoalAtLimit(chatId, 'Stopped at the tool call budget (20).');
    expect(getGoal(chatId)).toMatchObject({ status: 'blocked', note: 'Stopped at the tool call budget (20).' });
    expect(getActiveGoal(chatId)).toBeNull();
    useGoalStore.getState().clear(chatId);
  });
});
