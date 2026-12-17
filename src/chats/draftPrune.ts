/**
 * Unsent text kept for chats that are not saved. Builds before December 16, 2026 also kept the typed text of private
 * (incognito) chats in the plain draft store. Private chats are never saved, so their drafts were never opened again, never
 * expired and stayed on the phone. Once both the saved chats and the drafts have loaded, a draft whose chat is not saved
 * (a private chat, or a chat that was deleted) is removed. The draft of a new chat that has no id yet is kept.
 */
import { useChatStore } from '../stores/chatStore';
import { NEW_CHAT_DRAFT, useChatDrafts } from './draftStore';

/** The draft keys that belong to no saved chat. Pure. */
export function orphanDraftKeys(drafts: Record<string, string>, savedChatIds: ReadonlySet<string>): string[] {
  return Object.keys(drafts).filter((key) => key !== NEW_CHAT_DRAFT && !savedChatIds.has(key));
}

const loaded = (store: { persist?: { hasHydrated?: () => boolean } }): boolean => store.persist?.hasHydrated?.() !== false;

/** Removes drafts that belong to no saved chat. Does nothing until both stores have loaded their saved copies. */
export function pruneOrphanDrafts(): void {
  if (!loaded(useChatStore) || !loaded(useChatDrafts)) return;
  const saved = new Set(useChatStore.getState().conversations.filter((c) => !c.isPrivate).map((c) => c.id));
  const { drafts, savedAt } = useChatDrafts.getState();
  const orphans = orphanDraftKeys(drafts, saved);
  if (!orphans.length) return;
  const keep = <T>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([key]) => !orphans.includes(key)));
  useChatDrafts.setState({ drafts: keep(drafts), savedAt: keep(savedAt) });
}

/** Runs the clean-up once both stores have loaded, at launch. Returns the way to stop listening. */
export function startDraftPrune(): () => void {
  const stops = [useChatStore.persist?.onFinishHydration?.(pruneOrphanDrafts), useChatDrafts.persist?.onFinishHydration?.(pruneOrphanDrafts)];
  pruneOrphanDrafts();
  return () => stops.forEach((stop) => stop?.());
}
