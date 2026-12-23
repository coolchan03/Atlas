/**
 * Reviewable agent memory (audit AG14). Every remembered fact has provenance, an owner agent, a scope, optional
 * retention, an approval flag and a sync flag. The old plain string list (agent.memories) still works: facts saved
 * before this file existed are shown as records with unknown provenance. Functions here return a patch for
 * useAgentStore.updateAgent so nothing else in the app needs to know the record shape.
 */
import { generateId } from '../utils/generateId';

export type MemoryProvenance = 'user' | 'tool' | 'import' | 'lesson' | 'unknown';

export interface AgentMemoryRecord {
  id: string;
  /** The agent that owns this fact. Another agent can never read it. */
  agentId: string;
  text: string;
  provenance: MemoryProvenance;
  /** Where it came from (chat, tool name, imported file, and so on). */
  source?: string;
  createdAt: string;
  updatedAt: string;
  /** Days to keep the fact; expired facts are left out of prompts until reviewed. */
  retentionDays?: number;
  /** False = waiting for the person to approve it; only approved facts are sent to the model. */
  approved: boolean;
  /** True = allowed in the optional encrypted sync export. Protected facts are never exported. */
  sync: boolean;
  /** Never exported outside this device. */
  protected?: boolean;
}

export interface AgentMemoryFields {
  id: string;
  memories?: string[];
  memoryRecords?: AgentMemoryRecord[];
}

export interface MemoryPatch {
  memories: string[];
  memoryRecords: AgentMemoryRecord[];
}

export interface NewMemoryInput {
  text: string;
  provenance?: MemoryProvenance;
  source?: string;
  retentionDays?: number;
  approved?: boolean;
  sync?: boolean;
  protected?: boolean;
}

export interface MemoryReviewItem extends AgentMemoryRecord {
  expired: boolean;
  provenanceLabel: string;
  retentionLabel: string;
  sharedExternally: boolean;
}

const MAX_MEMORY_CHARS = 2000;
const PROVENANCE_LABEL: Record<MemoryProvenance, string> = {
  user: 'Told by you', tool: 'Saved by a tool', import: 'Imported', lesson: 'From a lesson', unknown: 'Saved earlier (source unknown)',
};

function iso(value: number | string | undefined): string {
  if (typeof value === 'string') return value;
  return new Date(value ?? Date.now()).toISOString();
}

/** Trim and collapse a fact; empty or oversized text is rejected. */
export function cleanMemoryText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_MEMORY_CHARS);
}

/** Comparison key for duplicate checks: ignore case and punctuation spacing. */
export function memoryKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function textId(agentId: string, key: string): string {
  let h = 5381;
  const source = `${agentId}:${key}`;
  for (let i = 0; i < source.length; i++) h = (h * 33 + source.charCodeAt(i)) % 4294967296;
  return `mem-${h.toString(36)}`;
}

function legacyRecord(agentId: string, text: string, index: number): AgentMemoryRecord {
  const at = new Date(0).toISOString();
  return {
    id: `${textId(agentId, memoryKey(text))}-${index}`,
    agentId, text, provenance: 'unknown', createdAt: at, updatedAt: at, approved: true, sync: false,
  };
}

/** Normal records for an agent: stored records plus plain facts that have no record yet. */
export function memoryRecordsFor(agent: AgentMemoryFields | null | undefined): AgentMemoryRecord[] {
  if (!agent) return [];
  const records: AgentMemoryRecord[] = [];
  const seen = new Set<string>();
  for (const record of agent.memoryRecords ?? []) {
    if (!record || record.agentId !== agent.id) continue;
    const text = cleanMemoryText(record.text);
    const key = memoryKey(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    records.push({ ...record, text });
  }
  (agent.memories ?? []).forEach((raw, index) => {
    const text = cleanMemoryText(typeof raw === 'string' ? raw : '');
    const key = memoryKey(text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    records.push(legacyRecord(agent.id, text, index));
  });
  return records;
}

/** True when a record is past its retention period. */
export function memoryExpired(record: AgentMemoryRecord, now: number = Date.now()): boolean {
  if (!record.retentionDays || record.retentionDays <= 0) return false;
  const started = Date.parse(record.updatedAt || record.createdAt);
  if (!Number.isFinite(started)) return false;
  return started + record.retentionDays * 24 * 60 * 60 * 1000 < now;
}

/** Text list kept in sync with the records, so older code that reads agent.memories still works. */
export function patchFromRecords(records: AgentMemoryRecord[]): MemoryPatch {
  return { memories: records.map((r) => r.text), memoryRecords: records };
}

/** The facts a prompt may use: approved, not expired, in text order. */
export function approvedMemoriesFor(agent: AgentMemoryFields | null | undefined, now: number = Date.now()): string[] {
  return memoryRecordsFor(agent).filter((r) => r.approved && !memoryExpired(r, now)).map((r) => r.text);
}

/** Add a fact. Returns null when it is empty or already exists (including duplicate text in another case). */
export function addAgentMemory(agent: AgentMemoryFields, input: NewMemoryInput, now: number = Date.now()): MemoryPatch | null {
  const text = cleanMemoryText(input.text);
  const key = memoryKey(text);
  if (!key) return null;
  const records = memoryRecordsFor(agent);
  if (records.some((r) => memoryKey(r.text) === key)) return null;
  const at = iso(now);
  const record: AgentMemoryRecord = {
    id: generateId(), agentId: agent.id, text,
    provenance: input.provenance ?? 'user', source: input.source,
    createdAt: at, updatedAt: at, retentionDays: input.retentionDays,
    approved: input.approved !== false, sync: input.sync !== false, protected: input.protected,
  };
  return patchFromRecords([...records, record]);
}

/** Edit a fact's text or flags. The owner agent never changes. Pass now in changes to test expiry timestamps. */
export function editAgentMemory(agent: AgentMemoryFields, id: string, changes: Partial<Pick<AgentMemoryRecord, 'text' | 'provenance' | 'source' | 'retentionDays' | 'approved' | 'sync' | 'protected'>> & { now?: number }): MemoryPatch | null {
  const { now, ...fields } = changes;
  const records = memoryRecordsFor(agent);
  const index = records.findIndex((r) => r.id === id);
  if (index < 0) return null;
  const next = { ...records[index], ...fields, updatedAt: iso(now) };
  if (typeof fields.text === 'string') {
    next.text = cleanMemoryText(fields.text);
    if (!next.text) return null;
  }
  const duplicate = records.some((r, i) => i !== index && memoryKey(r.text) === memoryKey(next.text));
  if (duplicate) return null;
  const copy = [...records];
  copy[index] = next;
  return patchFromRecords(copy);
}

/** Delete one fact by record id. */
export function deleteAgentMemory(agent: AgentMemoryFields, id: string): MemoryPatch | null {
  const records = memoryRecordsFor(agent);
  if (!records.some((r) => r.id === id)) return null;
  return patchFromRecords(records.filter((r) => r.id !== id));
}

/** Remove duplicate facts (same words, different case or spacing), keeping the first record. */
export function dedupeAgentMemories(agent: AgentMemoryFields): MemoryPatch {
  const records = memoryRecordsFor(agent);
  const seen = new Set<string>();
  const kept: AgentMemoryRecord[] = [];
  for (const record of records) {
    const key = memoryKey(record.text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(record);
  }
  return patchFromRecords(kept);
}

/** Drop facts past their retention period. Returns the patch and what was removed. */
export function expireAgentMemories(agent: AgentMemoryFields, now: number = Date.now()): { patch: MemoryPatch; removed: AgentMemoryRecord[] } {
  const records = memoryRecordsFor(agent);
  const removed = records.filter((r) => memoryExpired(r, now));
  return { patch: patchFromRecords(records.filter((r) => !memoryExpired(r, now))), removed };
}

/** All facts for review, with plain labels and expiry state. */
export function reviewAgentMemories(agent: AgentMemoryFields | null | undefined, now: number = Date.now()): MemoryReviewItem[] {
  return memoryRecordsFor(agent).map((record) => ({
    ...record,
    expired: memoryExpired(record, now),
    provenanceLabel: PROVENANCE_LABEL[record.provenance] ?? PROVENANCE_LABEL.unknown,
    retentionLabel: record.retentionDays ? `${record.retentionDays} days` : 'Kept until you delete it',
    sharedExternally: record.sync && !record.protected && record.approved,
  }));
}

export interface MemorySyncExport {
  version: 1;
  agentId: string;
  exportedAt: string;
  /** Sync must travel over an encrypted channel (paired-device encrypted nearby sync or an encrypted backup). */
  encryptedChannelRequired: true;
  records: Array<Pick<AgentMemoryRecord, 'id' | 'agentId' | 'text' | 'provenance' | 'source' | 'createdAt' | 'updatedAt'>>;
}

/** Export approved, non-protected facts that opted in to sync. Protected facts and other agents' facts are never included. */
export function exportMemoriesForSync(agent: AgentMemoryFields, now: number = Date.now()): MemorySyncExport {
  const records = memoryRecordsFor(agent)
    .filter((r) => r.sync && !r.protected && r.approved && !memoryExpired(r, now))
    .map(({ id, agentId, text, provenance, source, createdAt, updatedAt }) => ({ id, agentId, text, provenance, source, createdAt, updatedAt }));
  return { version: 1, agentId: agent.id, exportedAt: iso(now), encryptedChannelRequired: true, records };
}

/** Merge synced facts for the same agent; facts owned by another agent are rejected. */
export function mergeSyncedMemories(agent: AgentMemoryFields, incoming: Array<Partial<AgentMemoryRecord> & { text?: string }>, now: number = Date.now()): MemoryPatch {
  const records = memoryRecordsFor(agent);
  const seen = new Set(records.map((r) => memoryKey(r.text)));
  const at = iso(now);
  for (const item of incoming) {
    if (item.agentId && item.agentId !== agent.id) continue;
    const text = cleanMemoryText(typeof item.text === 'string' ? item.text : '');
    const key = memoryKey(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    records.push({
      id: item.id || generateId(), agentId: agent.id, text,
      provenance: item.provenance ?? 'import', source: item.source ?? 'sync',
      createdAt: item.createdAt ?? at, updatedAt: item.updatedAt ?? at,
      retentionDays: item.retentionDays, approved: item.approved !== false, sync: item.sync !== false,
      protected: item.protected,
    });
  }
  return patchFromRecords(records);
}
