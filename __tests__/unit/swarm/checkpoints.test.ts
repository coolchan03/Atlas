import {
  MemoryCheckpointStorage, SWARM_CHECKPOINT_SCHEMA, assertSwarmCheckpoint, loadSwarmCheckpoint, parseSwarmCheckpoint,
  serializableCheckpoint,
} from '../../../src/swarm/checkpoints';
import { SwarmConfigError } from '../../../src/swarm/errors';
import { SwarmRuntime } from '../../../src/swarm/swarmRuntime';
import type { SwarmCheckpoint } from '../../../src/swarm/types';

const baseCheckpoint = (): SwarmCheckpoint => {
  const runtime = new SwarmRuntime(
    { runId: 'cp-1', tasks: [{ id: 'a', prompt: 'first' }] },
    { execute: async () => ({ output: 'ok' }) },
    { now: () => 1000 },
  );
  return {
    schema: SWARM_CHECKPOINT_SCHEMA, runId: 'cp-1', savedAt: 1000, status: 'running', paused: false,
    config: runtime.getState().config, agents: runtime.getState().agents, tasks: runtime.getState().tasks,
    blackboard: [], budgetUsed: { tokens: 0, costUsd: 0, toolCalls: 0, wallMs: 0 }, logs: [], counters: { agent: 0, log: 0, event: 0 },
  };
};

it('saves and loads checkpoints through injectable storage', async () => {
  const storage = new MemoryCheckpointStorage();
  const checkpoint = baseCheckpoint();
  await storage.save('key', JSON.stringify(checkpoint));
  await expect(loadSwarmCheckpoint(storage, 'key')).resolves.toMatchObject({ runId: 'cp-1', schema: SWARM_CHECKPOINT_SCHEMA });
  await expect(loadSwarmCheckpoint(storage, 'missing')).resolves.toBeNull();
  await storage.remove?.('key');
  await expect(loadSwarmCheckpoint(storage, 'key')).resolves.toBeNull();
});

it('rejects malformed checkpoints and scrubs secrets from saved copies', () => {
  expect(() => parseSwarmCheckpoint('{bad')).toThrow(/not valid JSON/);
  expect(() => parseSwarmCheckpoint(JSON.stringify({ schema: 'other' }))).toThrow(/unsupported format/);
  expect(() => assertSwarmCheckpoint(null)).toThrow(SwarmConfigError);
  const checkpoint = baseCheckpoint();
  checkpoint.logs = [{ seq: 1, at: 1, level: 'info', message: 'token=abc12345' }];
  checkpoint.blackboard = [{ namespace: 'shared', key: 'data', value: { password: 'secret-value', note: 'ok' }, ownerId: 'default', taskId: 'a', provenance: { agentId: 'default', taskId: 'a', at: 1 }, updatedAt: 1 }];
  const clean = serializableCheckpoint(checkpoint);
  const text = JSON.stringify(clean);
  expect(text).not.toContain('abc12345');
  expect(text).not.toContain('secret-value');
  expect(clean.config.budget.tokens).toBeGreaterThan(0);
  expect(text).toContain('"tokens"');
});
