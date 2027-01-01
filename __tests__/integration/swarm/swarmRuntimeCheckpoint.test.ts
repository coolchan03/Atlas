/** Swarm runtime integration: checkpoint save, restore and deterministic resume. */
import { SwarmRuntime } from '../../../src/swarm/swarmRuntime';
import { MemoryCheckpointStorage } from '../../../src/swarm/checkpoints';
import type { SwarmExecutor } from '../../../src/swarm/types';

async function waitUntil(check: () => boolean, label = 'condition', timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

it('saves, restores and resumes without rerunning done tasks or losing budget and memory', async () => {
  const storage = new MemoryCheckpointStorage();
  const calls: string[] = [];
  const executor: SwarmExecutor = {
    execute: async (task, ctx) => {
      calls.push(task.id);
      if (task.id === 'a') {
        ctx.writeMemory('shared', 'secret-note', { token: 'sk-secret1234567890', safe: 'ok' });
        return { output: 'A-result', usage: { tokens: 7 } };
      }
      return { output: 'B-result', usage: { tokens: 3 } };
    },
  };
  const runtime = new SwarmRuntime({
    runId: 'checkpoint-1',
    tasks: [{ id: 'a', estimatedUsage: { tokens: 7 } }, { id: 'b', dependsOn: ['a'], estimatedUsage: { tokens: 3 } }],
    defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead' },
    budget: { tokens: 100 },
    limits: { maxWorkers: 1 },
  }, executor, { storage });

  let pausedResolve: () => void = () => undefined;
  const paused = new Promise<void>((resolve) => { pausedResolve = resolve; });
  let pausedOnce = false;
  const unsubscribe = runtime.subscribe((snapshot) => {
    if (!pausedOnce && snapshot.status === 'running' && snapshot.events.some((event) => event.type === 'task-done' && event.taskId === 'a')) {
      pausedOnce = true;
      runtime.pause();
    }
    if (snapshot.status === 'paused' && snapshot.tasks.find((task) => task.id === 'a')?.status === 'done') pausedResolve();
  });
  const oldRun = runtime.start();
  await paused;
  const saved = await runtime.saveCheckpoint();
  expect(saved).toMatchObject({ schema: 'atlas.swarm.checkpoint.v1', runId: 'checkpoint-1' });

  const raw = await storage.load('atlas-swarm-checkpoint-1');
  expect(raw).toBeTruthy();
  expect(raw).not.toContain('sk-secret1234567890');
  const stored = JSON.parse(raw as string);
  expect(stored.config.budget.tokens).toBe(100);
  expect(stored.tasks.find((task: { id: string }) => task.id === 'a').status).toBe('done');
  expect(stored.tasks.find((task: { id: string }) => task.id === 'b').status).toBe('queued');

  await runtime.stopAll('close');
  const oldSummary = await oldRun;
  expect(oldSummary.status).toBe('stopped');
  unsubscribe();

  const restored = await SwarmRuntime.restore(storage, 'atlas-swarm-checkpoint-1', { executor, options: { storage } });
  expect(restored).toBeTruthy();
  const restoredRuntime = restored as SwarmRuntime;
  const before = restoredRuntime.getState();
  expect(before.status).toBe('idle');
  expect(before.tasks.find((task) => task.id === 'a')?.status).toBe('done');
  expect(before.tasks.find((task) => task.id === 'b')?.status).toBe('queued');
  expect(before.budget.used.tokens).toBe(7);
  expect(before.memory.entries).toBe(1);

  const summary = await restoredRuntime.start();
  expect(summary.status).toBe('done');
  expect(calls).toEqual(['a', 'b']);
  expect(summary.tasks).toMatchObject({ done: 2 });
  expect(summary.budget.used.tokens).toBe(10);
  const final = restoredRuntime.getState();
  expect(final.tasks.find((task) => task.id === 'a')?.result).toBe('A-result');
  expect(final.tasks.find((task) => task.id === 'b')?.result).toBe('B-result');
  expect(final.memory.entries).toBe(1);
});

it('returns null when restoring a missing checkpoint and leaves a fresh runtime idle', async () => {
  const storage = new MemoryCheckpointStorage();
  const executor = { execute: async () => ({ output: 'x' }) };
  await expect(SwarmRuntime.restore(storage, 'missing', { executor })).resolves.toBeNull();
  const runtime = new SwarmRuntime({ runId: 'idle-1', tasks: [{ id: 'a' }], defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead' } }, executor);
  expect(runtime.getState().status).toBe('idle');
  expect(runtime.getState().tasks[0].status).toBe('queued');
});

it('queues an in-flight task again when a checkpoint is taken while it is running', async () => {
  const storage = new MemoryCheckpointStorage();
  let started = false;
  let release: () => void = () => undefined;
  const runtime = new SwarmRuntime({
    runId: 'mid-run-1', tasks: [{ id: 'slow' }], defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead' },
  }, {
    execute: async () => { started = true; await new Promise<void>((resolve) => { release = resolve; }); return { output: 'done' }; },
  }, { storage });
  const run = runtime.start();
  await waitUntil(() => started, 'task start');
  const saved = await runtime.saveCheckpoint();
  const savedTask = saved.tasks[0];
  expect(savedTask.status).toBe('queued');
  expect(savedTask.attempts).toBe(0);
  const restored = SwarmRuntime.fromCheckpoint(saved, { execute: async () => ({ output: 'resumed' }) });
  expect(restored.getState().tasks[0].status).toBe('queued');
  await runtime.stopAll('done');
  release();
  await run;
});
