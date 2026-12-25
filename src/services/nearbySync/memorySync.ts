/**
 * Agent memory in offline sync (audit AG14). Only approved, unused, sync-enabled facts that are not protected
 * travel, inside the already encrypted paired-device sync message. Memory travels in its own snapshot field
 * (`agentMemory`); agent records are stripped of memory in the agent list, so protected or unapproved facts
 * cannot leak through an agent record. An entry merges only into the local agent with the same id, and incoming
 * records cannot set protection, retention or approval flags.
 */
import {
  exportMemoriesForSync, memoryRecordsFor, mergeSyncedMemories,
  type AgentMemoryFields, type AgentMemoryRecord, type MemoryProvenance, type MemorySyncExport,
} from '../../agents/agentMemory';

export const MAX_SYNC_MEMORY_AGENTS = 200;
export const MAX_SYNC_MEMORY_RECORDS_PER_AGENT = 100;
export const MAX_SYNC_MEMORY_RECORDS = 1000;
export const MAX_SYNC_MEMORY_TEXT = 2000;
const MAX_SOURCE_CHARS = 200;
const MAX_ID_CHARS = 160;
const AGENT_ID = /^[\w.-]{1,160}$/;
const PROVENANCE: readonly MemoryProvenance[] = ['user', 'tool', 'import', 'lesson', 'unknown'];

/** One record as it travels: no protection, approval, sync or retention fields are exported. */
export type SyncedMemoryRecord = MemorySyncExport['records'][number];
/** All opted-in memory entries from one phone, keyed by the agent that owns each entry. */
export type AgentMemorySyncMap = Record<string, MemorySyncExport>;

function shortText(value: unknown, limit: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : undefined;
}

function isoOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : fallback;
}

function cleanProvenance(value: unknown): MemoryProvenance {
  return PROVENANCE.includes(value as MemoryProvenance) ? (value as MemoryProvenance) : 'import';
}

/** Valid id of the agent that owns an entry or a record. */
export const isMemoryAgentId = (value: unknown): value is string =>
  typeof value === 'string' && AGENT_ID.test(value);

/** Approved, non-protected, sync-enabled and unexpired facts for each agent, keyed by owner id. */
export function localAgentMemorySync(agents: AgentMemoryFields[], now: number = Date.now()): AgentMemorySyncMap {
  const out: AgentMemorySyncMap = {};
  let agentsKept = 0;
  let recordsKept = 0;
  for (const agent of agents) {
    if (agentsKept >= MAX_SYNC_MEMORY_AGENTS || recordsKept >= MAX_SYNC_MEMORY_RECORDS) break;
    if (!agent || !isMemoryAgentId(agent.id)) continue;
    const exported = exportMemoriesForSync(agent, now);
    const room = Math.min(MAX_SYNC_MEMORY_RECORDS_PER_AGENT, MAX_SYNC_MEMORY_RECORDS - recordsKept);
    const records = exported.records.filter((record) => typeof record.text === 'string' && record.text.trim()).slice(0, room);
    if (records.length === 0) continue;
    out[agent.id] = {
      version: 1, agentId: agent.id, exportedAt: exported.exportedAt, encryptedChannelRequired: true,
      records: records.map((record) => ({
        id: record.id, agentId: agent.id, text: record.text.slice(0, MAX_SYNC_MEMORY_TEXT),
        provenance: cleanProvenance(record.provenance),
        ...(shortText(record.source, MAX_SOURCE_CHARS) ? { source: shortText(record.source, MAX_SOURCE_CHARS) } : {}),
        createdAt: isoOr(record.createdAt, exported.exportedAt), updatedAt: isoOr(record.updatedAt, exported.exportedAt),
      })),
    };
    agentsKept += 1;
    recordsKept += records.length;
  }
  return out;
}

/** Cleans one incoming record for its owner. Another agent's record, or bad text, gives null. */
function cleanIncomingRecord(raw: unknown, ownerId: string, nowIso: string): SyncedMemoryRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.agentId === 'string' && record.agentId !== ownerId) return null;
  if (typeof record.text !== 'string') return null;
  const text = record.text.replace(/\s+/g, ' ').trim().slice(0, MAX_SYNC_MEMORY_TEXT);
  if (!text) return null;
  const source = shortText(record.source, MAX_SOURCE_CHARS);
  return {
    id: shortText(record.id, MAX_ID_CHARS) ?? '',
    agentId: ownerId, text, provenance: cleanProvenance(record.provenance),
    ...(source ? { source } : {}),
    createdAt: isoOr(record.createdAt, nowIso), updatedAt: isoOr(record.updatedAt, nowIso),
  };
}

/**
 * Reads the `agentMemory` field of a sync snapshot. Malformed entries, entries for another id than their key
 * and records that name another agent are dropped; caps keep the payload bounded. Only the exported fields are
 * kept, so an incoming record can never arrive protected, unapproved, expired or with another owner.
 */
export function parseAgentMemorySync(raw: unknown, now: number = Date.now()): AgentMemorySyncMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const nowIso = new Date(now).toISOString();
  const out: AgentMemorySyncMap = {};
  let agentsKept = 0;
  let recordsKept = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (agentsKept >= MAX_SYNC_MEMORY_AGENTS || recordsKept >= MAX_SYNC_MEMORY_RECORDS) break;
    if (!isMemoryAgentId(key) || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    if (entry.version !== 1 || entry.agentId !== key || !Array.isArray(entry.records)) continue;
    const records: SyncedMemoryRecord[] = [];
    for (const item of entry.records) {
      if (records.length >= MAX_SYNC_MEMORY_RECORDS_PER_AGENT || recordsKept + records.length >= MAX_SYNC_MEMORY_RECORDS) break;
      const clean = cleanIncomingRecord(item, key, nowIso);
      if (clean) records.push(clean);
    }
    if (records.length === 0) continue;
    out[key] = {
      version: 1, agentId: key, exportedAt: isoOr(entry.exportedAt, nowIso), encryptedChannelRequired: true, records,
    };
    agentsKept += 1;
    recordsKept += records.length;
  }
  return out;
}

export interface AgentMemoryMergeResult<T extends AgentMemoryFields> {
  agents: T[];
  changedAgents: string[];
  mergedRecords: number;
}

/**
 * Merges incoming memory into the matching local agents only, through `mergeSyncedMemories`. Unknown agent ids
 * are ignored, local records (including protected ones) are never overwritten or removed, and agents without a
 * new fact keep the same object.
 */
export function mergeAgentMemorySync<T extends AgentMemoryFields>(agents: T[], raw: unknown, now: number = Date.now()): AgentMemoryMergeResult<T> {
  const incoming = parseAgentMemorySync(raw, now);
  const changedAgents: string[] = [];
  let mergedRecords = 0;
  const next = agents.map((agent) => {
    const entry = agent && isMemoryAgentId(agent.id) ? incoming[agent.id] : undefined;
    if (!entry) return agent;
    const existing = memoryRecordsFor(agent);
    const ids = new Set(existing.map((record) => record.id));
    const records = entry.records.map((record) => (record.id && ids.has(record.id) ? { ...record, id: '' } : record));
    const patch = mergeSyncedMemories(agent, records, now);
    const added = patch.memoryRecords.length - existing.length;
    if (added <= 0) return agent;
    mergedRecords += added;
    changedAgents.push(agent.id);
    return { ...agent, ...patch };
  });
  return { agents: next, changedAgents, mergedRecords };
}

export interface AgentWithMemoryFields {
  memories?: string[];
  memoryRecords?: AgentMemoryRecord[];
}

/** Agent records sent to the other phone carry no memory: only `agentMemory` carries the opted-in facts. */
export function stripAgentMemories<T extends AgentWithMemoryFields>(agents: T[]): T[] {
  return agents.map((agent) => {
    if (agent.memories === undefined && agent.memoryRecords === undefined) return agent;
    const { memories: _memories, memoryRecords: _memoryRecords, ...rest } = agent;
    return rest as unknown as T;
  });
}
