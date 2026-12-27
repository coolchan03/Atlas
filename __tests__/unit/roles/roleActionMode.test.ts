import { makeRoleProfile } from '../../../src/roles/roleProfile';
import { allowedStepTools } from '../../../src/roles/roleStep';
import { RoleRunner, type RoleStorage, type StepExecutor } from '../../../src/roles/roleRunner';
import { roleStatusText } from '../../../src/roles/roleTools';

const limits = { maxMinutes: 30, maxActions: 20, maxSpendCents: 100 };

const profile = (mode?: 'read-only' | 'action', tools = ['read_file', 'calculator']) => {
  const made = makeRoleProfile({ id: 'worker', name: 'Worker', limits, tools, mode });
  if (!made.ok) throw new Error(made.error);
  return made.profile;
};

const memoryStorage = (): RoleStorage & { value: string | null } => {
  const s = { value: null as string | null, load: async () => s.value, save: async (v: string) => { s.value = v; } };
  return s;
};

const makeRunner = (execute: StepExecutor, clock = { t: 0 }, storage = memoryStorage()) =>
  new RoleRunner({ storage, execute, now: () => clock.t });

describe('AG02 action-capable roles', () => {
  it('keeps read-only as the default and refuses changing tools there', () => {
    const plain = profile(undefined, ['calculator']);
    expect(plain.mode).toBe('read-only');
    const refused = makeRoleProfile({ id: 'worker', name: 'Worker', limits, tools: ['calculator', 'manage_document'] });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error).toMatch(/read-only role cannot use tools that change things/);
      expect(refused.error).toMatch(/mode "action"/);
    }
    expect(makeRoleProfile({ id: 'worker', name: 'Worker', limits, tools: ['calculator'], mode: 'admin' }).ok).toBe(false);
  });

  it('accepts changing tools when the person configures mode action', () => {
    const action = profile('action', ['read_file', 'manage_document']);
    expect(action.mode).toBe('action');
    expect(action.tools).toEqual(['read_file', 'manage_document']);
  });

  it('offers only read tools to a read-only step, and every listed tool to an action step', () => {
    expect(allowedStepTools(profile(undefined, ['read_file', 'calculator']))).toEqual(['read_file', 'calculator', 'needs_person']);
    expect(allowedStepTools(profile('action', ['read_file', 'manage_document']))).toEqual(['read_file', 'manage_document', 'needs_person']);
  });

  it('saves a tool receipt as it completes and shows it in the role status text', async () => {
    const storage = memoryStorage();
    const runner = makeRunner(async () => ({ outcome: { kind: 'done' } }), { t: 0 }, storage);
    await runner.start(profile('action', ['manage_document']), ['Save the note']);
    runner.recordReceipt({ id: 'r1', key: 't1:1:0', taskId: 't1', attempt: 1, tool: 'manage_document', argsHash: 'abc', risk: 'write', status: 'ok', at: 5, resultPreview: 'Saved.' });
    await new Promise((r) => setTimeout(r, 0));
    expect(runner.current()?.lastTool).toBe('manage_document');
    expect(runner.current()?.receipts?.[0]).toMatchObject({ tool: 'manage_document', risk: 'write', status: 'ok' });
    const saved = JSON.parse(storage.value as string) as { receipts?: { tool: string }[] };
    expect(saved.receipts?.[0].tool).toBe('manage_document');
    const text = roleStatusText(runner.current());
    expect(text).toContain('Mode: action.');
    expect(text).toContain('Last tool used: manage_document.');
  });

  it('sends read-only work back in line after a crash, and makes committed changes wait for the person', async () => {
    const storage = memoryStorage();
    const first = makeRunner(async () => ({ outcome: { kind: 'done' } }), { t: 0 }, storage);
    await first.start(profile(undefined, ['read_file']), ['Read the file']);
    const readCrash = JSON.parse(storage.value as string);
    readCrash.running = true;
    readCrash.queue.tasks[0].status = 'running';
    readCrash.checkpoint = { taskId: 't1', attempt: 1, phase: 'thinking', updatedAt: 1 };
    readCrash.receipts = [{ id: 'r', key: 't1:1:0', taskId: 't1', attempt: 1, tool: 'read_file', argsHash: 'a', risk: 'read', status: 'ok', at: 1, resultPreview: 'text' }];
    storage.value = JSON.stringify(readCrash);

    const execute = jest.fn(async () => ({ outcome: { kind: 'done' as const } }));
    const second = makeRunner(execute, { t: 0 }, storage);
    const recovered = await second.load();
    expect(recovered?.running).toBe(false);
    expect(recovered?.queue.tasks[0].status).toBe('pending');
    const done = await second.run();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(done.queue.tasks[0].status).toBe('done');

    const changeStorage = memoryStorage();
    const setup = makeRunner(async () => ({ outcome: { kind: 'done' } }), { t: 0 }, changeStorage);
    await setup.start(profile('action', ['manage_document']), ['Save the note']);
    const writeCrash = JSON.parse(changeStorage.value as string);
    writeCrash.running = true;
    writeCrash.queue.tasks[0].status = 'running';
    writeCrash.checkpoint = { taskId: 't1', attempt: 1, phase: 'thinking', updatedAt: 1 };
    writeCrash.receipts = [{ id: 'r', key: 't1:1:0', taskId: 't1', attempt: 1, tool: 'manage_document', argsHash: 'a', risk: 'write', status: 'ok', at: 1, resultPreview: 'Saved.' }];
    changeStorage.value = JSON.stringify(writeCrash);

    const changed = jest.fn(async () => ({ outcome: { kind: 'done' as const } }));
    const resumed = makeRunner(changed, { t: 0 }, changeStorage);
    const recoveredChange = await resumed.load();
    expect(recoveredChange?.queue.tasks[0].status).toBe('waiting');
    expect(recoveredChange?.queue.tasks[0].question).toMatch(/already ran: manage_document/);
    expect(recoveredChange?.queue.tasks[0].question).toMatch(/answer "retry"/);
    await resumed.run();
    expect(changed).not.toHaveBeenCalled();
    await resumed.answer('t1', 'retry');
    const after = await resumed.run();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(after.queue.tasks[0].status).toBe('done');
  });

  it('pauses, resumes the same queue, and retries failed tasks', async () => {
    const execute = jest.fn(async () => ({ outcome: { kind: 'done' as const } }));
    const runner = makeRunner(execute);
    await runner.start(profile(), ['a', 'b']);
    await runner.pause();
    const paused = await runner.run();
    expect(execute).not.toHaveBeenCalled();
    expect(paused.stopReason).toBe('Stopped by the person.');
    const resumed = await runner.resume();
    expect(execute).toHaveBeenCalledTimes(2);
    expect(resumed.queue.tasks.map((t) => t.status)).toEqual(['done', 'done']);

    let fails = true;
    const flaky = makeRunner(async () => (fails ? { outcome: { kind: 'failed' as const, error: 'no signal' } } : { outcome: { kind: 'done' as const } }));
    await flaky.start(profile(), ['try me']);
    const failed = await flaky.run();
    expect(failed.queue.tasks[0].status).toBe('failed');
    fails = false;
    const retried = await flaky.retryFailed();
    expect(retried.queue.tasks[0]).toMatchObject({ status: 'done', attempts: 1 });
  });
});
