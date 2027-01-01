/** Swarm runtime integration: retries, timeouts, budgets, worker limits and stop-all. */
import { SwarmRuntime } from '../../../src/swarm/swarmRuntime';

async function waitUntil(check: () => boolean, label = 'condition', timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

const lead = { id: 'lead', name: 'Lead', prompt: 'Lead' };

it('refuses an estimated budget before any executor runs', async () => {
  let calls = 0;
  const runtime = new SwarmRuntime({
    runId: 'preflight-1',
    tasks: [{ id: 'a', estimatedUsage: { tokens: 80 } }, { id: 'b', estimatedUsage: { tokens: 80 } }],
    defaultAgent: lead,
    budget: { tokens: 100 },
  }, { execute: async () => { calls += 1; return { output: 'x' }; } });
  await expect(runtime.start()).rejects.toThrow(/Estimated tokens/);
  expect(calls).toBe(0);
  expect(runtime.getState()).toMatchObject({ status: 'failed' });
  expect(runtime.getState().error).toMatch(/Estimated tokens/);
});

it('retries a failing task with bounded attempts, scrubs secrets and blocks dependents', async () => {
  let calls = 0;
  const runtime = new SwarmRuntime({
    runId: 'retry-1',
    tasks: [{ id: 'flaky', retries: 2 }, { id: 'dependent', dependsOn: ['flaky'] }],
    defaultAgent: lead,
    retries: { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 },
  }, {
    execute: async (task) => {
      calls += 1;
      if (task.id === 'flaky') throw new Error('boom token=abc12345');
      return { output: 'never' };
    },
  });
  const summary = await runtime.start();
  expect(calls).toBe(3);
  expect(summary.status).toBe('failed');
  expect(summary.tasks).toMatchObject({ failed: 1, blocked: 1, done: 0 });
  const state = runtime.getState();
  const flaky = state.tasks.find((task) => task.id === 'flaky');
  expect(flaky?.attempts).toBe(3);
  expect(flaky?.errors).toHaveLength(3);
  expect(flaky?.error).toContain('boom');
  expect(flaky?.error).not.toContain('abc12345');
  const dependent = state.tasks.find((task) => task.id === 'dependent');
  expect(dependent?.status).toBe('blocked');
  expect(dependent?.error).toMatch(/Dependency "flaky" did not finish/);
  expect(state.events.filter((event) => event.type === 'task-retry')).toHaveLength(2);
  expect(state.logs.some((entry) => entry.level === 'error')).toBe(true);
  expect(state.logs.every((entry) => !entry.message.includes('abc12345'))).toBe(true);
  expect(state.events.every((event) => !JSON.stringify(event).includes('abc12345'))).toBe(true);
});

it('retries a timed-out worker attempt and succeeds on the next attempt', async () => {
  let attempts = 0;
  let sawAbort = false;
  const runtime = new SwarmRuntime({
    runId: 'timeout-1',
    tasks: [{ id: 'slow', retries: 1, timeoutMs: 15 }],
    defaultAgent: lead,
    retries: { maxRetries: 1, baseDelayMs: 0, maxDelayMs: 0 },
  }, {
    execute: async (task, ctx) => {
      attempts += 1;
      if (attempts === 1) {
        ctx.signal.addEventListener('abort', () => { sawAbort = true; });
        return new Promise(() => undefined);
      }
      return { output: 'fast' };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('done');
  expect(attempts).toBe(2);
  expect(sawAbort).toBe(true);
  const task = runtime.getState().tasks[0];
  expect(task.attempts).toBe(2);
  expect(task.errors[0]).toMatch(/timed out after 15 ms/);
  expect(task.result).toBe('fast');
});

it('succeeds when a retried task fails twice and then returns a result', async () => {
  let attempts = 0;
  const runtime = new SwarmRuntime({
    runId: 'retry-ok-1',
    tasks: [{ id: 'flaky' }],
    defaultAgent: lead,
    retries: { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 },
  }, {
    execute: async () => {
      attempts += 1;
      if (attempts < 3) throw new Error(`temporary ${attempts}`);
      return { output: 'eventual-ok' };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('done');
  expect(attempts).toBe(3);
  const task = runtime.getState().tasks[0];
  expect(task.attempts).toBe(3);
  expect(task.errors).toEqual(['temporary 1', 'temporary 2']);
  expect(task.result).toBe('eventual-ok');
});

it('halts when live tokens or cost exceed the budget and blocks remaining work', async () => {
  let calls = 0;
  const runtime = new SwarmRuntime({
    runId: 'budget-live-1',
    tasks: [{ id: 'a' }, { id: 'b', dependsOn: ['a'] }, { id: 'c' }],
    defaultAgent: lead,
    budget: { tokens: 10, costUsd: 1 },
    limits: { maxWorkers: 1 },
  }, { execute: async () => { calls += 1; return { output: 'big', usage: { tokens: 11 } }; } });
  const summary = await runtime.start();
  expect(calls).toBe(1);
  expect(summary.status).toBe('failed');
  expect(summary.tasks.failed).toBe(1);
  expect(summary.tasks.blocked).toBe(2);
  const state = runtime.getState();
  expect(state.budget.exceeded).toMatch(/tokens/);
  expect(state.tasks.find((task) => task.id === 'a')?.error).toMatch(/budget exceeded: tokens/i);
  expect(state.events.some((event) => event.type === 'budget-exceeded')).toBe(true);
});

it('halts when live cost exceeds the cost budget', async () => {
  const runtime = new SwarmRuntime({
    runId: 'budget-cost-1',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
    budget: { costUsd: 0.05 },
  }, { execute: async () => ({ output: 'ok', usage: { costUsd: 0.06 } }) });
  const summary = await runtime.start();
  expect(summary.status).toBe('failed');
  expect(summary.budget.exceeded).toMatch(/cost/);
});

it('counts tool calls against the live budget and stops before a second tool call', async () => {
  let toolRuns = 0;
  const runtime = new SwarmRuntime({
    runId: 'budget-tools-1',
    tasks: [{ id: 'a' }],
    defaultAgent: { ...lead, allowedTools: ['read'] },
    budget: { toolCalls: 1 },
  }, {
    execute: async (_task, ctx) => {
      await ctx.callTool('read', {});
      await ctx.callTool('read', {});
      return { output: 'unreachable' };
    },
  }, {
    tools: { run: async () => { toolRuns += 1; return 'ok'; } },
  });
  const summary = await runtime.start();
  expect(toolRuns).toBe(1);
  expect(summary.status).toBe('failed');
  expect(summary.budget.used.toolCalls).toBe(2);
  expect(runtime.getState().budget.exceeded).toMatch(/tool calls/);
});

it('halts when live wall time exceeds the run budget after an attempt', async () => {
  let clock = 1000;
  const runtime = new SwarmRuntime({
    runId: 'budget-wall-1',
    tasks: [{ id: 'a' }],
    defaultAgent: lead,
    budget: { wallMs: 100 },
  }, {
    execute: async () => { clock += 250; return { output: 'late' }; },
  }, { now: () => clock });
  const summary = await runtime.start();
  expect(summary.status).toBe('failed');
  expect(summary.budget.exceeded).toMatch(/wall time/);
  expect(summary.budget.used.wallMs).toBeGreaterThanOrEqual(250);
});

it('stops all running and queued tasks cleanly with abort signals', async () => {
  let aborted = false;
  let started = false;
  const runtime = new SwarmRuntime({
    runId: 'stop-1',
    tasks: [{ id: 'first' }, { id: 'second' }],
    defaultAgent: lead,
    limits: { maxWorkers: 1 },
  }, {
    execute: async (task, ctx) => {
      if (task.id === 'first') {
        started = true;
        ctx.signal.addEventListener('abort', () => { aborted = true; });
        return new Promise(() => undefined);
      }
      return { output: 'never' };
    },
  });
  const run = runtime.start();
  await waitUntil(() => started, 'first task start');
  await runtime.stopAll('Stop now');
  expect(aborted).toBe(true);
  const summary = await run;
  expect(summary.status).toBe('stopped');
  expect(summary.tasks).toMatchObject({ cancelled: 2, done: 0, running: 0 });
  const state = runtime.getState();
  expect(state.status).toBe('stopped');
  expect(state.tasks.every((task) => task.status === 'cancelled')).toBe(true);
  expect(state.workers.every((worker) => worker.status === 'idle')).toBe(true);
  expect(state.error).toBeUndefined();
  expect(state.events.some((event) => event.type === 'run-stopped')).toBe(true);
});
