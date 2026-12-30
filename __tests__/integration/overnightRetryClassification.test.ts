/**
 * Overnight retry classification: only temporary model failures on steps that are safe to run again are retried,
 * once, after the model is reloaded. Permanent failures and steps with side effects stay failed and show why.
 */
import {
  isRetryEligible, isTransientModelFailure, resetOvernightForTests, runOvernight, useOvernight,
  type OvernightActions, type OvernightStep,
} from '../../src/overnight/overnight';

const MODEL_DOWN = 'No model loaded. Load a text model first.';

const briefing = (id = 'brief'): OvernightStep => ({ id, kind: 'briefing', label: `Briefing ${id}` });
const course = (id = 'course'): OvernightStep => ({ id, kind: 'course', label: `Course ${id}`, courseId: id, keys: ['a', 'b'] });
const chat = (id = 'chat'): OvernightStep => ({ id, kind: 'chat', label: `Chat ${id}`, conversationId: 'c1', instruction: 'Add a summary' });
const prompt = (id = 'prompt'): OvernightStep => ({ id, kind: 'prompt', label: `Prompt ${id}`, name: 'Draft', instructions: 'Write a note' });

function fakes(overrides: Partial<OvernightActions> = {}): OvernightActions {
  return {
    briefing: jest.fn(async () => undefined),
    course: jest.fn(async () => 1),
    longRun: jest.fn(async () => 'done' as const),
    summaries: jest.fn(async () => 'done' as const),
    book: jest.fn(async () => 'done' as const),
    vacation: jest.fn(async () => 0),
    miniapp: jest.fn(async () => 'ok'),
    compact: jest.fn(async () => 0),
    stopStep: jest.fn(),
    ...overrides,
  };
}

beforeEach(() => resetOvernightForTests());

test('classifies temporary model failures apart from permanent failures', () => {
  expect(isTransientModelFailure(MODEL_DOWN)).toBe(true);
  expect(isTransientModelFailure('The text model is busy.')).toBe(true);
  expect(isTransientModelFailure('This course no longer exists.')).toBe(false);
  expect(isTransientModelFailure('TheLong run was cancelled.')).toBe(false);
  expect(isRetryEligible(briefing(), MODEL_DOWN)).toBe(true);
  expect(isRetryEligible(course(), MODEL_DOWN)).toBe(true);
  expect(isRetryEligible(chat(), MODEL_DOWN)).toBe(false);
  expect(isRetryEligible(prompt(), MODEL_DOWN)).toBe(false);
  expect(isRetryEligible(briefing(), 'This course no longer exists.')).toBe(false);
});

test('mixed failures: only the temporary model failure is retried; permanent and side-effect steps stay failed', async () => {
  let modelReady = false;
  let loads = 0;
  // The preload before the plan "succeeds", but the model is gone during the first pass; the retry reload fixes it.
  const prepare = jest.fn(async () => { loads += 1; modelReady = loads >= 2; });
  const brief = jest.fn(async () => {
    if (!modelReady) throw new Error(MODEL_DOWN);
  });
  const courseAction = jest.fn(async () => { throw new Error('This course no longer exists.'); });
  const chatAction = jest.fn(async () => { throw new Error(MODEL_DOWN); });
  const actions = fakes({ briefing: brief, course: courseAction, chat: chatAction, prepare });

  await runOvernight([briefing('a'), course('b'), chat('c')], actions);

  const steps = useOvernight.getState().steps;
  expect(prepare).toHaveBeenCalledTimes(2); // once before the plan, once to reload for the retry
  expect(brief).toHaveBeenCalledTimes(2); // failed, then retried and succeeded
  expect(courseAction).toHaveBeenCalledTimes(1); // permanent failure: never retried
  expect(chatAction).toHaveBeenCalledTimes(1); // model failure, but a chat follow-up must not run twice
  expect(steps.map((s) => [s.id, s.state, s.retries])).toEqual([
    ['a', 'done', 1],
    ['b', 'failed', 0],
    ['c', 'failed', 0],
  ]);
  expect(steps[0].detail).toMatch(/Succeeded after 1 retry/);
  expect(steps[1].detail).toBe('This course no longer exists.');
  expect(steps[2].detail).toMatch(/Not retried: this step must not run twice/);
});

test('a transient model failure retries once and records the retry count when it succeeds', async () => {
  let ready = 0;
  const brief = jest.fn(async () => {
    if (ready < 2) throw new Error(MODEL_DOWN);
    return undefined;
  });
  const actions = fakes({ briefing: brief, prepare: jest.fn(async () => { ready += 1; }) });

  await runOvernight([briefing()], actions);

  const [step] = useOvernight.getState().steps;
  expect(brief).toHaveBeenCalledTimes(2);
  expect(step).toMatchObject({ state: 'done', retries: 1, detail: 'Briefing ready. (Succeeded after 1 retry.)' });
});

test('a permanent failure is not retried and does not reload the model', async () => {
  const brief = jest.fn(async () => { throw new Error('The course file is missing.'); });
  const prepare = jest.fn(async () => undefined);
  const actions = fakes({ briefing: brief, prepare });

  await runOvernight([briefing()], actions);

  const view = useOvernight.getState();
  expect(brief).toHaveBeenCalledTimes(1);
  expect(prepare).toHaveBeenCalledTimes(1); // only the first load before the plan; no reload
  expect(view.steps[0]).toMatchObject({ state: 'failed', retries: 0, detail: 'The course file is missing.' });
  expect(view.error).toBeUndefined();
});

test('a failed retry is recorded with its retry count and final failure, and is not retried again', async () => {
  const brief = jest.fn(async () => { throw new Error(MODEL_DOWN); });
  const prepare = jest.fn(async () => undefined);
  const actions = fakes({ briefing: brief, prepare });

  await runOvernight([briefing()], actions);

  const [step] = useOvernight.getState().steps;
  expect(brief).toHaveBeenCalledTimes(2);
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(step.state).toBe('failed');
  expect(step.retries).toBe(1);
  expect(step.detail).toContain(MODEL_DOWN);
  expect(step.detail).toMatch(/Failed again after 1 retry\./);
});

test('when the model cannot be reloaded, retryable steps stay failed and say they were not retried', async () => {
  let calls = 0;
  const prepare = jest.fn(async () => {
    calls += 1;
    if (calls >= 2) throw new Error('Out of memory.');
  });
  const brief = jest.fn(async () => { throw new Error(MODEL_DOWN); });
  const actions = fakes({ briefing: brief, prepare });

  await runOvernight([briefing()], actions);

  const view = useOvernight.getState();
  expect(brief).toHaveBeenCalledTimes(1);
  const [step] = view.steps;
  expect(step.state).toBe('failed');
  expect(step.retries).toBe(0);
  expect(step.detail).toContain(MODEL_DOWN);
  expect(step.detail).toMatch(/Not retried: the model could not be reloaded\./);
  expect(view.error).toMatch(/text model could not be loaded/i);
});

test('a side-effect action that reports a model failure is never run twice', async () => {
  const chatAction = jest.fn(async () => { throw new Error(MODEL_DOWN); });
  const promptAction = jest.fn(async () => { throw new Error(MODEL_DOWN); });
  const prepare = jest.fn(async () => undefined);
  const actions = fakes({ chat: chatAction, prompt: promptAction, prepare });

  await runOvernight([chat(), prompt()], actions);

  expect(chatAction).toHaveBeenCalledTimes(1);
  expect(promptAction).toHaveBeenCalledTimes(1);
  expect(prepare).toHaveBeenCalledTimes(1); // no reload: nothing may be retried
  expect(useOvernight.getState().steps.map((s) => [s.state, s.retries])).toEqual([['failed', 0], ['failed', 0]]);
});
