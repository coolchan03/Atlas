import { sha256 } from 'js-sha256';
import type { Conversation, Project } from '../../types';
import type { SyncConflictOrigin } from '../../types/syncConflict';
import type { Agent } from '../../stores/agentStore';
import type { ProjectBackupFile } from '../../atlasTools/projectBackupFiles';
import type { Tombstones } from './tombstones';
import type { AgentMemorySyncMap } from './memorySync';
import { mergePractice } from './businessMerge';
import { validateResolutions, type ResolutionLedger } from './conflictResolutions';

/** Copy-on-conflict synchronization. Remote data is never allowed to erase a local edit. */
export interface SyncSnapshot {
  version: 1;
  sourceId: string;
  /** When the sending phone built this snapshot (ms). Older phones leave it out. */
  at?: number;
  projects: Project[];
  conversations: Conversation[];
  agents: Agent[];
  /** Opted-in agent memory (AG14). Agent records above carry no memory; only these approved, non-protected facts travel. */
  agentMemory?: AgentMemorySyncMap;
  files?: ProjectBackupFile[];
  deleted?: Tombstones;
  /** Settings, the language course, study, maps, notes, recordings and more (stores.ts). */
  stores?: Record<string, { value: string; changedAt: number }>;
  /** Recordings whose audio this phone has, so the other phone sends only what is missing. */
  audio?: string[];
  /** Ids of the cloned-voice samples this phone holds. */
  voiceRefs?: string[];
  /** Keys of the project documents this phone has (projectDocs.ts), so the other phone sends only the missing ones, of any size. */
  docs?: string[];
  /** API keys (remote AI servers, web search), from the keychain (secrets.ts). */
  secrets?: Record<string, { key: string; changedAt: number }>;
  /** Settled conflict choices (item id to time), so a paired phone accepts the chosen version without a new fork. */
  resolved?: ResolutionLedger;
  // Transport encrypts the whole message between paired devices; no model weights or lock PINs.
}

/** Ciphertext sealed with the item's own PIN, so it opens on any phone (never this phone's Keystore). */
const PORTABLE = 'atlasbackup:v1:';
const portableLocked = (item: { pinVerifier?: string; protectedBlob?: string }) =>
  Boolean(item.pinVerifier && typeof item.protectedBlob === 'string' && item.protectedBlob.startsWith(PORTABLE));

/**
 * A locked chat or project from the other phone, sealed with its PIN: added when this phone
 * does not have it, and replacing this phone's copy when newer, unless it is open right now.
 * Returns true when it was handled (protected), false for an ordinary item.
 */
function mergeLocked<T extends RecordItem & { pinVerifier?: string; protectedBlob?: string; isPrivate?: boolean }>(
  output: T[], incoming: T, isOpen: (id: string) => boolean,
): 'added' | 'updated' | 'skipped' | false {
  if (!isProtected(incoming)) return false;
  if (!portableLocked(incoming) || incoming.isPrivate) return 'skipped';
  const index = output.findIndex((v) => v.id === incoming.id);
  if (index < 0) { output.push(incoming); return 'added'; }
  const current = output[index];
  if (!isProtected(current) || isOpen(current.id) || validTime(incoming.updatedAt) <= validTime(current.updatedAt)) return 'skipped';
  output[index] = incoming;
  return 'updated';
}
export interface MergeResult<T> { items: T[]; added: number; updated: number; conflicts: number }
type RecordItem = { id: string; updatedAt: string };
const validTime = (date: string) => Number.isFinite(Date.parse(date)) ? Date.parse(date) : 0;
const stable = (data: unknown): string => JSON.stringify(data);
/**
 * A record without the note saying which device a conflict copy came from. Each device writes its own note on the same
 * copy, so comparing or hashing with it made every sync fork the copy again.
 */
const withoutOrigin = (item: unknown): unknown => {
  const { syncConflictOrigin: _origin, ...rest } = item as Record<string, unknown>;
  return rest;
};
const conflictId = (id: string, item: unknown) => `${id  }-peer-${  sha256(stable(withoutOrigin(item))).slice(0, 12)}`;
function safeRecord(item: RecordItem): boolean {
  return item !== null && typeof item === 'object' &&
    /^[\w.-]{1,160}$/.test(item.id) && typeof item.updatedAt === 'string';
}
const isProtected = (item: { pinVerifier?: string; protectedBlob?: string; isPrivate?: boolean }) =>
  Boolean(item.pinVerifier || item.protectedBlob || item.isPrivate);

/** A prefix is safe: it includes the old messages and appends new ones. */
function messagesArePrefix(a: Conversation, b: Conversation): boolean {
  if (a.messages.length > b.messages.length) return false;
  return a.messages.every((msg, index) => stable(msg) === stable(b.messages[index]));
}
/** Labels for the two devices, so a kept conflict copy says which phone it came from. */
export interface ConflictOriginOption { localDevice?: string; remoteDevice?: string; at?: number }

function conflictOriginField(side: 'local' | 'remote', origin?: ConflictOriginOption): { syncConflictOrigin?: SyncConflictOrigin } {
  if (!origin) return {};
  const device = side === 'local' ? origin.localDevice : origin.remoteDevice;
  const otherDevice = side === 'local' ? origin.remoteDevice : origin.localDevice;
  if (!device && !otherDevice) return {};
  return { syncConflictOrigin: { side, ...(device ? { device } : {}), ...(otherDevice ? { otherDevice } : {}), recordedAt: origin.at ?? Date.now() } };
}
interface PreserveInput<T> { candidate: T; suffix: string; side: 'local' | 'remote'; origin?: ConflictOriginOption }
function preserveConflict<T extends RecordItem>(items: T[], input: PreserveInput<T>): boolean {
  const { candidate, suffix, side, origin } = input;
  const id = conflictId(candidate.id, candidate);
  if (items.some(item => item.id === id)) return false;
  const fork = { ...candidate, id, ...conflictOriginField(side, origin), ...('title' in candidate
    ? { title: `${String((candidate as { title: string }).title)  } (sync conflict)` }
    : 'name' in candidate ? { name: String((candidate as { name: string }).name) + suffix } : {}) };
  items.push(fork as T);
  return true;
}
/** Extra merge settings: who may see an open item (locked chats stay untouched), and the device labels for conflict copies. */
export interface MergeOptions { isOpen?: (id: string) => boolean; origin?: ConflictOriginOption }
type MergeOptionInput = ((id: string) => boolean) | MergeOptions | undefined;
function readMergeOptions(input: MergeOptionInput): MergeOptions {
  return typeof input === 'function' ? { isOpen: input } : (input ?? {});
}
/**
 * The same chat made twice on two phones (different ids, same title): when one has only the other's messages plus more,
 * it is the same chat and the longer one is kept, not both. Returns the index of the local twin, or -1.
 */
function chatTwin(output: Conversation[], incoming: Conversation): number {
  // A shared title or two empty transcripts does not establish common identity.
  if (!incoming.messages.length) return -1;
  return output.findIndex(v => !isProtected(v) && v.id !== incoming.id && v.title === incoming.title &&
    v.createdAt === incoming.createdAt && v.messages.length > 0 &&
    v.messages[0].id === incoming.messages[0].id &&
    (messagesArePrefix(v, incoming) || messagesArePrefix(incoming, v)));
}
/** Same name and the same content apart from id and times: one thing that was created on both phones. */
function sameApartFromId(a: object, b: object): boolean {
  const strip = ({ id: _id, updatedAt: _u, createdAt: _c, ...rest }: any) => stable(rest);
  return strip(a) === strip(b);
}
/**
 * Same record apart from when it was made or last changed. Built-in folders carry the time each phone was installed, so a
 * folder nobody edited differs between two phones only by those times: that is not an edit, and must not fork a conflict copy.
 */
function sameApartFromTimes(a: object, b: object): boolean {
  const strip = ({ updatedAt: _u, createdAt: _c, syncConflictOrigin: _o, ...rest }: any) => stable(rest);
  return strip(a) === strip(b);
}
export function mergeConversations(local: Conversation[], remote: Conversation[], options?: MergeOptionInput): MergeResult<Conversation> {
  const { isOpen = () => true, origin } = readMergeOptions(options);
  const output = [...local];
  let added = 0, updated = 0, conflicts = 0;
  for (const incoming of remote) {
    if (!safeRecord(incoming) || !Array.isArray(incoming.messages)) continue;
    const locked = mergeLocked(output, incoming, isOpen);
    if (locked) { added += Number(locked === 'added'); updated += Number(locked === 'updated'); continue; }
    const index = output.findIndex(v => v.id === incoming.id);
    if (index < 0) {
      const twin = chatTwin(output, incoming);
      if (twin < 0) { output.push(incoming); added++; continue; }
      // Same chat made on both phones: keep the longer one under this phone's id.
      if (incoming.messages.length > output[twin].messages.length) { output[twin] = { ...incoming, id: output[twin].id }; updated++; }
      continue;
    }
    const current = output[index];
    if (isProtected(current)) continue;
    if (stable(current) === stable(incoming)) continue;
    // Same chat apart from when it was created or last touched (for example opened on the other phone): not an edit, so no phantom conflict copy.
    if (sameApartFromTimes(current, incoming)) continue;
    // If either side only appended, take the superset. Otherwise fork the losing
    // side, including when a newer edit deleted an earlier message.
    if (messagesArePrefix(current, incoming) && current.messages.length < incoming.messages.length) {
      output[index] = { ...incoming, isArchived: incoming.isArchived ?? current.isArchived };
      updated++; continue;
    }
    if (messagesArePrefix(incoming, current) && current.messages.length > incoming.messages.length) {
      if (validTime(incoming.updatedAt) > validTime(current.updatedAt)) {
        if (preserveConflict(output, { candidate: current, suffix: ' (sync conflict)', side: 'local', origin })) conflicts++;
        output[index] = incoming;
        updated++;
      }
      continue;
    }
    const remoteWins = validTime(incoming.updatedAt) > validTime(current.updatedAt) ||
      (validTime(incoming.updatedAt) === validTime(current.updatedAt) && stable(incoming) > stable(current));
    if (remoteWins) {
      if (preserveConflict(output, { candidate: current, suffix: ' (sync conflict)', side: 'local', origin })) conflicts++;
      output[index] = incoming;
      updated++;
    } else if (preserveConflict(output, { candidate: incoming, suffix: ' (sync conflict)', side: 'remote', origin })) conflicts++;
  }
  return { items: output, added, updated, conflicts };
}
/**
 * A business project's clients, deadlines and time are merged one by one, so work added on both devices stays in one project
 * and does not fork a conflict copy. True when this device's records changed.
 */
function mergePracticeRecords<T extends RecordItem & { practiceWorkspace?: object }>(output: T[], index: number, incoming: T): boolean {
  const mine = output[index];
  if (!mine.practiceWorkspace || !incoming.practiceWorkspace) return false;
  const theirsNewer = validTime(incoming.updatedAt) > validTime(mine.updatedAt);
  const merged = theirsNewer ? mergePractice(incoming.practiceWorkspace, mine.practiceWorkspace) : mergePractice(mine.practiceWorkspace, incoming.practiceWorkspace);
  if (stable(merged) === stable(mine.practiceWorkspace)) return false;
  output[index] = { ...mine, practiceWorkspace: merged };
  return true;
}
function mergeNamed<T extends RecordItem & { name: string; pinVerifier?: string; protectedBlob?: string; practiceWorkspace?: object }>(
  local: T[], remote: T[], options?: MergeOptionInput,
): MergeResult<T> {
  const { isOpen = () => true, origin } = readMergeOptions(options);
  const output = [...local];
  let added = 0, updated = 0, conflicts = 0;
  for (const record of remote) {
    if (!safeRecord(record) || !record.name) continue;
    const incoming = { ...record };
    const locked = mergeLocked(output, incoming, isOpen);
    if (locked) { added += Number(locked === 'added'); updated += Number(locked === 'updated'); continue; }
    const index = output.findIndex(item => item.id === incoming.id);
    if (index < 0) {
      if (!output.some(item => !isProtected(item) && item.name === incoming.name && sameApartFromId(item, incoming))) { output.push(incoming); added++; }
      continue;
    }
    if (isProtected(output[index])) continue;
    if (mergePracticeRecords(output, index, incoming)) updated++;
    const existing = output[index];
    if (existing.practiceWorkspace && incoming.practiceWorkspace) incoming.practiceWorkspace = existing.practiceWorkspace;
    if (stable(existing) === stable(incoming) || sameApartFromTimes(existing, incoming)) continue;
    const remoteWins = validTime(incoming.updatedAt) > validTime(existing.updatedAt) ||
      (validTime(incoming.updatedAt) === validTime(existing.updatedAt) && stable(incoming) > stable(existing));
    if (remoteWins) {
      if (preserveConflict(output, { candidate: existing, suffix: ' (sync conflict)', side: 'local', origin })) conflicts++;
      output[index] = incoming; updated++;
    } else if (preserveConflict(output, { candidate: incoming, suffix: ' (sync conflict)', side: 'remote', origin })) conflicts++;
  }
  return { items: output, added, updated, conflicts };
}
export const mergeProjects = (local: Project[], remote: Project[], options?: MergeOptionInput): MergeResult<Project> =>
  mergeNamed(local, remote, options);
/** Agent records sync their settings only: memory travels through `agentMemory`, and a local agent keeps its own memory. */
function keepLocalAgentMemory(local: Agent[], incoming: Agent): Agent {
  const mine = local.find((agent) => agent.id === incoming.id);
  const { memories: _memories, memoryRecords: _memoryRecords, ...settings } = incoming;
  return {
    ...settings,
    ...(mine?.memories !== undefined ? { memories: mine.memories } : {}),
    ...(mine?.memoryRecords !== undefined ? { memoryRecords: mine.memoryRecords } : {}),
  };
}
export const mergeAgents = (local: Agent[], remote: Agent[], origin?: ConflictOriginOption): MergeResult<Agent> =>
  mergeNamed(local, remote.map((agent) => keepLocalAgentMemory(local, agent)), origin ? { origin } : undefined);

export function validateSnapshot(value: unknown): SyncSnapshot {
  const obj = value as Partial<SyncSnapshot> | null;
  if (obj && typeof obj.version === 'number' && obj.version > 1) {
    throw new Error('The other device runs a newer version of Atlantis. Update this device, then sync again.');
  }
  if (!obj || obj.version !== 1 || typeof obj.sourceId !== 'string' ||
      !/^[a-zA-Z0-9_-]{8,128}$/.test(obj.sourceId) ||
      !Array.isArray(obj.projects) || !Array.isArray(obj.conversations) || !Array.isArray(obj.agents) ||
      obj.projects.length > 1000 || obj.conversations.length > 20000 || obj.agents.length > 1000) {
    throw new Error('Unsupported or damaged Atlantis sync payload.');
  }
  if (obj.resolved !== undefined) return { ...obj, resolved: validateResolutions(obj.resolved) } as SyncSnapshot;
  return obj as SyncSnapshot;
}

let lastSentAt = 0;
/** Called as this phone builds a snapshot: remembers when, and returns the time to put in it. */
export const markSent = (): number => (lastSentAt = Date.now());
/** Edits are ordered by each device's clock, so a wrong clock picks the wrong "newer" side. Says so when it is far off. */
export const clockSkewNote = (remoteAt: unknown, now = Date.now()): string | undefined => {
  if (typeof remoteAt !== 'number' || !Number.isFinite(remoteAt)) return undefined;
  const minutes = Math.round((remoteAt - now) / 60_000);
  if (Math.abs(minutes) < 5) return undefined;
  return `The other device's clock is ${Math.abs(minutes)} minutes ${minutes > 0 ? 'ahead of' : 'behind'} this one. Set both clocks to automatic time so the right edit is treated as newer.`;
};
/**
 * The time both phones show for the same sync: the later of this phone's last send and the other phone's. Each phone has
 * seen both times once the exchange is done, so both choose the same one. An older phone that sends none falls back to now.
 */
export const sharedSyncTime = (remoteAt: unknown): string => {
  const theirs = typeof remoteAt === 'number' && Number.isFinite(remoteAt) && remoteAt <= Date.now() + 60_000 ? remoteAt : 0;
  const at = Math.max(lastSentAt, theirs);
  return new Date(at || Date.now()).toISOString();
};
