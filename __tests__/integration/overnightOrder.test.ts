/**
 * The plan runs in the order it was written, each step stops at its own limit, and a step with a start time waits for it.
 * Time is faked; the steps' work is faked (it is the model and the Long run engine). The engine and its state are real.
 */
import { useOvernight, runOvernight, type OvernightActions, type OvernightStep } from '../../src/overnight/overnight';

const briefingStep = (notBefore?: { hour: number; minute: number }): OvernightStep =>
  ({ id: 'briefing', kind: 'briefing', label: "Today's briefing", notBefore });

function fakes(overrides: Partial<OvernightActions> = {}): OvernightActions {
  return {
    briefing: jest.fn(async () => undefined),
    course: jest.fn(async () => 0),
    longRun: jest.fn(async () => 'done' as const),
    summaries: jest.fn(async () => 'done' as const),
    book: jest.fn(async () => 'done' as const),
    vacation: jest.fn(async () => 0),
    miniapp: jest.fn(async () => 'The page passed the checks.'),
    compact: jest.fn(async () => 0),
    stopStep: jest.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 4, 22, 0, 0) });
  useOvernight.setState({ status: 'idle', plan: [], steps: [] });
});

afterEach(() => {
  jest.useRealTimers();
});

test('a course step writes only the levels its limit allows, and steps run in the order written', async () => {
  const actions = fakes({ course: jest.fn(async (step) => step.keys.length) });
  const course: OvernightStep = { id: 'course-cpa', kind: 'course', label: 'Levels of CPA', courseId: 'cpa', keys: ['a', 'b', 'c', 'd'], limit: { count: 2 } };

  const done = runOvernight([course, briefingStep()], actions);
  await jest.advanceTimersByTimeAsync(0);
  await done;

  expect(actions.course).toHaveBeenCalledWith(expect.objectContaining({ keys: ['a', 'b'] }));
  expect(actions.briefing).toHaveBeenCalledTimes(1);
  expect(useOvernight.getState().steps.map((s) => [s.id, s.state, s.detail])).toEqual([
    ['course-cpa', 'done', '2 levels written.'],
    ['briefing', 'done', 'Briefing ready.'],
  ]);
});

test('a step with a start time waits for it, and the steps after it run once it is done', async () => {
  const actions = fakes();
  const done = runOvernight([briefingStep({ hour: 5, minute: 0 }), { id: 'course-cpa', kind: 'course', label: 'Levels of CPA', courseId: 'cpa', keys: ['a'] }], actions);

  await jest.advanceTimersByTimeAsync(60_000);
  expect(actions.briefing).not.toHaveBeenCalled();
  expect(useOvernight.getState().steps[0]).toMatchObject({ state: 'waiting', detail: 'Waiting until 05:00.' });

  await jest.advanceTimersByTimeAsync(7 * 60 * 60_000);
  await done;

  expect(actions.briefing).toHaveBeenCalledTimes(1);
  expect(actions.course).toHaveBeenCalledTimes(1);
  expect(useOvernight.getState().steps.map((s) => s.state)).toEqual(['done', 'done']);
});

test('a step with a time budget is stopped when it runs out; that is a normal end, and the next step still runs', async () => {
  const actions = fakes({
    longRun: jest.fn(() => new Promise<'paused'>((resolve) => { (actions as { release?: () => void }).release = () => resolve('paused'); })),
    stopStep: jest.fn(() => (actions as { release?: () => void }).release?.()),
  });
  const longRun: OvernightStep = { id: 'longrun-job-1', kind: 'longrun', label: 'Long run (up to 1 min)', jobId: 'job-1', limit: { minutes: 1 } };

  const done = runOvernight([longRun, briefingStep()], actions);
  await jest.advanceTimersByTimeAsync(60_000);
  await done;

  expect(actions.stopStep).toHaveBeenCalledWith(expect.objectContaining({ id: 'longrun-job-1' }));
  expect(useOvernight.getState().steps.map((s) => [s.id, s.state])).toEqual([
    ['longrun-job-1', 'done'],
    ['briefing', 'done'],
  ]);
  expect(useOvernight.getState().steps[0].detail).toMatch(/^Time limit reached \(1 min\)/);
});

test('the live view shows each overnight step and why one failed, and the summary lists what is left', async () => {
  const live = require('../../src/services/progress/liveProgress');
  const { OVERNIGHT_PROGRESS } = require('../../src/overnight/overnight');
  const actions = fakes({ briefing: jest.fn(async () => { throw new Error('The model is not loaded.'); }) });
  const course: OvernightStep = { id: 'course-cpa', kind: 'course', label: 'Levels of CPA', courseId: 'cpa', keys: ['a'] };
  const done = runOvernight([course, briefingStep()], actions);
  await jest.advanceTimersByTimeAsync(0);
  await done;
  const run = live.useLiveProgress.getState().runs[OVERNIGHT_PROGRESS];
  expect(run.steps.map((s: any) => [s.text, s.outcome, s.why])).toEqual([
    ['Levels of CPA', 'ok', '0 levels written.'],
    ["Today's briefing", 'failed', 'The model is not loaded.'],
  ]);
  expect(run.left).toEqual(["Today's briefing"]);
});
