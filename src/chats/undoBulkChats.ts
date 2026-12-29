/** In-memory Undo for bulk chat archive, unarchive and move actions. */
import type { Conversation } from '../types';

export type UndoBulkKind = 'archive' | 'unarchive' | 'move';

export interface UndoBulkSnapshot {
  kind: UndoBulkKind;
  /** The previous value of each changed chat. */
  previous: Record<string, boolean | string | null>;
  count: number;
}

export interface UndoBulkApi {
  archive: (id: string, archived: boolean) => void;
  moveToProject: (id: string, projectId: string | null) => void;
}

type ChatLike = Pick<Conversation, 'id' | 'isArchived' | 'projectId' | 'isPrivate' | 'pinVerifier' | 'protectedBlob'>;

const isProtected = (chat: ChatLike | undefined): boolean => !!chat && (!!chat.isPrivate || !!chat.pinVerifier || !!chat.protectedBlob);

const UNDO_MS = 15000; // long enough to read the message and tap Undo
let pending: UndoBulkSnapshot | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Builds the snapshot for the chats a bulk action will change. Private or locked chats are not kept in memory. */
export function snapshotBulkChange(kind: UndoBulkKind, ids: string[], chats: ReadonlyArray<ChatLike>): UndoBulkSnapshot | null {
  const previous: Record<string, boolean | string | null> = {};
  let count = 0;
  for (const id of new Set(ids)) {
    const chat = chats.find((c) => c.id === id);
    if (!chat || isProtected(chat)) continue;
    if (kind === 'archive') {
      if (chat.isArchived) continue;
      previous[id] = false;
    } else if (kind === 'unarchive') {
      if (!chat.isArchived) continue;
      previous[id] = true;
    } else {
      previous[id] = chat.projectId ?? null;
    }
    count += 1;
  }
  return count ? { kind, previous, count } : null;
}

/** Applies the undo to the chats that still exist. Returns how many chats changed. */
export function undoBulkChange(snapshot: UndoBulkSnapshot, api: UndoBulkApi, check: { exists: (id: string) => boolean; isPrivate: (id: string) => boolean }): number {
  let changed = 0;
  for (const [id, value] of Object.entries(snapshot.previous)) {
    if (!check.exists(id) || check.isPrivate(id)) continue;
    if (snapshot.kind === 'archive' || snapshot.kind === 'unarchive') api.archive(id, value === true);
    else api.moveToProject(id, typeof value === 'string' ? value : null);
    changed += 1;
  }
  return changed;
}

export function bulkUndoLabel(kind: UndoBulkKind, count: number): string {
  const what = kind === 'archive' ? 'archived' : kind === 'unarchive' ? 'unarchived' : 'moved';
  return `${count} chat${count === 1 ? '' : 's'} ${what}`;
}

export const undoableBulk = (): UndoBulkSnapshot | null => pending;
export const subscribeBulkUndo = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Shows the Undo bar for a snapshot for a few seconds. */
export function offerBulkUndo(snapshot: UndoBulkSnapshot): void {
  if (timer) clearTimeout(timer);
  pending = snapshot;
  timer = setTimeout(() => { pending = null; timer = null; emit(); }, UNDO_MS);
  emit();
}

/** Undoes the pending bulk action. It returns false when nothing can be restored. */
export function undoBulkNow(): boolean {
  if (!pending) return false;
  const snapshot = pending;
  if (timer) clearTimeout(timer);
  pending = null;
  timer = null;
  const store = require('../stores/chatStore') as typeof import('../stores/chatStore');
  const api: UndoBulkApi = {
    archive: (id, archived) => store.useChatStore.getState().setConversationArchived(id, archived),
    moveToProject: (id, projectId) => store.useChatStore.getState().setConversationProject(id, projectId),
  };
  const chats = () => store.useChatStore.getState().conversations;
  const changed = undoBulkChange(snapshot, api, {
    exists: (id) => chats().some((c) => c.id === id),
    isPrivate: (id) => isProtected(chats().find((c) => c.id === id)),
  });
  emit();
  return changed > 0;
}
