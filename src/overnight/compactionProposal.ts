/**
 * Overnight chat selection. An overnight run only suggests which chats to compact; the list is kept until the person approves
 * some or all of it. Nothing in a chat changes before that approval. The rules for what may be compacted live in
 * services/compactionRules.ts; this file asks them and keeps the list.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { contextCompactionService, pendingMessages } from '../services/contextCompaction';
import { compactionDecision, type CompactionFacts } from '../services/compactionRules';
import { isSessionOnlyChat } from '../services/tools/chatPrivacy';

/** A chat is suggested once this many of its messages are not yet covered by a summary. */
export const SUGGEST_AFTER_PENDING = 12;

export interface ChatCandidate { id: string; pending: number; facts: CompactionFacts }

/** The chats worth compacting: enough messages no summary covers, and the rules allow compacting them without a yes. Pure. */
export function suggestChats(candidates: ChatCandidate[]): string[] {
  return candidates
    .filter((c) => c.pending >= SUGGEST_AFTER_PENDING && compactionDecision(c.facts, false).allowed)
    .map((c) => c.id);
}

interface ProposalState { chatIds: string[] | null; setChatIds: (ids: string[] | null) => void }

/** The suggested list waiting for approval. Null when there is none. Saved, so it is still there after a restart. */
export const useCompactionProposal = create<ProposalState>()(persist(
  (set) => ({ chatIds: null, setChatIds: (ids) => set({ chatIds: ids }) }),
  { name: 'overnight-compaction-proposal', storage: createJSONStorage(() => AsyncStorage) },
));

/** Remove orphaned and session-only IDs from proposals saved by older app versions. */
export function pruneCompactionProposal(): void {
  const stores = [useChatStore, useProjectStore, useCompactionProposal] as const;
  if (stores.some((store) => store.persist?.hasHydrated?.() === false)) return;
  const conversations = useChatStore.getState().conversations;
  const current = useCompactionProposal.getState().chatIds ?? [];
  const safe = current.filter((id) => conversations.some((chat) => chat.id === id) && !isSessionOnlyChat(id));
  if (safe.length !== current.length) useCompactionProposal.getState().setChatIds(safe.length ? safe : null);
}

const pruneAfterHydration = () => pruneCompactionProposal();
useChatStore.persist?.onFinishHydration?.(pruneAfterHydration);
useProjectStore.persist?.onFinishHydration?.(pruneAfterHydration);
useCompactionProposal.persist?.onFinishHydration?.(pruneAfterHydration);
pruneAfterHydration();

/** Works out the suggestion from the saved chats and stores it for approval. Returns how many chats are suggested. */
export function proposeCompactions(): number {
  const candidates: ChatCandidate[] = useChatStore.getState().conversations.filter((c) => !isSessionOnlyChat(c.id)).map((c) => ({
    id: c.id,
    pending: pendingMessages(c).length,
    facts: contextCompactionService.factsFor(c.id),
  }));
  const ids = suggestChats(candidates);
  useCompactionProposal.getState().setChatIds(ids.length ? ids : null);
  return ids.length;
}

export function dismissCompactions(): void {
  useCompactionProposal.getState().setChatIds(null);
}

/** Compacts the approved chats, one after another. Only chats on the stored suggestion are touched. Returns how many were compacted. */
export async function approveCompactions(approvedIds: string[]): Promise<number> {
  const proposed = useCompactionProposal.getState().chatIds ?? [];
  const approved = approvedIds.filter((id) => proposed.includes(id) && !isSessionOnlyChat(id));
  dismissCompactions();
  let compacted = 0;
  for (const id of approved) {
    if (await contextCompactionService.compactNow(id, 6)) compacted += 1;
  }
  return compacted;
}
