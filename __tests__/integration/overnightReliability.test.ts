/**
 * Overnight reliability: load the text model once before the plan, report one clear plan-level
 * error if loading fails, retry every failed model step once, and resume every unfinished item.
 */
import {
  resetOvernightForTests, resumeOvernight, runOvernight, useOvernight,
  type OvernightActions, type OvernightStep,
} from '../../src/overnight/overnight';
import { runOvernightPlan } from '../../src/overnight/scheduled';
import { planSteps } from '../../src/overnight/actions';
import { parsePlanText, planToText } from '../../src/overnight/planText';

const step = (id: string, kind: 'briefing' | 'course' = 'briefing'): OvernightStep =>
  kind === 'briefing'
    ? { id, kind: 'briefing', label: id }
    : { id, kind: 'course', label: id, courseId: id, keys: ['a'] };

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

test('loads the model once before the first step, then runs every step in order', async () => {
  const order: string[] = [];
  const actions = fakes({
    prepare: jest.fn(async () => { order.push('prepare'); }),
    briefing: jest.fn(async () => { order.push('briefing'); }),
    course: jest.fn(async () => { order.push('course'); return 1; }),
  });

  await runOvernight([step('first'), step('second', 'course'), step('third')], actions);

  expect(order).toEqual(['prepare', 'briefing', 'course', 'briefing']);
  expect(actions.prepare).toHaveBeenCalledTimes(1);
  expect(useOvernight.getState().steps.map((s) => s.state)).toEqual(['done', 'done', 'done']);
});

test('a model load failure is one plan-level error, no step runs and no step is marked failed', async () => {
  const actions = fakes({
    prepare: jest.fn(async () => { throw new Error('Out of memory while loading the model.'); }),
  });

  await runOvernight([step('first', 'course'), step('second')], actions);

  const view = useOvernight.getState();
  expect(view.status).toBe('stopped');
  expect(view.error).toMatch(/text model could not be loaded/i);
  expect(view.error).toMatch(/Out of memory/);
  expect(view.steps.map((s) => s.state)).toEqual(['waiting', 'waiting']);
  expect(actionCalls(actions)).toBe(0);
  expect(actions.prepare).toHaveBeenCalledTimes(1);
});

function actionCalls(actions: OvernightActions): number {
  return (actions.briefing as jest.Mock).mock.calls.length + (actions.course as jest.Mock).mock.calls.length;
}

test('the scheduled runner reports the plan-level model error once and leaves all steps waiting', async () => {
  const actions = fakes({
    prepare: jest.fn(async () => { throw new Error('No memory available.'); }),
  });

  await expect(runOvernightPlan([{ kind: 'briefing' }, { kind: 'compact' }], actions)).rejects.toThrow(/text model could not be loaded/i);

  expect(useOvernight.getState().steps.every((s) => s.state === 'waiting')).toBe(true);
  expect(actionCalls(actions)).toBe(0);
});

test('when the model becomes unavailable during the run, every failed step is retried once after reloading it', async () => {
  let loaded = false;
  const brief = jest.fn(async () => {
    if (!loaded) throw new Error('No model loaded. Load a text model first.');
  });
  const course = jest.fn(async () => {
    if (!loaded) throw new Error('No model loaded. Load a text model first.');
    return 1;
  });
  let prepares = 0;
  const prepare = jest.fn(async () => { prepares += 1; loaded = prepares >= 2; });
  const actions = fakes({ briefing: brief, course, prepare });

  await runOvernight([step('first'), step('second', 'course'), step('third')], actions);

  expect(prepare).toHaveBeenCalledTimes(2);
  // Initial pass: all three fail with the missing model. Retry pass: all three are tried again, not only the first.
  expect(brief).toHaveBeenCalledTimes(4);
  expect(course).toHaveBeenCalledTimes(2);
  expect(useOvernight.getState().steps.map((s) => s.state)).toEqual(['done', 'done', 'done']);
});

test('resume runs every unfinished step, including a saved step that has no view yet', async () => {
  const actions = fakes();
  useOvernight.setState({
    status: 'stopped',
    plan: [step('one'), step('two'), step('three')],
    steps: [
      { id: 'one', label: 'one', state: 'failed', detail: 'The model is not loaded.' },
      { id: 'two', label: 'two', state: 'failed', detail: 'The model is not loaded.' },
      { id: 'four', label: 'old', state: 'done', detail: 'Kept.' },
    ],
  });

  await resumeOvernight(actions);

  expect(actions.briefing).toHaveBeenCalledTimes(3);
  expect(useOvernight.getState().steps.map((s) => [s.id, s.state])).toEqual([
    ['one', 'done'], ['two', 'done'], ['three', 'done'],
  ]);
});

test('the text form reads and writes prompt, continue-chat and social schedule steps', () => {
  const items = [
    { kind: 'prompt' as const, name: 'Draft newsletter', instructions: 'Write a short update about the spring menu.' },
    { kind: 'chat' as const, conversationId: 'chat-1', instruction: 'Continue with the pricing section.' },
    { kind: 'social' as const, name: 'April plan', brief: 'Promote the bakery spring menu', platforms: 'Instagram, Facebook', weeks: 2 },
  ];
  const names: Record<string, string> = { 'chat-1': 'Bakery launch' };
  const text = planToText(items, (item) => (item.kind === 'chat' ? names[item.conversationId] ?? '' : ''));
  expect(text).toContain('prompt: Draft newsletter | Write a short update about the spring menu.');
  expect(text).toContain('continue-chat: Bakery launch | Continue with the pricing section.');
  expect(text).toContain('social: April plan | Promote the bakery spring menu | Instagram, Facebook');

  const parsed = parsePlanText(text, (kind, name) => (kind === 'chat' && name === 'Bakery launch' ? 'chat-1' : undefined));
  expect(parsed.problems).toEqual([]);
  expect(parsed.items).toEqual([
    { kind: 'prompt', name: 'Draft newsletter', instructions: 'Write a short update about the spring menu.' },
    { kind: 'chat', conversationId: 'chat-1', instruction: 'Continue with the pricing section.' },
    { kind: 'social', name: 'April plan', brief: 'Promote the bakery spring menu', platforms: 'Instagram, Facebook', weeks: 2 },
  ]);

  const aliases = parsePlanText(
    'task: Weekly review | Summarise this week\ncontinue chat: Bakery launch | Add a launch checklist\nsocial media schedule: Launch | Announce the new menu | Instagram',
    (kind, name) => (kind === 'chat' && name === 'Bakery launch' ? 'chat-1' : undefined),
  );
  expect(aliases.items.map((i) => i.kind)).toEqual(['prompt', 'chat', 'social']);
  expect(aliases.problems).toEqual([]);
  expect(parsePlanText('continue-chat: Unknown | Keep going', () => undefined).problems[0]).toMatch(/no chat called/);
});

test('planSteps carries the new fields into runnable steps', () => {
  const steps = planSteps([
    { kind: 'prompt', name: 'Draft', instructions: 'Write a short note.' },
    { kind: 'chat', conversationId: 'missing-chat', instruction: 'Continue.' },
    { kind: 'social', name: 'Plan', brief: 'Grow the bakery', platforms: 'Instagram', weeks: 3, project: 'p1' },
  ]);
  expect(steps).toHaveLength(3);
  expect(steps[0]).toMatchObject({ kind: 'prompt', name: 'Draft', instructions: 'Write a short note.', label: 'AI task: Draft' });
  expect(steps[1]).toMatchObject({ kind: 'chat', conversationId: 'missing-chat', instruction: 'Continue.' });
  expect(steps[2]).toMatchObject({ kind: 'social', name: 'Plan', brief: 'Grow the bakery', platforms: 'Instagram', weeks: 3, projectId: 'p1' });
});
