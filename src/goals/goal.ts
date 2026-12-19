/**
 * Goal mode: a goal the assistant must work at until it is reached, or until a real blocker stops it. The goal lives beside
 * the chat. While it is active the tool loop does not let a plain text answer end the turn: it sends another round. The model
 * marks the goal complete with proof, or blocked with a short reason (a missing password or payment, or something impossible).
 * Pure state changes are separate from the store, so tests run without a device.
 */
import type { ToolDefinition } from '../services/tools/types';

export type GoalStatus = 'active' | 'done' | 'blocked';
export interface ChatGoal { text: string; status: GoalStatus; note: string; createdAt: number; updatedAt: number; rounds: number }
export interface GoalActionResult { goal: ChatGoal | null; text: string }

const MAX_GOAL_CHARS = 1000;

function existingGoal(goal: ChatGoal | null): ChatGoal {
  if (!goal) throw new Error('There is no goal in this chat.');
  return goal;
}

/** The note for a complete or blocked action: text or reason must be given, so the goal never closes without a record. */
function noteFrom(text: string, reason: string, missing: string): string {
  const note = text || reason;
  if (!note) throw new Error(missing);
  return note;
}

/** Applies one goal action to the chat's goal. Throws a plain sentence on a bad call. */
export function applyGoalAction(goal: ChatGoal | null, args: Record<string, unknown>, now = Date.now()): GoalActionResult {
  const action = String(args.action ?? 'status').trim().toLowerCase();
  const text = typeof args.text === 'string' ? args.text.trim().slice(0, MAX_GOAL_CHARS) : '';
  const reason = typeof args.reason === 'string' ? args.reason.trim().slice(0, 400) : '';
  switch (action) {
    case 'set': {
      if (!text) throw new Error('Say what the goal is. A goal must be one clear result you can check.');
      const next: ChatGoal = { text, status: 'active', note: '', createdAt: now, updatedAt: now, rounds: 0 };
      return { goal: next, text: `Goal set: ${text}\nThe app will keep the work going until you mark it complete, or blocked with a real reason.` };
    }
    case 'complete': {
      const current = existingGoal(goal);
      const note = noteFrom(text, reason, 'Say what proves the goal is reached (what you built or checked).');
      const next: ChatGoal = { ...current, status: 'done', note, updatedAt: now };
      return { goal: next, text: `Goal reached: ${current.text}\nProof: ${next.note}` };
    }
    case 'blocked': {
      const current = existingGoal(goal);
      const note = noteFrom(text, reason, 'Say what blocks the goal. A blocker must be something that cannot be fixed here, such as a missing password or payment.');
      const next: ChatGoal = { ...current, status: 'blocked', note, updatedAt: now };
      return { goal: next, text: `Goal blocked: ${current.text}\nReason: ${next.note}` };
    }
    case 'clear':
      return { goal: null, text: goal ? `Goal cleared: ${goal.text}` : 'There is no goal in this chat.' };
    case 'status':
      if (!goal) return { goal: null, text: 'No goal is set in this chat.' };
      return {
        goal,
        text: `Goal (${goal.status}): ${goal.text}${goal.note ? `\nNote: ${goal.note}` : ''}\nRounds continued automatically: ${goal.rounds}`,
      };
    default:
      throw new Error(`Unknown action "${action}". Use set, complete, blocked, status or clear.`);
  }
}

/** The message injected when the model tries to finish while the goal is still active. */
export function goalContinueMessage(goal: ChatGoal): string {
  return [
    `GOAL MODE: the goal is not done yet: "${goal.text}".`,
    'Do not stop with a text answer. Continue working on it now.',
    'Call the goal tool with action "complete" only when the goal is reached and checked, with proof in text.',
    'Call the goal tool with action "blocked" only when something cannot be fixed here, such as a missing password or payment, access you do not have, or a request that is impossible. Give the reason in reason.',
  ].join(' ');
}

export const GOAL_TOOL_SPECS: ToolDefinition[] = [{
  id: 'goal',
  name: 'goal',
  displayName: 'Goal mode',
  icon: 'target',
  description: 'Set and track a goal for this chat. While a goal is active the app keeps the turn going: if you try to stop, you get another round. Actions: set (text: the goal, when the user asks for a goal, or says keep going until it is done), complete (text: proof the goal is reached and checked), blocked (reason: a real blocker such as a missing password, payment, access, or an impossible request), status, clear. Never mark complete without checking, and never stop for a small difficulty: fix errors, retry and use other tools first.',
  parameters: {
    action: { type: 'string', description: 'set, complete, blocked, status or clear', enum: ['set', 'complete', 'blocked', 'status', 'clear'], required: true },
    text: { type: 'string', description: 'For set: the goal. For complete: what proves it is reached' },
    reason: { type: 'string', description: 'For blocked: what cannot be fixed here and why' },
  },
}];

/** A safety cap: the most automatic rounds one active goal may add to a turn. */
export const MAX_GOAL_ROUNDS = 12;
