import { RoleRunner, type RoleStorage, type StepExecutor } from '../../../src/roles/roleRunner';
import { makeRoleProfile } from '../../../src/roles/roleProfile';

const profile = (over: Partial<{ maxMinutes: number; maxActions: number; maxSpendCents: number }> = {}) => {
  const r = makeRoleProfile({
    id: 'helper',
    name: 'Helper',
    limits: { maxMinutes: 30, maxActions: 20, maxSpendCents: 100, ...over },
    tools: ['calculator'],
  });
  if (!r.ok) throw new Error(r.error);
  return r.profile;
};

const memoryStorage = (): RoleStorage & { value: string | null } => {
  const s = { value: null as string | null, load: async () => s.value, save: async (v: string) => { s.value = v; } };
  return s;
};

const makeRunner = (execute: StepExecutor, clock = { t: 0 }, storage = memoryStorage()) =>
  new RoleRunner({ storage, execute, now: () => clock.t });

test('runs the tasks in order and marks each one done', async () => {
  const seen: string[] = [];
  const runner = makeRunner(async (goal) => { seen.push(goal); return { outcome: { kind: 'done' } }; });
  await runner.start(profile(), ['first thing', 'second thing']);
  const s = await runner.run();
  expect(seen).toEqual(['first thing', 'second thing']);
  expect(s.queue.tasks.map((t) => t.status)).toEqual(['done', 'done']);
  expect(s.stopReason).toBeNull();
  expect(s.usage.actions).toBe(2);
});

test('a failing task is retried up to its attempt limit, then stops with a notice', async () => {
  const runner = makeRunner(async () => ({ outcome: { kind: 'failed', error: 'no signal' } }));
  await runner.start(profile(), ['flaky']);
  const s = await runner.run();
  expect(s.queue.tasks[0]).toMatchObject({ status: 'failed', attempts: 3 });
  expect(runner.notices()).toEqual([{ id: 't1', kind: 'stopped', text: 'Stopped after 3 tries: no signal' }]);
});

test('a task that needs the person is handed off, the queue moves on, and the answer reaches the next run', async () => {
  const answers: Array<string | undefined> = [];
  const runner = makeRunner(async (goal, task) => {
    answers.push(task.answer);
    if (goal === 'ask first' && task.answer === undefined) return { outcome: { kind: 'ask', question: 'Which file?' } };
    return { outcome: { kind: 'done' } };
  });
  await runner.start(profile(), ['ask first', 'after']);
  let s = await runner.run();
  expect(s.queue.tasks.map((t) => t.status)).toEqual(['waiting', 'done']);
  expect(runner.notices()).toEqual([{ id: 't1', kind: 'decision', text: 'Needs your answer: Which file?' }]);

  await runner.answer('t1', ' notes.txt ');
  s = await runner.run();
  expect(s.queue.tasks.map((t) => t.status)).toEqual(['done', 'done']);
  expect(answers[answers.length - 1]).toBe('notes.txt');
  expect(runner.notices()).toEqual([]);
});

test('the step limit stops the role before the next step and leaves the rest pending', async () => {
  const runner = makeRunner(async () => ({ outcome: { kind: 'done' } }));
  await runner.start(profile({ maxActions: 2 }), ['a', 'b', 'c']);
  const s = await runner.run();
  expect(s.queue.tasks.map((t) => t.status)).toEqual(['done', 'done', 'pending']);
  expect(s.stopReason).toBe('Step limit reached.');
});

test('the time limit stops the role using the clock, and time spent counts', async () => {
  const clock = { t: 0 };
  // Each step takes 20 minutes on the clock, so after two steps (40 minutes) the 30 minute limit has passed.
  const runner = makeRunner(async () => { clock.t += 20 * 60_000; return { outcome: { kind: 'done' } }; }, clock);
  await runner.start(profile({ maxMinutes: 30 }), ['x', 'y', 'z']);
  const s = await runner.run();
  expect(s.queue.tasks.map((t) => t.status)).toEqual(['done', 'done', 'pending']);
  expect(s.stopReason).toBe('Time limit reached.');
});

test('the spending limit stops the role when the cents are used up', async () => {
  const runner = makeRunner(async () => ({ outcome: { kind: 'done' }, spendCents: 60 }));
  await runner.start(profile({ maxSpendCents: 100 }), ['a', 'b', 'c']);
  const s = await runner.run();
  expect(s.queue.tasks.map((t) => t.status)).toEqual(['done', 'done', 'pending']);
  expect(s.stopReason).toBe('Spending limit reached.');
});

test('the stop button stops a role before its first step', async () => {
  const execute = jest.fn(async () => ({ outcome: { kind: 'done' } as const }));
  const runner = makeRunner(execute);
  await runner.start(profile(), ['a']);
  await runner.stop();
  const s = await runner.run();
  expect(execute).not.toHaveBeenCalled();
  expect(s.stopReason).toBe('Stopped by the person.');
});

test('a role that was running when the app closed is shown as stopped on the next load', async () => {
  const storage = memoryStorage();
  const first = makeRunner(async () => ({ outcome: { kind: 'done' } }), { t: 0 }, storage);
  await first.start(profile(), ['a']);
  await first.run();
  // Simulate a save taken mid-run.
  const saved = JSON.parse(storage.value as string);
  saved.running = true;
  storage.value = JSON.stringify(saved);

  const second = makeRunner(async () => ({ outcome: { kind: 'done' } }), { t: 0 }, storage);
  const s = await second.load();
  expect(s?.running).toBe(false);
  expect(s?.stopReason).toMatch(/closed while this role was running/);
});

test('start refuses a role with no tasks', async () => {
  const runner = makeRunner(async () => ({ outcome: { kind: 'done' } }));
  await expect(runner.start(profile(), ['  ', ''])).rejects.toThrow('at least one task');
});
