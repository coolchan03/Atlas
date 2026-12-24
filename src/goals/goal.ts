/**
 * Goal mode: a goal the assistant must work at until it is reached, or until a real blocker stops it. The goal lives beside
 * the chat. While it is active the tool loop does not let a plain text answer end the turn: it sends another round. The model
 * marks the goal complete with proof, or blocked with a short reason (a missing password or payment, or something impossible).
 * Budgets (rounds, time, tool calls) are user-controlled and checked before every automatic round. Pure state changes are
 * separate from the store, so tests run without a device.
 */
import type { ToolDefinition } from '../services/tools/types';

export type GoalStatus = 'active' | 'paused' | 'done' | 'blocked';
export interface GoalBudget { maxRounds: number; maxDurationMs: number; maxToolCalls?: number }
export interface GoalVerification { verifiedBy: string; checkedAt: number; ok: boolean; note: string }
export interface ChatGoal {
  text: string;
  status: GoalStatus;
  note: string;
  createdAt: number;
  updatedAt: number;
  rounds: number;
  budget?: GoalBudget;
  toolCalls?: number;
  pausedAt?: number;
  pausedTotalMs?: number;
  lastRoundAt?: number;
  nextRoundAt?: number;
  evidence?: string[];
  verification?: GoalVerification;
  /** True when the deterministic Agent Mode preflight prepared this goal, not the person or the model. */
  managed?: boolean;
  /** Reviewable steps prepared for a managed run. */
  plan?: string[];
}
export interface GoalActionResult { goal: ChatGoal | null; text: string }

const MAX_GOAL_CHARS = 1000;
const MAX_DURATION_HOURS = 72;
const MAX_TOOL_CALLS_CAP = 2000;

/** A safety cap: the default most automatic rounds one active goal may add to a turn. */
export const MAX_GOAL_ROUNDS = 12;
/** Any single goal may add at most this many rounds, even when the person asks for more. */
export const MAX_GOAL_BUDGET_ROUNDS = 200;
export const DEFAULT_GOAL_BUDGET: GoalBudget = { maxRounds: MAX_GOAL_ROUNDS, maxDurationMs: 4 * 60 * 60 * 1000 };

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

function boundedInt(value: unknown, min: number, max: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

/** Reads an optional budget from tool arguments. Round and duration limits are clamped to safe ranges. Pure. */
export function parseGoalBudget(args: Record<string, unknown>, base: GoalBudget = DEFAULT_GOAL_BUDGET): GoalBudget {
  const rounds = boundedInt(args.maxRounds ?? args.max_rounds, 1, MAX_GOAL_BUDGET_ROUNDS);
  const minutes = boundedInt(args.maxDurationMinutes ?? args.max_duration_minutes, 1, MAX_DURATION_HOURS * 60);
  const calls = boundedInt(args.maxToolCalls ?? args.max_tool_calls, 1, MAX_TOOL_CALLS_CAP);
  return {
    maxRounds: rounds ?? base.maxRounds,
    maxDurationMs: minutes !== undefined ? minutes * 60 * 1000 : base.maxDurationMs,
    ...(calls !== undefined ? { maxToolCalls: calls } : (base.maxToolCalls !== undefined ? { maxToolCalls: base.maxToolCalls } : {})),
  };
}

/** Time spent actively working on the goal, not counting paused time. Pure. */
export function goalElapsedMs(goal: ChatGoal, now = Date.now()): number {
  const pausedNow = goal.status === 'paused' && goal.pausedAt ? now - goal.pausedAt : 0;
  return Math.max(0, now - goal.createdAt - (goal.pausedTotalMs ?? 0) - pausedNow);
}

/** The limit that stops this goal now, or '' when it may go on. Pure. */
export function goalBudgetReason(goal: ChatGoal, now = Date.now()): string {
  if (goal.status !== 'active') return '';
  const budget = goal.budget ?? DEFAULT_GOAL_BUDGET;
  if (goal.rounds >= budget.maxRounds) return `Stopped at the round budget (${budget.maxRounds}). Set a larger budget if you want it to keep going.`;
  if (goalElapsedMs(goal, now) >= budget.maxDurationMs) return `Stopped at the time budget (${Math.round(budget.maxDurationMs / 60000)} minutes). Set a larger budget to keep going.`;
  if (budget.maxToolCalls !== undefined && (goal.toolCalls ?? 0) >= budget.maxToolCalls) return `Stopped at the tool call budget (${budget.maxToolCalls}). Set a larger budget to keep going.`;
  return '';
}

/** Milliseconds left before the next automatic round is allowed (backoff), or 0. Pure. */
export function goalBackoffRemaining(goal: ChatGoal, now = Date.now()): number {
  return Math.max(0, (goal.nextRoundAt ?? 0) - now);
}

/** One plain progress line with real numbers, never a guess. Pure. */
export function goalProgressNote(goal: ChatGoal, now = Date.now()): string {
  const budget = goal.budget ?? DEFAULT_GOAL_BUDGET;
  const usedMin = Math.round(goalElapsedMs(goal, now) / 60000);
  const limitMin = Math.round(budget.maxDurationMs / 60000);
  const calls = goal.toolCalls ? `, ${goal.toolCalls} tool calls` : '';
  const verified = goal.verification ? ` Verification: ${goal.verification.ok ? 'passed' : 'failed'} (${goal.verification.verifiedBy}).` : '';
  return `Goal (${goal.status}): ${goal.text}. Round ${goal.rounds} of ${budget.maxRounds}${calls}, ${usedMin} of ${limitMin} minutes used.${goal.note ? ` Note: ${goal.note}` : ''}${verified}`;
}

/** Exponential wait before a retry, capped. Pure. */
export function goalBackoffMs(round: number, baseMs = 2000, capMs = 60000): number {
  if (!Number.isFinite(round) || round <= 0) return baseMs;
  return Math.min(capMs, baseMs * 2 ** Math.min(round - 1, 10));
}

/** Applies an independent check to a completed goal. A failed check keeps the goal out of "done". Pure. */
export function verifyGoalOutcome(goal: ChatGoal | null, check: { verifiedBy: string; ok: boolean; note: string }, now = Date.now()): ChatGoal | null {
  if (!goal) return null;
  const verification: GoalVerification = { verifiedBy: check.verifiedBy, ok: check.ok, note: check.note, checkedAt: now };
  if (goal.status === 'done' && !check.ok) {
    return { ...goal, status: 'blocked', verification, note: `Proof check failed: ${check.note}`, updatedAt: now };
  }
  return { ...goal, verification, updatedAt: now };
}

function budgetAction(current: ChatGoal, args: Record<string, unknown>, now: number): GoalActionResult {
  const budget = parseGoalBudget(args, current.budget ?? DEFAULT_GOAL_BUDGET);
  return { goal: { ...current, budget, updatedAt: now }, text: `Goal budget set: up to ${budget.maxRounds} rounds, ${Math.round(budget.maxDurationMs / 60000)} minutes${budget.maxToolCalls !== undefined ? `, ${budget.maxToolCalls} tool calls` : ''}.` };
}

function pauseAction(current: ChatGoal, now: number): GoalActionResult {
  if (current.status === 'paused') return { goal: current, text: `Goal is already paused: ${current.text}` };
  if (current.status !== 'active') throw new Error('Only an active goal can be paused.');
  return { goal: { ...current, status: 'paused', pausedAt: now, updatedAt: now }, text: `Goal paused: ${current.text}\nUse action "resume" to carry on.` };
}

function resumeAction(current: ChatGoal, now: number): GoalActionResult {
  if (current.status !== 'paused') throw new Error('Only a paused goal can be resumed.');
  const pausedTotalMs = (current.pausedTotalMs ?? 0) + (current.pausedAt ? Math.max(0, now - current.pausedAt) : 0);
  return { goal: { ...current, status: 'active', pausedAt: undefined, pausedTotalMs, updatedAt: now }, text: `Goal resumed: ${current.text}` };
}

function applyAction(input: { current: ChatGoal | null; action: string; args: Record<string, unknown>; text: string; now: number }): GoalActionResult {
  const { current, action, args, text, now } = input;
  if (action === 'set') {
    if (!text) throw new Error('Say what the goal is. A goal must be one clear result you can check.');
    const budget = parseGoalBudget(args);
    const plan = Array.isArray(args.plan)
      ? args.plan.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim().slice(0, 140)).slice(0, 10)
      : [];
    const managed = args.managed === true;
    const next: ChatGoal = {
      text, status: 'active', note: '', createdAt: now, updatedAt: now, rounds: 0, budget,
      ...(managed ? { managed: true } : {}), ...(plan.length ? { plan } : {}),
    };
    const planText = plan.length ? `\nPlan:\n${plan.map((step, index) => `${index + 1}. ${step}`).join('\n')}` : '';
    return { goal: next, text: `Goal set: ${text}\nBudget: up to ${budget.maxRounds} automatic rounds and ${Math.round(budget.maxDurationMs / 60000)} minutes. The app keeps the work going until you mark it complete, or blocked with a real reason.${planText}` };
  }
  if (action === 'clear') return { goal: null, text: current ? `Goal cleared: ${current.text}` : 'There is no goal in this chat.' };
  if (action === 'status') {
    if (!current) return { goal: null, text: 'No goal is set in this chat.' };
    return { goal: current, text: goalProgressNote(current, now) };
  }
  const goal = existingGoal(current);
  if (action === 'pause') return pauseAction(goal, now);
  if (action === 'resume') return resumeAction(goal, now);
  if (action === 'budget') return budgetAction(goal, args, now);
  if (action === 'complete') {
    const reason = typeof args.reason === 'string' ? args.reason.trim().slice(0, 400) : '';
    const note = noteFrom(text, reason, 'Say what proves the goal is reached (what you built or checked).');
    const evidence = Array.isArray(args.evidence) ? args.evidence.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 300)).slice(0, 8) : [];
    const next: ChatGoal = { ...goal, status: 'done', note, updatedAt: now, ...(evidence.length ? { evidence } : {}) };
    return { goal: next, text: `Goal reached: ${goal.text}\nProof: ${note}` };
  }
  if (action === 'blocked') {
    const reason = typeof args.reason === 'string' ? args.reason.trim().slice(0, 400) : '';
    const note = noteFrom(text, reason, 'Say what blocks the goal. A blocker must be something that cannot be fixed here, such as a missing password or payment.');
    return { goal: { ...goal, status: 'blocked', note, updatedAt: now }, text: `Goal blocked: ${goal.text}\nReason: ${note}` };
  }
  throw new Error(`Unknown action "${action}". Use set, complete, blocked, status, pause, resume, budget or clear.`);
}

/** Applies one goal action to the chat's goal. Throws a plain sentence on a bad call. */
export function applyGoalAction(goal: ChatGoal | null, args: Record<string, unknown>, now = Date.now()): GoalActionResult {
  const action = String(args.action ?? 'status').trim().toLowerCase();
  const text = typeof args.text === 'string' ? args.text.trim().slice(0, MAX_GOAL_CHARS) : '';
  return applyAction({ current: goal, action, args, text, now });
}

/** The message injected when the model tries to finish while the goal is still active. */
export function goalContinueMessage(goal: ChatGoal): string {
  const budget = goal.budget ?? DEFAULT_GOAL_BUDGET;
  const left = Math.max(0, budget.maxRounds - goal.rounds);
  const plan = goal.plan?.length ? ` Planned steps: ${goal.plan.map((step, index) => `${index + 1}. ${step}`).join(' ')}` : '';
  return [
    `GOAL MODE: the goal is not done yet: "${goal.text}".`,
    `Progress: round ${goal.rounds} of ${budget.maxRounds} (${left} automatic rounds left).${plan}`,
    'Do not stop with a text answer. Continue working on it now.',
    'Call the goal tool with action "complete" only when the goal is reached and checked, with proof in text and evidence.',
    'Call the goal tool with action "blocked" only when something cannot be fixed here, such as a missing password or payment, access you do not have, or a request that is impossible. Give the reason in reason.',
  ].join(' ');
}

export const GOAL_TOOL_SPECS: ToolDefinition[] = [{
  id: 'goal',
  name: 'goal',
  displayName: 'Goal mode',
  icon: 'target',
  description: 'Set and track a goal for this chat. While a goal is active the app keeps the turn going: if you try to stop, you get another round, within the round, time and tool-call budget the user sets. Actions: set (text: the goal; optional maxRounds, maxDurationMinutes, maxToolCalls budgets), complete (text: proof the goal is reached and checked; optional evidence list), blocked (reason: a real blocker such as a missing password, payment, access, or an impossible request), status, pause, resume, budget (change limits), clear. Never mark complete without checking, and never stop for a small difficulty: fix errors, retry and use other tools first.',
  parameters: {
    action: { type: 'string', description: 'set, complete, blocked, status, pause, resume, budget or clear', enum: ['set', 'complete', 'blocked', 'status', 'pause', 'resume', 'budget', 'clear'], required: true },
    text: { type: 'string', description: 'For set: the goal. For complete: what proves it is reached' },
    reason: { type: 'string', description: 'For blocked: what cannot be fixed here and why' },
    maxRounds: { type: 'number', description: 'For set or budget: most automatic rounds (1 to 200)' },
    maxDurationMinutes: { type: 'number', description: 'For set or budget: time limit in minutes (1 to 4320)' },
    maxToolCalls: { type: 'number', description: 'For set or budget: most tool calls for this goal' },
    evidence: { type: 'array', description: 'For complete: short proof items such as the checked file, test log or source', items: { type: 'string', description: 'One proof item' } },
  },
}];
