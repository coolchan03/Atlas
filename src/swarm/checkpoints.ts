/** Checkpoint storage and validation. Storage is injectable so tests and the app can use memory or AsyncStorage. */
import { SwarmConfigError } from './errors';
import { scrubSwarmValue } from './redact';
import { validateTaskGraph } from './taskGraph';
import type { SwarmCheckpoint, SwarmCheckpointStorage } from './types';

export const SWARM_CHECKPOINT_SCHEMA = 'atlas.swarm.checkpoint.v1';

/** In-memory checkpoint storage used by the monitor and tests. */
export class MemoryCheckpointStorage implements SwarmCheckpointStorage {
  readonly data = new Map<string, string>();
  async save(key: string, value: string): Promise<void> { this.data.set(key, value); }
  async load(key: string): Promise<string | null> { return this.data.get(key) ?? null; }
  async remove(key: string): Promise<void> { this.data.delete(key); }
}

/** Throws a plain config error when a stored checkpoint is malformed. */
export function assertSwarmCheckpoint(value: unknown): SwarmCheckpoint {
  if (!value || typeof value !== 'object') throw new SwarmConfigError('This checkpoint is not an object.');
  const checkpoint = value as Partial<SwarmCheckpoint>;
  if (checkpoint.schema !== SWARM_CHECKPOINT_SCHEMA) throw new SwarmConfigError('This checkpoint has an unsupported format.');
  if (typeof checkpoint.runId !== 'string' || !checkpoint.runId.trim()) throw new SwarmConfigError('This checkpoint has no run id.');
  if (!checkpoint.config || !Array.isArray(checkpoint.config.tasks)) throw new SwarmConfigError('This checkpoint has no task configuration.');
  validateTaskGraph(checkpoint.config.tasks);
  if (!Array.isArray(checkpoint.tasks) || !Array.isArray(checkpoint.agents) || !Array.isArray(checkpoint.blackboard)) {
    throw new SwarmConfigError('This checkpoint is missing its saved state.');
  }
  if (!checkpoint.budgetUsed || typeof checkpoint.budgetUsed !== 'object') throw new SwarmConfigError('This checkpoint has no budget state.');
  return checkpoint as SwarmCheckpoint;
}

export function parseSwarmCheckpoint(raw: string): SwarmCheckpoint {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new SwarmConfigError('This checkpoint is not valid JSON.'); }
  return assertSwarmCheckpoint(parsed);
}

/** Copies a checkpoint with secrets removed before it is written anywhere. */
export function serializableCheckpoint(checkpoint: SwarmCheckpoint): SwarmCheckpoint {
  return scrubSwarmValue(checkpoint) as SwarmCheckpoint;
}

export async function loadSwarmCheckpoint(storage: SwarmCheckpointStorage, key: string): Promise<SwarmCheckpoint | null> {
  const raw = await storage.load(key);
  if (raw === null || raw === undefined) return null;
  return parseSwarmCheckpoint(raw);
}
