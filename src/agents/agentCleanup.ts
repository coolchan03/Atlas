/**
 * Finds and removes duplicate agents, in the active list and in the archived list ("previous agents").
 * Two agents are duplicates when their name (ignoring a sync conflict suffix), description, system prompt,
 * skills and tool list match. The kept copy gets the facts from the others; chats move to it in the store
 * action. Sync conflict copies that differ from every other agent are left for the Sync conflicts screen.
 * Pure, so the store persist merge and the cleanup button use the same rules.
 */
import type { Agent } from './agentTypes';
import { memoryKey, memoryRecordsFor, patchFromRecords, type AgentMemoryRecord } from './agentMemory';

export interface AgentCleanupSummary {
  changed: boolean;
  /** Active duplicate ids that are removed (their facts move to `mergedInto[id]`). */
  duplicateActiveIds: string[];
  /** Archived ids that are removed because an active or archived copy already exists. */
  removedArchivedIds: string[];
  /** Removed agent id to kept agent id. Includes archived copies. */
  mergedInto: Record<string, string>;
  /** Sync conflict forks that differ from the rest and need the person's choice. */
  unresolvedConflicts: string[];
}

export interface AgentCleanupPlan {
  agents: Agent[];
  archivedAgents: Record<string, Agent>;
  summary: AgentCleanupSummary;
}

const CONFLICT_SUFFIX = /\s*\(sync conflict\)\s*$/i;
const PEER_ID = /-peer-[a-z0-9]+$/i;

const norm = (value: string | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** True for a copy made by nearby sync when two devices changed the same agent. Pure. */
export function isConflictFork(agent: Agent): boolean {
  return CONFLICT_SUFFIX.test(agent.name ?? '') || PEER_ID.test(agent.id ?? '');
}

function baseName(agent: Agent): string {
  return norm((agent.name ?? '').replace(CONFLICT_SUFFIX, ''));
}

/** Every behavior and display setting that must match before two copies count as the same agent. Pure. */
function settingsKey(agent: Agent): string {
  return JSON.stringify({
    temperature: agent.temperature ?? null, topP: agent.topP ?? null, maxTokens: agent.maxTokens ?? null,
    repeatPenalty: agent.repeatPenalty ?? null, contextLength: agent.contextLength ?? null,
    modelId: agent.modelId ?? '', voiceProfileId: agent.voiceProfileId ?? '', projectId: agent.projectId ?? '',
    hidden: agent.hidden === true, consultable: agent.consultable !== false, kind: agent.kind ?? '',
    portraitId: agent.portraitId ?? '', portraitUri: agent.portraitUri ?? '', portraitStyle: agent.portraitStyle ?? '',
    palProfile: agent.palProfile ?? null,
  });
}

/** Identity of an agent's content and settings, ignoring a sync conflict suffix on the name. Pure. */
export function agentFingerprint(agent: Agent): string {
  const skills = [...(agent.skills ?? [])].map((s) => s.trim().toLowerCase()).sort().join(',');
  const tools = Array.isArray(agent.enabledTools) ? [...agent.enabledTools].map((t) => t.trim().toLowerCase()).sort().join(',') : '*';
  return [baseName(agent), norm(agent.description), norm(agent.systemPrompt), skills, tools, settingsKey(agent)].join('\n');
}

function timeOf(value: string | undefined): number {
  const parsed = Date.parse(value ?? '');
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

/** Keeps a real agent before a sync fork, then the oldest one, then the id in order. Pure. */
function preferKeeper(a: Agent, b: Agent): Agent {
  const forkA = isConflictFork(a) ? 1 : 0;
  const forkB = isConflictFork(b) ? 1 : 0;
  if (forkA !== forkB) return forkA < forkB ? a : b;
  const timeA = timeOf(a.createdAt);
  const timeB = timeOf(b.createdAt);
  if (timeA !== timeB) return timeA < timeB ? a : b;
  return a.id.localeCompare(b.id) <= 0 ? a : b;
}

function laterDate(a: string | undefined, b: string | undefined): string {
  const timeA = timeOf(a);
  const timeB = timeOf(b);
  if (timeA === Number.MAX_SAFE_INTEGER) return b ?? a ?? new Date(0).toISOString();
  if (timeB === Number.MAX_SAFE_INTEGER) return a ?? b ?? new Date(0).toISOString();
  return timeA >= timeB ? (a ?? '') : (b ?? '');
}

function mergeLessons(kept: string | undefined, extra: string | undefined): string | undefined {
  if (!extra || !extra.trim()) return kept;
  if (!kept || !kept.trim()) return extra;
  const seen = new Set(kept.split('\n').map((line) => norm(line)).filter(Boolean));
  const add = extra.split('\n').filter((line) => line.trim() && !seen.has(norm(line)));
  return add.length ? `${kept.trimEnd()}\n${add.join('\n')}` : kept;
}

function mergeMemories(keeper: Agent, duplicate: Agent): AgentMemoryRecord[] {
  const kept = memoryRecordsFor(keeper);
  const seen = new Set(kept.map((record) => memoryKey(record.text)));
  const merged = [...kept];
  for (const record of memoryRecordsFor(duplicate)) {
    const key = memoryKey(record.text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...record, agentId: keeper.id });
  }
  return merged;
}

/** Combines two copies into one: facts, lessons and favorite flag, never newer data lost. Pure. */
export function mergeAgentCopies(keeper: Agent, duplicate: Agent): Agent {
  const records = mergeMemories(keeper, duplicate);
  const patch = patchFromRecords(records);
  return {
    ...keeper,
    ...patch,
    favorite: keeper.favorite || duplicate.favorite,
    lessons: mergeLessons(keeper.lessons, duplicate.lessons),
    updatedAt: laterDate(keeper.updatedAt, duplicate.updatedAt),
  };
}

interface Working {
  active: Agent[];
  archived: Record<string, Agent>;
  summary: AgentCleanupSummary;
}

function absorb(working: Working, request: { keeperId: string; duplicate: Agent; from: 'active' | 'archived' }): void {
  const index = working.active.findIndex((agent) => agent.id === request.keeperId);
  if (index < 0) return;
  working.active[index] = mergeAgentCopies(working.active[index], request.duplicate);
  working.summary.mergedInto[request.duplicate.id] = request.keeperId;
  if (request.from === 'active') working.summary.duplicateActiveIds.push(request.duplicate.id);
  else working.summary.removedArchivedIds.push(request.duplicate.id);
}

function dedupeActive(working: Working): void {
  const byId = new Map<string, Agent>();
  for (const agent of working.active) {
    const existing = byId.get(agent.id);
    if (!existing) { byId.set(agent.id, agent); continue; }
    // Two entries with the same id: keep one and merge the facts. No chat needs to move.
    const keeper = preferKeeper(existing, agent);
    byId.set(agent.id, mergeAgentCopies(keeper, keeper === existing ? agent : existing));
    working.summary.changed = true;
  }
  working.active = Array.from(byId.values());
}

function dedupeActiveByContent(working: Working): void {
  const groups = new Map<string, Agent[]>();
  for (const agent of working.active) {
    const key = agentFingerprint(agent);
    const list = groups.get(key);
    if (list) list.push(agent);
    else groups.set(key, [agent]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keeper = group.reduce((best, agent) => preferKeeper(best, agent));
    for (const agent of group) {
      if (agent.id !== keeper.id) absorb(working, { keeperId: keeper.id, duplicate: agent, from: 'active' });
    }
  }
  const removed = new Set(working.summary.duplicateActiveIds);
  working.active = working.active.filter((agent) => !removed.has(agent.id));
}

function archivedEntries(archivedAgents: Record<string, Agent>): Array<{ key: string; agent: Agent }> {
  return Object.entries(archivedAgents ?? {})
    .filter(([, agent]) => !!agent && typeof agent.id === 'string')
    .map(([key, agent]) => ({ key, agent: { ...agent, id: agent.id || key } }));
}

function activeKeeperForArchived(working: Working, agent: Agent, byFingerprint: Map<string, string>): string | undefined {
  const sameId = working.active.find((item) => item.id === agent.id);
  if (sameId) return sameId.id;
  return byFingerprint.get(agentFingerprint(agent));
}

function keepArchivedGroup(working: Working, group: Array<{ key: string; agent: Agent }>): { key: string; agent: Agent } {
  let keeper = group[0];
  for (const entry of group.slice(1)) {
    if (preferKeeper(entry.agent, keeper.agent) === entry.agent) keeper = entry;
  }
  let merged = keeper.agent;
  for (const entry of group) {
    if (entry.key === keeper.key) continue;
    merged = mergeAgentCopies(merged, entry.agent);
    working.summary.mergedInto[entry.agent.id] = keeper.agent.id;
    working.summary.removedArchivedIds.push(entry.agent.id);
  }
  return { key: keeper.key, agent: merged };
}

function dedupeArchived(working: Working, archivedAgents: Record<string, Agent>): void {
  const activeByFingerprint = new Map<string, string>();
  for (const agent of working.active) {
    const key = agentFingerprint(agent);
    if (!activeByFingerprint.has(key)) activeByFingerprint.set(key, agent.id);
  }
  const remaining: Array<{ key: string; agent: Agent }> = [];
  for (const entry of archivedEntries(archivedAgents)) {
    const keeperId = activeKeeperForArchived(working, entry.agent, activeByFingerprint);
    if (keeperId) {
      absorb(working, { keeperId, duplicate: entry.agent, from: 'archived' });
      continue;
    }
    remaining.push(entry);
  }
  const groups = new Map<string, Array<{ key: string; agent: Agent }>>();
  for (const entry of remaining) {
    const key = agentFingerprint(entry.agent);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  const kept: Record<string, Agent> = {};
  for (const group of groups.values()) {
    const winner = keepArchivedGroup(working, group);
    kept[winner.key] = winner.agent;
  }
  working.archived = kept;
}

function unresolvedForks(working: Working): string[] {
  const absorbed = new Set(Object.keys(working.summary.mergedInto));
  return working.active.filter((agent) => isConflictFork(agent) && !absorbed.has(agent.id)).map((agent) => agent.id);
}

/** Plans and applies every safe duplicate cleanup. The input objects are not changed. Pure. */
export function findAgentCleanupPlan(agents: Agent[], archivedAgents: Record<string, Agent>): AgentCleanupPlan {
  const working: Working = {
    active: agents.map((agent) => ({ ...agent })),
    archived: { ...(archivedAgents ?? {}) },
    summary: { changed: false, duplicateActiveIds: [], removedArchivedIds: [], mergedInto: {}, unresolvedConflicts: [] },
  };
  dedupeActive(working);
  dedupeActiveByContent(working);
  dedupeArchived(working, archivedAgents ?? {});
  working.summary.unresolvedConflicts = unresolvedForks(working);
  working.summary.changed = working.summary.changed || working.summary.duplicateActiveIds.length > 0 || working.summary.removedArchivedIds.length > 0;
  return { agents: working.active, archivedAgents: working.archived, summary: working.summary };
}
