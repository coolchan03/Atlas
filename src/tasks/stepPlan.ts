/**
 * A step-by-step plan with progress: an ordered list of steps, each pending, running, done or failed.
 * Pure: no store and no native calls, so the state of a plan is tested on its own. Progress is the share of steps done,
 * reusing `progressPercent` from the task registry so the same rounding shows everywhere.
 *
 * A failed step is not done, so a plan with a failed step is never complete, even when every other step finished.
 */
import { progressPercent } from './taskRegistry';

export type StepState = 'pending' | 'running' | 'done' | 'failed';

export interface PlanStep { id: string; title: string; state: StepState }

export interface StepPlan { steps: PlanStep[] }

export interface PlanProgress {
  done: number;
  total: number;
  /** 0 to 100, or null when the plan has no steps. */
  percent: number | null;
  complete: boolean;
}

/** A new plan with every step pending. Titles are kept in the order given. */
export function createStepPlan(titles: string[]): StepPlan {
  return { steps: titles.map((title, i) => ({ id: `step-${i + 1}`, title, state: 'pending' as StepState })) };
}

/** Returns a plan with one step's state changed. An unknown id returns the plan unchanged. */
export function setStepState(plan: StepPlan, id: string, state: StepState): StepPlan {
  if (!plan.steps.some((s) => s.id === id)) return plan;
  return { steps: plan.steps.map((s) => (s.id === id ? { ...s, state } : s)) };
}

/** The first step that is neither done nor failed, or null when none is left. A failed step is not skipped over silently. */
export function nextPendingStep(plan: StepPlan): PlanStep | null {
  return plan.steps.find((s) => s.state === 'pending') ?? null;
}

export function planProgress(plan: StepPlan): PlanProgress {
  const total = plan.steps.length;
  const done = plan.steps.filter((s) => s.state === 'done').length;
  return {
    done,
    total,
    percent: progressPercent({ completed: done, total }),
    complete: total > 0 && done === total,
  };
}
