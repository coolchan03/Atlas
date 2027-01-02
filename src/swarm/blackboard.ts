/** Shared swarm memory: namespaced entries with an owner and provenance, safe to checkpoint. */
import { SwarmMemoryError } from './errors';
import type { SwarmMemoryEntry, SwarmMemoryProvenance } from './types';

const NAMESPACE = /^[A-Za-z0-9_.:-]+$/;
const MAX_NAMESPACE = 80;
const MAX_KEY = 120;

function checkIdentity(value: string, max: number, label: string): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean || clean.length > max || !NAMESPACE.test(clean)) throw new SwarmMemoryError(`Invalid memory ${label}. Use letters, digits, dot, colon, dash or underscore.`);
  return clean;
}

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  try { return JSON.parse(JSON.stringify(value)) as T; } catch { return value; }
}

export interface SwarmMemoryWriteInput {
  namespace: string;
  key: string;
  value: unknown;
  ownerId: string;
  taskId: string;
  agentId: string;
  at: number;
}

export class SwarmBlackboard {
  private entries = new Map<string, SwarmMemoryEntry>();

  private static id(namespace: string, key: string): string {
    return `${namespace}::${key}`;
  }

  write(input: SwarmMemoryWriteInput): SwarmMemoryEntry {
    const namespace = checkIdentity(input.namespace, MAX_NAMESPACE, 'namespace');
    const key = checkIdentity(input.key, MAX_KEY, 'key');
    const ownerId = checkIdentity(input.ownerId, MAX_KEY, 'owner');
    const taskId = checkIdentity(input.taskId, MAX_KEY, 'task id');
    const agentId = checkIdentity(input.agentId, MAX_KEY, 'agent id');
    const id = SwarmBlackboard.id(namespace, key);
    const existing = this.entries.get(id);
    if (existing && existing.ownerId !== ownerId) {
      throw new SwarmMemoryError(`Memory "${namespace}/${key}" belongs to ${existing.ownerId} and cannot be overwritten by ${ownerId}.`);
    }
    const provenance: SwarmMemoryProvenance = { agentId, taskId, at: input.at };
    const entry: SwarmMemoryEntry = {
      namespace, key, value: cloneValue(input.value), ownerId, taskId,
      provenance, updatedAt: input.at,
    };
    this.entries.set(id, entry);
    return { ...entry, value: cloneValue(entry.value), provenance: { ...entry.provenance } };
  }

  read(namespace: string, key: string): SwarmMemoryEntry | undefined {
    const entry = this.entries.get(SwarmBlackboard.id(namespace, key));
    return entry ? { ...entry, value: cloneValue(entry.value), provenance: { ...entry.provenance } } : undefined;
  }

  list(namespace?: string): SwarmMemoryEntry[] {
    return [...this.entries.values()]
      .filter((entry) => namespace === undefined || entry.namespace === namespace)
      .map((entry) => ({ ...entry, value: cloneValue(entry.value), provenance: { ...entry.provenance } }));
  }

  namespaces(): string[] {
    return [...new Set([...this.entries.values()].map((entry) => entry.namespace))].sort();
  }

  /** Restores entries from a checkpoint. Each entry keeps its owner and provenance. */
  restore(entries: readonly SwarmMemoryEntry[]): void {
    this.entries = new Map();
    for (const entry of entries) {
      if (!entry || typeof entry.namespace !== 'string' || typeof entry.key !== 'string') continue;
      const namespace = checkIdentity(entry.namespace, MAX_NAMESPACE, 'namespace');
      const key = checkIdentity(entry.key, MAX_KEY, 'key');
      const ownerId = checkIdentity(entry.ownerId, MAX_KEY, 'owner');
      const taskId = checkIdentity(entry.taskId, MAX_KEY, 'task id');
      const agentId = checkIdentity(entry.provenance?.agentId ?? entry.ownerId, MAX_KEY, 'agent id');
      const at = Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0;
      this.entries.set(SwarmBlackboard.id(namespace, key), {
        namespace, key, value: cloneValue(entry.value), ownerId, taskId,
        provenance: { agentId, taskId, at },
        updatedAt: at,
      });
    }
  }

  clear(): void { this.entries.clear(); }
  get size(): number { return this.entries.size; }
}
