import { canStartNow, displayTitle, mergeTaskState, migrateTaskState, persistedTasks, portableTask, progressPercent, trackTask, useTasks } from '../../src/tasks/taskRegistry';

const reset = () => useTasks.setState({ tasks: [] });
beforeEach(reset);

describe('UX-13 task registry', () => {
  it('shows a percentage only when the total is known', () => {
    expect(progressPercent({ completed: 3, total: 12 })).toBe(25);
    expect(progressPercent({ completed: 3 })).toBeNull();
    expect(progressPercent({ completed: 0, total: 0 })).toBeNull();
  });
  it('runs one heavy job at a time and queues the next', () => {
    const a = useTasks.getState().start({ type: 'zip', title: 'Big zip' });
    const b = useTasks.getState().start({ type: 'index', title: 'Index' });
    const c = useTasks.getState().start({ type: 'download', title: 'Model' });
    const by = (id: string) => useTasks.getState().tasks.find((t) => t.id === id)!.status;
    expect([by(a), by(b), by(c)]).toEqual(['running', 'queued', 'running']);
    expect(canStartNow(useTasks.getState().tasks, 'audio')).toBe(false);
  });
  it('a job running when the app was killed shows as interrupted, never as running', () => {
    const id = useTasks.getState().start({ type: 'import', title: 'Files' });
    useTasks.getState().markInterrupted();
    const t = useTasks.getState().tasks.find((x) => x.id === id)!;
    expect(t.status).toBe('interrupted'); expect(t.retryable).toBe(false); expect(t.error).toMatch(/not duplicated/);
  });
  it('a failed job stays until dismissed, and a running job cannot be dismissed', () => {
    const run = useTasks.getState().start({ type: 'import', title: 'A' });
    const bad = useTasks.getState().start({ type: 'other', title: 'B' });
    useTasks.getState().fail(bad, 'Broken PDF');
    useTasks.getState().dismiss(run);
    expect(useTasks.getState().tasks.map((t) => t.id).sort()).toEqual([run, bad].sort());
    useTasks.getState().dismiss(bad);
    expect(useTasks.getState().tasks.map((t) => t.id)).toEqual([run]);
  });
  it('a protected project name is never shown', () => {
    expect(displayTitle({ title: 'Adding files to Taxes 2026', protectedScope: true })).toBe('Protected item');
    expect(displayTitle({ title: 'Adding files to Notes' })).toBe('Adding files to Notes');
  });
  it('keeps session-only task progress in memory but excludes it from persistent task history', () => {
    const id = useTasks.getState().start({ type: 'other', title: 'Working through steps', sessionOnly: true });
    useTasks.getState().update(id, { stage: 'Private appointment with Jordan', checkpoint: 'Sensitive notes' });

    expect(useTasks.getState().tasks[0]).toMatchObject({ sessionOnly: true, stage: 'Private appointment with Jordan' });
    expect(persistedTasks(useTasks.getState().tasks)).toEqual([]);
  });
  it('loads saved jobs that a previous run left queued or running as interrupted, and keeps jobs this run already started', () => {
    const live = useTasks.getState().start({ type: 'download', title: 'Started before the list loaded' });
    const saved = [
      { id: 'old-run', type: 'index', title: 'Indexing', status: 'running', startedAt: 1, updatedAt: 2, completed: 5, total: 10 },
      { id: 'old-wait', type: 'zip', title: 'Unzip', status: 'queued', startedAt: 1, updatedAt: 2 },
      { id: 'old-fail', type: 'import', title: 'Import', status: 'failed', error: 'Broken PDF', retryable: true, startedAt: 1, updatedAt: 2 },
      { id: live, type: 'download', title: 'Saved copy of the live job', status: 'running', startedAt: 1, updatedAt: 2 },
      null,
    ];
    const merged = mergeTaskState({ tasks: saved }, useTasks.getState()).tasks;
    const by = (id: string) => merged.find((t) => t.id === id)!;
    expect(merged.map((t) => t.id)).toEqual([live, 'old-run', 'old-wait', 'old-fail']);
    expect(by(live)).toMatchObject({ status: 'running', title: 'Started before the list loaded' });
    expect(by('old-run')).toMatchObject({ status: 'interrupted', retryable: false, completed: 5, total: 10 });
    expect(by('old-wait').status).toBe('interrupted');
    expect(by('old-fail')).toMatchObject({ status: 'failed', error: 'Broken PDF' });
    expect(mergeTaskState(undefined, useTasks.getState()).tasks.map((t) => t.id)).toEqual([live]);
  });
  it('removes legacy step-task logs during the task-store migration', () => {
    const migrated = migrateTaskState({ tasks: [
      { id: 'legacy-step', title: 'Working through steps', stage: 'Private plan details' },
      { id: 'ordinary', title: 'Download a model' },
    ] });

    expect(migrated.tasks.map((task) => task.id)).toEqual(['ordinary']);
  });
  it('cancel stops at a safe point and is never reported as done; retry runs the same work again', async () => {
    let runs = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const p = trackTask({ type: 'import', title: 'Import', retryable: true }, async (ctl) => { runs++; await gate; if (ctl.cancelled()) return 'partial'; return 'ok'; });
    const id = useTasks.getState().tasks[0].id;
    useTasks.getState().cancel(id);
    release(); await p;
    expect(useTasks.getState().tasks[0].status).toBe('cancelled');
    expect(useTasks.getState().retry(id)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(runs).toBe(2);
    expect(useTasks.getState().tasks[0].status).toBe('done');
  });
  it('a throw becomes a visible failure; retry works only while the app is alive', async () => {
    await expect(trackTask({ type: 'import', title: 'X', retryable: true }, async () => { throw new Error('parser crashed'); })).rejects.toThrow();
    const t = useTasks.getState().tasks[0];
    expect(t).toMatchObject({ status: 'failed', retryable: true, error: 'parser crashed' });
    useTasks.setState({ tasks: [{ ...t, id: 'ghost' }] });
    expect(useTasks.getState().retry('ghost')).toBe(false); // no live runner (the app restarted)
  });
});

it('actually waits for heavy work and starts the next queued operation after completion', async () => {
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = trackTask({ type: 'zip', title: 'First' }, async () => { order.push('first'); await gate; });
  const second = trackTask({ type: 'index', title: 'Second' }, async () => { order.push('second'); });
  const third = trackTask({ type: 'audio', title: 'Third' }, async () => { order.push('third'); });
  await Promise.resolve();
  expect(order).toEqual(['first']);
  release();
  await Promise.all([first, second, third]);
  expect(order).toEqual(['first', 'second', 'third']);
});
it('never executes a heavy task cancelled before admission', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = trackTask({ type: 'zip', title: 'First' }, async () => { await gate; });
  const work = jest.fn(async () => 'wrong');
  const next = trackTask({ type: 'index', title: 'Next' }, work);
  useTasks.getState().cancel(useTasks.getState().tasks.find(t => t.title === 'Next')!.id);
  expect(await next).toBeUndefined();
  expect(work).not.toHaveBeenCalled();
  release(); await first;
});
it('redacts protected job metadata and rejects invalid progress values', () => {
  const id = useTasks.getState().start({ type: 'import', title: 'Client name', protectedScope: true, scopeLabel: 'Secret project' });
  useTasks.getState().update(id, { stage: 'Secret path', checkpoint: 'Secret checkpoint' });
  useTasks.getState().fail(id, 'Secret error');
  const task = portableTask(useTasks.getState().tasks[0]);
  expect(JSON.stringify(task)).not.toMatch(/Secret|Client name/);
  expect(progressPercent({ completed: -1, total: 5 })).toBe(0);
  expect(progressPercent({ completed: NaN, total: 5 })).toBeNull();
  expect(progressPercent({ completed: 1, total: Infinity })).toBeNull();
});
