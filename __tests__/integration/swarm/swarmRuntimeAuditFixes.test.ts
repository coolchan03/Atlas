/** Regression tests for audit findings: tool clamping, failed-attempt rollback, wall timer and task scheduling. */
import { SwarmRuntime } from '../../../src/swarm/swarmRuntime';
import { SwarmPermissionError } from '../../../src/swarm/errors';

async function waitUntil(check: () => boolean, label = 'condition', timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

const lead = { id: 'lead', name: 'Lead', prompt: 'Lead', allowedTools: ['read'] };

it('clamps spawned and configured child tools to the parent allowlist', async () => {
  const runtime = new SwarmRuntime({
    runId: 'clamp-1',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
    limits: { maxDepth: 2 },
  }, { execute: async () => ({ output: 'ok' }) });

  const child = runtime.spawnAgent({ id: 'child', name: 'Child', prompt: 'Work', allowedTools: ['read', 'write', '*'] }, 'lead');
  expect(child.allowedTools).toEqual(['read']);
  expect(child.depth).toBe(1);
  expect(runtime.configureAgent('child', { allowedTools: ['write', 'read'] })).toMatchObject({ allowedTools: ['read'] });

  const grandchild = runtime.spawnAgent({ id: 'grandchild', name: 'Grand', prompt: 'Work', allowedTools: ['read', 'write'] }, 'child');
  expect(grandchild.allowedTools).toEqual(['read']);

  const wild = runtime.spawnAgent({ id: 'wild', name: 'Wild', prompt: 'Work', allowedTools: ['*'] }, 'lead');
  expect(wild.allowedTools).toEqual([]);
});

it('a child with a wildcard parent cannot request tools outside the parent set', () => {
  const runtime = new SwarmRuntime({
    runId: 'clamp-2',
    tasks: [{ id: 'a' }],
    defaultAgent: { id: 'root', name: 'Root', prompt: 'Root', allowedTools: ['*'] },
  }, { execute: async () => ({ output: 'ok' }) });
  const child = runtime.spawnAgent({ id: 'child', name: 'Child', prompt: 'Work', allowedTools: ['read', 'write'] }, 'root');
  expect(child.allowedTools).toEqual(['read', 'write']);
  const narrow = runtime.spawnAgent({ id: 'narrow', name: 'Narrow', prompt: 'Work' }, 'child');
  expect(narrow.allowedTools).toEqual([]);
});

it('denies a spawned child a tool it requested above its parent when the task runs', async () => {
  const runtime = new SwarmRuntime({
    runId: 'clamp-3',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
  }, {
    execute: async (_task, ctx) => {
      const child = ctx.spawnAgent({ id: 'child', name: 'Child', prompt: 'Work', allowedTools: ['delete_all'] });
      expect(child.allowedTools).toEqual([]);
      return { output: 'ok' };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('done');
  const child = runtime.getState().agents.find((agent) => agent.id === 'child');
  expect(child?.allowedTools).toEqual([]);
  expect(() => runtime.configureAgent('child', { allowedTools: ['delete_all'] })).not.toThrow();
  expect(runtime.getState().agents.find((agent) => agent.id === 'child')?.allowedTools).toEqual([]);
});

it('does not commit staged agents or memory when the attempt pushes the run over budget', async () => {
  const runtime = new SwarmRuntime({
    runId: 'rollback-1',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
    budget: { tokens: 5 },
  }, {
    execute: async (_task, ctx) => {
      ctx.spawnAgent({ id: 'temp', name: 'Temp', prompt: 'Work', allowedTools: ['read'] });
      ctx.writeMemory('shared', 'temp', { leaked: true });
      expect(ctx.readMemory('shared', 'temp')?.value).toEqual({ leaked: true });
      return {
        spawnAgents: [{ id: 'temp2', name: 'Temp2', prompt: 'Work' }],
        memoryWrites: [{ namespace: 'shared', key: 'temp2', value: true }],
        output: 'over-budget',
        usage: { tokens: 6 },
      };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('failed');
  const state = runtime.getState();
  expect(state.agents.map((agent) => agent.id)).toEqual(['lead']);
  expect(state.memory.entries).toBe(0);
  expect(state.events.some((event) => event.type === 'agent-spawned')).toBe(false);
  expect(state.events.some((event) => event.type === 'memory-write')).toBe(false);
});

it('rolls back staged changes when result staging fails', async () => {
  let attempts = 0;
  const runtime = new SwarmRuntime({
    runId: 'rollback-2',
    tasks: [{ id: 'a', retries: 1 }],
    defaultAgent: lead,
    retries: { maxRetries: 1, baseDelayMs: 0, maxDelayMs: 0 },
  }, {
    execute: async (_task, ctx) => {
      attempts += 1;
      ctx.writeMemory('shared', 'note', 'attempt-1');
      ctx.spawnAgent({ id: 'temp', name: 'Temp', prompt: 'Work' });
      return {
        spawnAgents: [{ id: 'temp', name: 'Duplicate', prompt: 'Work' }],
        output: 'should-not-commit',
      };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('failed');
  expect(attempts).toBe(1);
  const state = runtime.getState();
  expect(state.tasks[0].result).toBeUndefined();
  expect(state.tasks[0].error).toMatch(/already exists/);
  expect(state.agents.map((agent) => agent.id)).toEqual(['lead']);
  expect(state.memory.entries).toBe(0);
  expect(state.events.some((event) => event.type === 'agent-spawned')).toBe(false);
  expect(state.events.some((event) => event.type === 'memory-write')).toBe(false);
});

it('rolls back ctx changes when an attempt throws before returning', async () => {
  let attempts = 0;
  const runtime = new SwarmRuntime({
    runId: 'rollback-3',
    tasks: [{ id: 'a', retries: 1 }],
    defaultAgent: lead,
    retries: { maxRetries: 1, baseDelayMs: 0, maxDelayMs: 0 },
  }, {
    execute: async (_task, ctx) => {
      attempts += 1;
      if (attempts === 1) {
        ctx.spawnAgent({ id: 'temp', name: 'Temp', prompt: 'Work', allowedTools: ['read'] });
        ctx.writeMemory('shared', 'temp', 'leaked');
        await expect(ctx.callTool('write')).rejects.toBeInstanceOf(SwarmPermissionError);
        throw new Error('first attempt failed');
      }
      return { output: 'ok' };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('done');
  const state = runtime.getState();
  expect(state.agents.map((agent) => agent.id)).toEqual(['lead']);
  expect(state.memory.entries).toBe(0);
  expect(state.events.some((event) => event.type === 'agent-spawned')).toBe(false);
  expect(state.events.some((event) => event.type === 'memory-write')).toBe(false);
});

it('enforces the wall-time budget with a timer while an executor hangs', async () => {
  let aborted = false;
  const runtime = new SwarmRuntime({
    runId: 'wall-timer-1',
    tasks: [{ id: 'hang' }, { id: 'later', dependsOn: ['hang'] }],
    defaultAgent: lead,
    budget: { wallMs: 35 },
    limits: { maxWorkers: 1 },
  }, {
    execute: async (_task, ctx) => {
      ctx.signal.addEventListener('abort', () => { aborted = true; });
      return new Promise(() => undefined);
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('failed');
  expect(aborted).toBe(true);
  expect(summary.budget.exceeded).toMatch(/wall time/);
  const state = runtime.getState();
  expect(state.tasks.every((task) => task.status === 'blocked')).toBe(true);
  expect(state.workers.every((worker) => worker.status === 'idle')).toBe(true);
  expect(state.events.some((event) => event.type === 'budget-exceeded')).toBe(true);
});

it('accepts newly scheduled tasks while a run is active and runs them after dependencies finish', async () => {
  let release: () => void = () => undefined;
  let startedSecond = false;
  const runtime = new SwarmRuntime({
    runId: 'schedule-1',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
    limits: { maxWorkers: 1 },
  }, {
    execute: async (task) => {
      if (task.id === 'a') await new Promise<void>((resolve) => { release = resolve; });
      if (task.id === 'b') startedSecond = true;
      return { output: `${task.id}-done` };
    },
  });
  const run = runtime.start();
  await waitUntil(() => runtime.getState().tasks.find((task) => task.id === 'a')?.status === 'running', 'first task running');
  const added = runtime.addTask({ id: 'b', dependsOn: ['a'], prompt: 'Added later' });
  expect(added).toMatchObject({ id: 'b', status: 'queued', dependsOn: ['a'] });
  expect(runtime.getState().tasks.map((task) => task.id)).toEqual(['a', 'b']);
  expect(runtime.getState().events.some((event) => event.type === 'task-added')).toBe(true);
  expect(() => runtime.addTask({ id: 'b' })).toThrow(/already used/);
  expect(() => runtime.addTask({ id: 'cycle', dependsOn: ['missing'] })).toThrow();
  expect(() => runtime.scheduleTask({ id: 'self', dependsOn: ['self'] })).toThrow();
  runtime.scheduleTask({ id: 'after', dependsOn: ['b'] });
  release();
  const summary = await run;
  expect(summary.status).toBe('done');
  expect(summary.tasks.done).toBe(3);
  expect(startedSecond).toBe(true);
  const state = runtime.getState();
  expect(state.tasks.map((task) => task.result)).toEqual(['a-done', 'b-done', 'after-done']);
  expect(state.config.tasks.map((task) => task.id)).toEqual(['a', 'b', 'after']);
  expect(() => runtime.addTask({ id: 'late' })).toThrow(/Cannot add a task/);
});

it('enforces maxTasks for tasks added after start', async () => {
  let release: () => void = () => undefined;
  const runtime = new SwarmRuntime({
    runId: 'schedule-limit-1',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
    limits: { maxTasks: 1 },
  }, {
    execute: async () => { await new Promise<void>((resolve) => { release = resolve; }); return { output: 'ok' }; },
  });
  const run = runtime.start();
  await waitUntil(() => runtime.getState().tasks[0].status === 'running', 'task running');
  expect(() => runtime.addTask({ id: 'b' })).toThrow(/maxTasks/);
  release();
  const summary = await run;
  expect(summary.status).toBe('done');
});
