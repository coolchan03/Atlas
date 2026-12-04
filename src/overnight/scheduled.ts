import { overnightActions, planSteps } from './actions';
import { runOvernight, useOvernight, type OvernightActions } from './overnight';
import type { OvernightPlanChoice } from '../schedule/store';

/**
 * Runs an overnight plan that was scheduled for a time. It uses the same engine and steps as the overnight card, so a scheduled run
 * can be stopped, resumed and reported the same way. Resolves when the plan has finished or stopped; a failed step is reported
 * as a warning on the task instead of failing the whole run.
 */
export async function runOvernightPlan(choice: OvernightPlanChoice | undefined, actions: OvernightActions = overnightActions): Promise<{ warning?: string }> {
  const status = useOvernight.getState().status;
  if (status === 'running' || status === 'stopping') throw new Error('An overnight plan is already running.');
  const steps = planSteps(choice ?? { briefing: false, courseIds: [], longRunIds: [] });
  if (!steps.length) throw new Error('Nothing is left to do in this plan: its courses are written or its Long runs are gone.');
  await runOvernight(steps, actions);
  const failed = useOvernight.getState().steps.filter((s) => s.state === 'failed').length;
  return failed ? { warning: `${failed} step${failed === 1 ? '' : 's'} of the overnight plan failed. See Overnight plan.` } : {};
}

export type OvernightRepeat = 'once' | 'daily' | 'weekdays';

/**
 * Saves the plan as a scheduled task at the given time. Returns the reason it was not saved, or null when it was.
 * The task runs while Atlas is open (in front or in the background) and a notification asks the person to open Atlas if it is closed.
 */
export function scheduleOvernightPlan(input: { time: string; repeat: OvernightRepeat; plan: OvernightPlanChoice; now?: number }): string | null {
  const { parseClock } = require('../schedule/createFromTool') as typeof import('../schedule/createFromTool');
  const { nextTimeOfDay } = require('../schedule/due') as typeof import('../schedule/due');
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  const clock = parseClock(input.time);
  if (!clock) return 'Type a time like 07:30.';
  if (!planSteps(input.plan).length) return 'Pick at least one step first.';
  const now = input.now ?? Date.now();
  useSchedule.getState().add({
    name: 'Overnight plan', kind: 'overnight', prompt: '', plan: input.plan,
    repeat: input.repeat, hour: clock.hour, minute: clock.minute,
    ...(input.repeat === 'once' ? { onceAt: nextTimeOfDay(clock.hour, clock.minute, now) } : {}),
  });
  return null;
}
