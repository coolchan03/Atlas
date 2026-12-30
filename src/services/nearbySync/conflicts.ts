/**
 * Every nearby-sync conflict in one place, with a way to resolve each one. Two kinds exist:
 *
 * - Chats, projects and agents: when both devices changed the same item, sync keeps both. The losing copy gets an id ending
 *   in `-peer-<hash>` and a title or name ending in " (sync conflict)". The person can keep the original, use the copy
 *   instead, or keep both (the copy gets its plain name back).
 * - Whole stores that are replaced by the newer copy: the replaced copy is kept in conflictCopies.ts. The person can put it
 *   back or dismiss it.
 *
 * The transforms are pure so they can be tested without a device; the functions at the end apply them to the live stores.
 * PIN-protected and sealed items are never changed here.
 */
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { useAgentStore } from '../../stores/agentStore';
import { dismissConflictCopy, listConflictCopies, restoreConflictCopy } from './conflictCopies';
import { recordResolutionReceipt, type ResolutionReceipt } from './conflictReceipts';
import { recordResolutionMarkers } from './conflictResolutions';

const RESOLUTION_SYNC_KIND: Record<ConflictKind, 'conversations' | 'projects' | 'agents'> = {
  chat: 'conversations', project: 'projects', agent: 'agents',
};

export type ConflictKind = 'chat' | 'project' | 'agent';
/** Which version to keep: the original item, the forked copy, or both under their own names. */
export type ConflictChoice = 'original' | 'fork' | 'both';

export interface ItemConflict {
  kind: ConflictKind;
  /** The forked copy's id. */
  id: string;
  /** The original item's id: the fork id without its `-peer-<hash>` ending. */
  originalId: string;
  /** Title (chat) or name (project, agent) without the " (sync conflict)" ending. */
  label: string;
  /** True when the original item is still in the store. */
  hasOriginal: boolean;
  /** When the copy was last changed, when the store records it. */
  updatedAt?: string;
}

export interface StoreConflict {
  id: string;
  key: string;
  /** Plain name of the store, for example "Journal". */
  name: string;
  replacedAt: number;
}

/** What a chat, project or agent record shows: the fields these rules read. */
export interface ConflictItem {
  id: string;
  title?: string;
  name?: string;
  updatedAt?: string;
  pinVerifier?: string;
  protectedBlob?: string;
}

export const CONFLICT_SUFFIX = ' (sync conflict)';
const FORK_ID = /^(.+)-peer-[0-9a-f]{12}$/;

/** The original id behind a forked copy's id. Any ordinary id comes back unchanged. */
export const originalIdOf = (id: string): string => id.match(FORK_ID)?.[1] ?? id;

/** A title or name without the " (sync conflict)" ending. */
export const plainLabel = (text: string): string =>
  (text.endsWith(CONFLICT_SUFFIX) ? text.slice(0, -CONFLICT_SUFFIX.length) : text);

export const isProtectedItem = (item: ConflictItem): boolean => Boolean(item.pinVerifier || item.protectedBlob);

const labelField = (kind: ConflictKind): 'title' | 'name' => (kind === 'chat' ? 'title' : 'name');

/**
 * The forked copies in a list of chats, projects or agents. A copy is found by its fork id or by its conflict ending.
 * Protected items are skipped, so a sealed chat or project is never offered for editing.
 */
export function findItemConflicts<T extends ConflictItem>(items: T[], kind: ConflictKind): ItemConflict[] {
  const field = labelField(kind);
  const out: ItemConflict[] = [];
  for (const item of items) {
    if (isProtectedItem(item)) continue;
    const text = String(item[field] ?? 'Untitled');
    if (!FORK_ID.test(item.id) && !text.endsWith(CONFLICT_SUFFIX)) continue;
    const originalId = originalIdOf(item.id);
    out.push({
      kind, id: item.id, originalId, label: plainLabel(text),
      hasOriginal: items.some((other) => other.id === originalId && other.id !== item.id && !isProtectedItem(other)),
      ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
    });
  }
  return out;
}

/**
 * Resolves one forked copy in a list:
 * - original: the copy is removed; the original stays as it is.
 * - fork: the copy replaces the original (or is added when the original is gone) with its plain name and original id.
 * - both: the copy keeps its own id and gets its plain name back, plus " (copy)" or " (copy 2)" when that name is taken.
 * A resolved item gets a fresh updatedAt so the choice is what the next sync keeps. Unknown ids and protected items
 * come back unchanged.
 */
export function resolveConflictItems<T extends ConflictItem>(
  items: T[], kind: ConflictKind, edit: { forkId: string; choice: ConflictChoice; now?: number },
): { items: T[]; changed: boolean } {
  const { forkId, choice } = edit;
  const now = edit.now ?? Date.now();
  const fork = items.find((item) => item.id === forkId && !isProtectedItem(item));
  if (!fork) return { items, changed: false };
  const field = labelField(kind);
  const stamp = new Date(now).toISOString();
  // A resolved item is no longer a conflict, so its origin note is dropped.
  const stripOrigin = (item: T): T => {
    if (!('syncConflictOrigin' in (item as object))) return item;
    const { syncConflictOrigin: _origin, ...rest } = item as T & { syncConflictOrigin?: unknown };
    return rest as T;
  };

  if (choice === 'original') {
    return { items: items.filter((item) => item.id !== forkId), changed: true };
  }

  const base = plainLabel(String(fork[field] ?? 'Untitled'));
  const originalId = originalIdOf(fork.id);

  if (choice === 'fork') {
    const original = items.find((item) => item.id === originalId && item.id !== forkId);
    if (original && isProtectedItem(original)) return { items, changed: false };
    const clean = { ...stripOrigin(fork), id: originalId, [field]: base, updatedAt: stamp } as T;
    const out: T[] = [];
    for (const item of items) {
      if (item.id === forkId) {
        // Without an original the copy takes the fork's place; with one, the original's place below.
        if (!original) out.push(clean);
        continue;
      }
      if (original && item.id === originalId) { out.push(clean); continue; }
      out.push(item);
    }
    return { items: out, changed: true };
  }

  // Keep both: the copy needs a plain name and its own id that no other item uses, so it is no longer seen as a conflict.
  const taken = new Set(items.filter((item) => item.id !== forkId).map((item) => String(item[field] ?? '')));
  let next = base;
  if (taken.has(next)) {
    next = `${base} (copy)`;
    for (let n = 2; taken.has(next); n += 1) next = `${base} (copy ${n})`;
  }
  const usedIds = new Set(items.map((item) => item.id));
  let copyId = `${originalId}-copy`;
  for (let n = 2; usedIds.has(copyId) || copyId === forkId; n += 1) copyId = `${originalId}-copy-${n}`;
  return {
    items: items.map((item) => (item.id === forkId ? ({ ...stripOrigin(item), id: copyId, [field]: next, updatedAt: stamp } as T) : item)),
    changed: true,
  };
}

/** Plain names for the synced stores that can be replaced whole, so no raw storage key is ever shown. */
export const STORE_NAMES: Record<string, string> = {
  'local-llm-app-storage': 'App settings',
  'remote-servers': 'AI servers',
  'atlas-about-me': 'About me',
  'atlas-agent-storage': 'Agents',
  'atlas-answer-strictness': 'Answer checks',
  'atlas-approvals': 'Approvals',
  'atlas-ask-later': 'Ask later',
  'atlas-autofill': 'Address autofill',
  'atlas-book-pipeline': 'Book pipeline',
  'atlas-call-prefs': 'Call choices',
  'atlas-canvas-library': 'Widget library',
  'atlas-canvas-widget': 'Canvas widget',
  'atlas-capsules': 'Time capsules',
  'atlas-chat-prefs': 'Chat settings',
  'atlas-checklists': 'Checklists',
  'atlas-contacts': 'Contacts',
  'atlas-cpa-prep': 'Exam prep',
  'atlas-custom-helpers': 'Helpers',
  'atlas-custom-home-shortcuts-v1': 'Home shortcuts',
  'atlas-custom-widget': 'Home-screen widget',
  'atlas-daily-brief': 'Briefing settings',
  'atlas-draft-history': 'Draft versions',
  'atlas-exercises': 'Practice questions',
  'atlas-game-sheets': 'Game sheets',
  'atlas-github': 'GitHub repos',
  'atlas-jobs': 'Job applications',
  'atlas-job-preferences': 'Job preferences',
  'atlas-job-assistant': 'Job assistant',
  'atlas-journal': 'Journal',
  'atlas-journal-import': 'Imported journal',
  'atlas-knowledge-review-policy': 'Review settings',
  'atlas-language': 'Language course',
  'atlas-language-trips': 'Trip words',
  'atlas-learning': 'AI learning history',
  'atlas-literature-reviews': 'Literature reviews',
  'atlas-low-power': 'Low power settings',
  'atlas-maps': 'Maps',
  'atlas-memory-choice-v1': 'Memory choice',
  'atlas-nudges': 'Home cards',
  'atlas-official-docs': 'Official documents',
  'atlas-ontology': 'People, projects and places',
  'atlas-pins': 'Pinned answers',
  'atlas-practice': 'My practice',
  'atlas-letters': 'Kept letters',
  'atlas-chat-reading': 'Chat reading settings',
  'atlas-gallery-prefs': 'Gallery stars',
  'atlas-pressure-log': 'Pressure log',
  'atlas-recordings': 'Recordings',
  'atlas-resume-files': 'Resume files',
  'atlas-review-cards': 'Review cards',
  'atlas-roundtable': 'Roundtables',
  'atlas-saved-prompts': 'Prompt library',
  'atlas-schedule': 'Scheduled tasks',
  'atlas-site-grants': 'Site permissions',
  'atlas-skills': 'Skills',
  'atlas-study': 'Study settings',
  'atlas-study-plan': 'Study plan',
  'atlas-study-progress': 'Study progress',
  'atlas-survival-manual': 'Survival notes',
  'atlas-teams-storage': 'Teams',
  'atlas-test-suites': 'Test suites',
  'atlas-therapy-memory': 'Therapy notes',
  'atlas-topics': 'Learn a topic courses',
  'atlas-trails': 'Trails',
  'atlas-trips': 'Trips',
  'atlas-undo': 'Undo history',
  'atlas-vacation': 'Trip word lists',
  'atlas-vacation-pauses': 'Trip pauses',
  'atlas-voice-profiles': 'Cloned voices',
  'atlas-voice-reference-metadata-v1': 'Voice samples',
  'atlas-voice-settings': 'Voice settings',
  'atlas-widgets': 'Widget content',
  'atlas-work-plans': 'Work plans',
};

/** Plain name for a store key. An unknown key is cleaned up, never shown raw. */
export function storeName(key: string): string {
  const known = STORE_NAMES[key];
  if (known) return known;
  const base = key.replace(/^local-llm-/, '').replace(/^atlas-/, '').replace(/-storage$/, '').replace(/[-_]+/g, ' ').trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : key;
}

/** The forked copies in the live chat, project and agent stores. */
export function listItemConflicts(): ItemConflict[] {
  return [
    ...findItemConflicts(useChatStore.getState().conversations, 'chat'),
    ...findItemConflicts(useProjectStore.getState().projects, 'project'),
    ...findItemConflicts(useAgentStore.getState().agents, 'agent'),
  ];
}

/** Applies a choice to one forked copy in the live store. Returns true when the store changed. */
export function resolveItemConflict(kind: ConflictKind, forkId: string, edit: { choice: ConflictChoice; now?: number }): boolean {
  if (kind === 'chat') {
    const { conversations } = useChatStore.getState();
    const r = resolveConflictItems(conversations, 'chat', { forkId, ...edit });
    if (r.changed) useChatStore.setState({ conversations: r.items });
    return r.changed;
  }
  if (kind === 'project') {
    const { projects } = useProjectStore.getState();
    const r = resolveConflictItems(projects, 'project', { forkId, ...edit });
    if (r.changed) useProjectStore.setState({ projects: r.items });
    return r.changed;
  }
  const { agents } = useAgentStore.getState();
  const r = resolveConflictItems(agents, 'agent', { forkId, ...edit });
  if (r.changed) useAgentStore.setState({ agents: r.items });
  return r.changed;
}

/** Resolves every forked copy with the same choice. Returns how many conflicts were settled. */
export function resolveAllItemConflicts(choice: ConflictChoice, edit: { now?: number } = {}): number {
  let changed = 0;
  for (const conflict of listItemConflicts()) {
    if (resolveItemConflict(conflict.kind, conflict.id, { choice, now: edit.now })) changed += 1;
  }
  return changed;
}

/** Puts every kept store copy back, one after another. Returns how many were put back. */
export async function restoreAllStoreConflicts(): Promise<number> {
  let changed = 0;
  for (const conflict of await listStoreConflicts()) {
    if (await restoreStoreConflict(conflict.id)) changed += 1;
  }
  return changed;
}

/** Drops every kept store copy without putting it back. Returns how many were dismissed. */
export async function dismissAllStoreConflicts(): Promise<number> {
  let changed = 0;
  for (const conflict of await listStoreConflicts()) {
    if (await dismissStoreConflict(conflict.id)) changed += 1;
  }
  return changed;
}

/** The kept copies of stores that sync replaced on this device, newest first. */
export async function listStoreConflicts(): Promise<StoreConflict[]> {
  const copies = await listConflictCopies();
  return copies.map((c) => ({ id: c.id, key: c.key, name: storeName(c.key), replacedAt: c.replacedAt }));
}

/** Puts a kept store copy back. The copy it replaces is kept in turn, so this can be switched back. */
export const restoreStoreConflict = (id: string): Promise<boolean> => restoreConflictCopy(id);

/** Drops a kept store copy without putting it back. */
export const dismissStoreConflict = (id: string): Promise<boolean> => dismissConflictCopy(id);

/** A resolution that also saves a short history receipt when the state actually changed. */
export interface RecordedResolution {
  changed: boolean;
  receipt?: ResolutionReceipt;
}

/** A bulk resolution that also saves one receipt with the number of conflicts settled. */
export interface RecordedBulkResolution {
  changed: number;
  receipt?: ResolutionReceipt;
}

/** Applies one item choice, marks the settled item for sync, and records a receipt when a store changed. */
export async function resolveItemConflictRecorded(kind: ConflictKind, forkId: string, edit: { choice: ConflictChoice; now?: number }): Promise<RecordedResolution> {
  const now = edit.now ?? Date.now();
  const conflict = listItemConflicts().find((c) => c.kind === kind && c.id === forkId);
  const changed = resolveItemConflict(kind, forkId, { ...edit, now });
  if (!changed) return { changed: false };
  const originalId = conflict?.originalId ?? originalIdOf(forkId);
  await recordResolutionMarkers([{ kind: RESOLUTION_SYNC_KIND[kind], id: originalId, at: now }]);
  const receipt = await recordResolutionReceipt({ kind, targetId: forkId, label: conflict?.label ?? forkId, choice: edit.choice, now });
  return { changed: true, receipt };
}

/** Settles every forked conflict with one choice, marks the settled items for sync, and records one bulk receipt. */
export async function resolveAllItemConflictsRecorded(choice: ConflictChoice, edit: { now?: number } = {}): Promise<RecordedBulkResolution> {
  const now = edit.now ?? Date.now();
  const conflicts = listItemConflicts();
  const changed = resolveAllItemConflicts(choice, { ...edit, now });
  if (!changed) return { changed: 0 };
  const remaining = new Set(listItemConflicts().map((c) => `${c.kind}:${c.id}`));
  const settled = conflicts.filter((c) => !remaining.has(`${c.kind}:${c.id}`));
  await recordResolutionMarkers(settled.map((conflict) => ({ kind: RESOLUTION_SYNC_KIND[conflict.kind], id: conflict.originalId, at: now })));
  const receipt = await recordResolutionReceipt({ kind: 'multiple', targetId: 'item-conflicts', label: 'sync conflicts', choice, count: changed, now });
  return { changed, receipt };
}

/** Puts a kept store copy back and records a receipt. */
export async function restoreStoreConflictRecorded(id: string): Promise<RecordedResolution> {
  const before = (await listStoreConflicts()).find((c) => c.id === id);
  const changed = await restoreStoreConflict(id);
  if (!changed) return { changed: false };
  const receipt = await recordResolutionReceipt({ kind: 'store', targetId: id, label: before?.name ?? 'store', choice: 'restore' });
  return { changed: true, receipt };
}

/** Drops a kept store copy and records a receipt. */
export async function dismissStoreConflictRecorded(id: string): Promise<RecordedResolution> {
  const before = (await listStoreConflicts()).find((c) => c.id === id);
  const changed = await dismissStoreConflict(id);
  if (!changed) return { changed: false };
  const receipt = await recordResolutionReceipt({ kind: 'store', targetId: id, label: before?.name ?? 'store', choice: 'dismiss' });
  return { changed: true, receipt };
}

/** Puts every kept store copy back and records one bulk receipt. */
export async function restoreAllStoreConflictsRecorded(): Promise<RecordedBulkResolution> {
  const changed = await restoreAllStoreConflicts();
  if (!changed) return { changed: 0 };
  const receipt = await recordResolutionReceipt({ kind: 'store', targetId: 'store-conflicts', label: 'replaced stores', choice: 'restore', count: changed });
  return { changed, receipt };
}

/** Drops every kept store copy and records one bulk receipt. */
export async function dismissAllStoreConflictsRecorded(): Promise<RecordedBulkResolution> {
  const changed = await dismissAllStoreConflicts();
  if (!changed) return { changed: 0 };
  const receipt = await recordResolutionReceipt({ kind: 'store', targetId: 'store-conflicts', label: 'replaced stores', choice: 'dismiss', count: changed });
  return { changed, receipt };
}
