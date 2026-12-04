/**
 * A scheduled overnight plan is a task like any other: it runs when due, is refused when there is nothing to do, and a failed step
 * is reported on the task. The steps' work is faked (it is the model and the Long run engine); the plan, the task and its record are real.
 */
import { installNativeBoundary } from '../harness/nativeBoundary';

// The boundary resets the module registry, so the stores are required after it is installed.
function load() {
  installNativeBoundary({ fs: true });
  return {
    useSchedule: require('../../src/schedule/store').useSchedule,
    runTask: require('../../src/schedule/runner').runTask,
    overnight: require('../../src/overnight/overnight'),
    scheduled: require('../../src/overnight/scheduled'),
  };
}

test('a scheduled plan that is due runs its steps and records that it ran', async () => {
  const { useSchedule, runTask, overnight, scheduled } = load();
  await overnight.useOvernight.persist.rehydrate();
  const briefing = jest.fn(async () => undefined);
  const plan = { briefing: true, courseIds: [], longRunIds: [], projectIds: [] };
  expect(scheduled.scheduleOvernightPlan({ time: '07:30', repeat: 'daily', plan })).toBeNull();
  const [task] = useSchedule.getState().tasks;
  // The runner hands the saved plan to the scheduled runner, which uses the real steps; here we run the same function with fake steps.
  const result = await scheduled.runOvernightPlan(plan, { briefing, course: jest.fn(async () => 0), longRun: jest.fn(async () => 'done' as const), summaries: jest.fn(async () => 'done' as const), stopStep: jest.fn() });

  expect(result).toEqual({});
  expect(briefing).toHaveBeenCalledTimes(1);
  expect(overnight.useOvernight.getState().steps.map((s: { state: string }) => s.state)).toEqual(['done']);
  expect(task.plan).toEqual(plan);
});

test('a failed step does not fail the scheduled run; it is reported on the task as a warning', async () => {
  const { scheduled, overnight } = load();
  await overnight.useOvernight.persist.rehydrate();
  const result = await scheduled.runOvernightPlan(
    { briefing: true, courseIds: [], longRunIds: [], projectIds: [] },
    { briefing: jest.fn(async () => { throw new Error('No network for the news.'); }), course: jest.fn(async () => 0), longRun: jest.fn(async () => 'done' as const), summaries: jest.fn(async () => 'done' as const), stopStep: jest.fn() },
  );
  expect(result).toEqual({ warning: '1 step of the overnight plan failed. See Overnight plan.' });
});

test('a scheduled plan with nothing left to do is recorded as an error, not run', async () => {
  const { useSchedule, runTask, overnight } = load();
  await overnight.useOvernight.persist.rehydrate();
  await useSchedule.persist.rehydrate();
  const id = useSchedule.getState().add({ name: 'Overnight plan', kind: 'overnight', prompt: '', repeat: 'daily', hour: 7, minute: 30, plan: { briefing: false, courseIds: ['gone'], longRunIds: [], projectIds: [] } });

  const error = await runTask(id);

  expect(error).toMatch(/Nothing is left to do/);
  expect(useSchedule.getState().tasks[0].lastError).toMatch(/Nothing is left to do/);
});
