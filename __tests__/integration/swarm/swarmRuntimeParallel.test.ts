/** Swarm runtime integration: parallel waves, dynamic subagents, tool permissions and shared memory. */
import { SwarmRuntime } from '../../../src/swarm/swarmRuntime';
import { MemoryCheckpointStorage } from '../../../src/swarm/checkpoints';
import { SwarmPermissionError } from '../../../src/swarm/errors';

async function waitUntil(check: () => boolean, label = 'condition', timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

it('runs independent tasks in parallel up to maxWorkers and waits for dependencies', async () => {
  const gates: Record<string, () => void> = {};
  const started: string[] = [];
  let active = 0;
  let maxActive = 0;
  const runtime = new SwarmRuntime({
    runId: 'parallel-1',
    tasks: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd', dependsOn: ['a', 'b'] }],
    defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead' },
    limits: { maxWorkers: 2 },
  }, {
    execute: async (task) => {
      started.push(task.id);
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => { gates[task.id] = resolve; });
      active -= 1;
      return { output: `${task.id}-out` };
    },
  });
  const run = runtime.start();
  await waitUntil(() => started.length === 2, 'first two tasks');
  expect(started).toEqual(['a', 'b']);
  expect(active).toBe(2);
  expect(runtime.getState().tasks.find((task) => task.id === 'c')?.status).toBe('queued');
  gates.a();
  await waitUntil(() => started.includes('c'), 'third task');
  expect(started).toEqual(['a', 'b', 'c']);
  expect(started).not.toContain('d');
  gates.b();
  gates.c();
  await waitUntil(() => started.includes('d'), 'dependent task');
  gates.d();
  const summary = await run;
  expect(summary.status).toBe('done');
  expect(summary.tasks).toEqual({ queued: 0, running: 0, blocked: 0, failed: 0, done: 4, cancelled: 0 });
  expect(maxActive).toBe(2);
  const state = runtime.getState();
  expect(state.tasks.find((task) => task.id === 'd')?.result).toBe('d-out');
  expect(state.workers.every((worker) => worker.status === 'idle')).toBe(true);
  expect(state.events.filter((event) => event.type === 'task-start')).toHaveLength(4);
  expect(state.events.some((event) => event.type === 'task-done')).toBe(true);
});

it('spawns a dynamic subagent at runtime, enforces depth and tool allowlists, and shares namespaced memory', async () => {
  const toolCalls: string[] = [];
  const runtime = new SwarmRuntime({
    runId: 'dynamic-1',
    tasks: [{ id: 'plan', agentId: 'lead' }, { id: 'child', dependsOn: ['plan'], agentId: 'helper' }],
    defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead', allowedTools: ['read'] },
    limits: { maxDepth: 1, maxWorkers: 1 },
  }, {
    execute: async (task, ctx) => {
      if (task.id === 'plan') {
        const spawned = ctx.spawnAgent({ id: 'helper', name: 'Helper', prompt: 'Do child work', allowedTools: ['read'], model: 'small' });
        expect(spawned).toMatchObject({ id: 'helper', depth: 1, parentId: 'lead', model: 'small', allowedTools: ['read'] });
        ctx.writeMemory('shared', 'plan', { ready: true });
        return { output: 'planned' };
      }
      expect(ctx.agent.id).toBe('helper');
      expect(ctx.agent.parentId).toBe('lead');
      expect(ctx.agent.model).toBe('small');
      const plan = ctx.readMemory('shared', 'plan');
      expect(plan?.value).toEqual({ ready: true });
      expect(plan?.provenance).toMatchObject({ agentId: 'lead', taskId: 'plan' });
      await expect(ctx.callTool('delete_all', {})).rejects.toBeInstanceOf(SwarmPermissionError);
      const read = await ctx.callTool('read', { path: 'notes.md' });
      const note = ctx.writeMemory('shared', 'child-note', { text: 'done' });
      expect(note.provenance).toMatchObject({ agentId: 'helper', taskId: 'child' });
      ctx.recordUsage({ tokens: 5 });
      return {
        output: read,
        memoryWrites: [{ namespace: 'shared', key: 'child-result', value: 'ready' }],
        usage: { costUsd: 0.01 },
      };
    },
  }, {
    tools: {
      run: async (name, args, context) => {
        toolCalls.push(name);
        expect(args).toEqual({ path: 'notes.md' });
        expect(context.agent.id).toBe('helper');
        return 'tool-ok';
      },
    },
    storage: new MemoryCheckpointStorage(),
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('done');
  expect(toolCalls).toEqual(['read']);
  const state = runtime.getState();
  expect(state.agents.map((agent) => agent.id)).toEqual(expect.arrayContaining(['lead', 'helper']));
  expect(state.agents.find((agent) => agent.id === 'helper')).toMatchObject({ prompt: 'Do child work', depth: 1, parentId: 'lead' });
  expect(state.tasks.find((task) => task.id === 'child')?.result).toBe('tool-ok');
  expect(state.budget.used.tokens).toBe(5);
  expect(state.budget.used.costUsd).toBeCloseTo(0.01);
  expect(state.budget.used.toolCalls).toBe(1);
  expect(state.memory).toEqual({ entries: 3, namespaces: ['shared'] });
  expect(state.events.some((event) => event.type === 'agent-spawned')).toBe(true);
  expect(state.events.some((event) => event.type === 'memory-write')).toBe(true);
  expect(() => runtime.spawnAgent({ id: 'grandchild', name: 'Too deep', prompt: 'No' }, 'helper')).toThrow(/maxDepth/);
  expect(() => runtime.spawnAgent({ id: 'helper', name: 'Duplicate', prompt: 'No' })).toThrow(/already exists/);
  expect(runtime.configureAgent('helper', { name: 'Helper 2', allowedTools: ['read', 'write'] })).toMatchObject({ name: 'Helper 2', allowedTools: ['read'] });
});

it('refuses tools with no runner and refuses shared memory takeover between agents', async () => {
  const runtime = new SwarmRuntime({
    runId: 'memory-1',
    tasks: [{ id: 'first', agentId: 'a' }, { id: 'second', dependsOn: ['first'], agentId: 'b' }],
    agents: [{ id: 'a', name: 'A', prompt: 'A', allowedTools: ['anything'] }, { id: 'b', name: 'B', prompt: 'B' }],
    defaultAgent: { id: 'a', name: 'A', prompt: 'A', allowedTools: ['anything'] },
    limits: { maxWorkers: 1 },
  }, {
    execute: async (task, ctx) => {
      if (task.id === 'first') {
        ctx.writeMemory('shared', 'owned', 'from-a');
        await expect(ctx.callTool('anything')).rejects.toThrow(/No tool runner/);
        return { output: 'a-done' };
      }
      await expect(Promise.resolve().then(() => ctx.writeMemory('shared', 'owned', 'from-b'))).rejects.toThrow(/belongs to a/);
      return { output: 'b-done' };
    },
  });
  const summary = await runtime.start();
  expect(summary.status).toBe('done');
  expect(runtime.getState().tasks.find((task) => task.id === 'second')?.result).toBe('b-done');
});
