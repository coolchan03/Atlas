/**
 * Agent mode keeps a plan the person can see and steer: every step listed with a switch (run it or skip it), editable wording, an order they
 * can change, and a status as it runs (waiting, running, done, skipped, failed). The plan is plain data so a stopped or failed run can be
 * saved and resumed from the next step that is not done. All of the bookkeeping here is code; the model only writes the steps and does them.
 */
export type StepStatus = 'waiting' | 'running' | 'done' | 'skipped' | 'failed';
export interface AgentStep { id: number; text: string; include: boolean; status: StepStatus; result?: string; error?: string; /** Tools the step called, as one line each. */ used?: string[] }
export interface AgentPlan { goal: string; steps: AgentStep[]; state: 'draft' | 'running' | 'stopped' | 'done'; createdAt: number }

const MAX_STEPS = 10;

export const newPlan = (goal: string, steps: string[], now = Date.now()): AgentPlan => ({
  goal: goal.trim().slice(0, 400), state: 'draft', createdAt: now,
  steps: steps.slice(0, MAX_STEPS).map((text, i) => ({ id: i + 1, text, include: true, status: 'waiting' })),
});

/** Steps from the model's numbered list ("1. Do this", "2) Do that", or bullets). Lines that are too short to mean anything are dropped. */
export function parsePlanSteps(raw: string): string[] {
  return raw.split('\n').map((l) => l.replace(/\*\*/g, '').replace(/^\s*(?:\d+[.):]|[-*•])\s*/, '').trim()).filter((l) => l.length >= 6 && l.length <= 220 && !/^(steps?|plan)\s*:?$/i.test(l)).slice(0, MAX_STEPS);
}

const change = (plan: AgentPlan, id: number, fn: (s: AgentStep) => AgentStep): AgentPlan => ({ ...plan, steps: plan.steps.map((s) => (s.id === id ? fn(s) : s)) });

/** Only a step that has not started can be switched, reworded or moved: a finished step is a record of what happened. */
const editable = (s: AgentStep): boolean => s.status === 'waiting' || s.status === 'failed' || s.status === 'skipped';

export const setInclude = (plan: AgentPlan, id: number, include: boolean): AgentPlan => change(plan, id, (s) => (editable(s) ? { ...s, include, status: include ? 'waiting' : 'skipped' } : s));
export const reword = (plan: AgentPlan, id: number, text: string): AgentPlan => change(plan, id, (s) => (editable(s) && text.trim() ? { ...s, text: text.trim().slice(0, 220) } : s));

export function move(plan: AgentPlan, id: number, direction: -1 | 1): AgentPlan {
  const i = plan.steps.findIndex((s) => s.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= plan.steps.length || !editable(plan.steps[i]) || !editable(plan.steps[j])) return plan;
  const steps = plan.steps.slice();
  [steps[i], steps[j]] = [steps[j], steps[i]];
  return { ...plan, steps };
}

export function addStep(plan: AgentPlan, text: string): AgentPlan {
  const clean = text.trim().slice(0, 220);
  if (!clean || plan.steps.length >= MAX_STEPS) return plan;
  return { ...plan, steps: [...plan.steps, { id: Math.max(0, ...plan.steps.map((s) => s.id)) + 1, text: clean, include: true, status: 'waiting' }] };
}

/** The step to do next: the first one switched on that is not done (a failed step is tried again). */
export const nextStep = (plan: AgentPlan): AgentStep | undefined => plan.steps.find((s) => s.include && (s.status === 'waiting' || s.status === 'failed'));

export function counts(plan: AgentPlan): { total: number; done: number; skipped: number; failed: number } {
  const on = plan.steps.filter((s) => s.include);
  return { total: on.length, done: on.filter((s) => s.status === 'done').length, skipped: plan.steps.length - on.length, failed: on.filter((s) => s.status === 'failed').length };
}

/** What the person is asked to approve, as text. */
export const planSummary = (plan: AgentPlan): string => plan.steps.map((s, i) => `${i + 1}. ${s.include ? '' : '(skipped) '}${s.text}`).join('\n');
