/**
 * Drafts the AI prepares for the person to send. Nothing is sent from here: the Approvals screen opens the share sheet
 * when the person taps Approve, so sending is always their own act.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../../utils/uniqueId';

export interface ApprovalItem { id: string; title: string; body: string; createdAt: number }

const MAX_ITEMS = 50;

interface ApprovalState {
  items: ApprovalItem[];
  add: (title: string, body: string) => string;
  remove: (id: string) => void;
}

export const useApprovalQueue = create<ApprovalState>()(persist((set) => ({
  items: [],
  add: (title, body) => {
    const id = localUniqueId('approval');
    set((s) => ({ items: [{ id, title, body, createdAt: Date.now() }, ...s.items].slice(0, MAX_ITEMS) }));
    return id;
  },
  remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}), {
  name: 'atlas-approvals',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ items: s.items }),
}));

/** The queue_for_approval tool: keeps a draft for the person to approve, and says so to the model. */
export function queueForApproval(args: Record<string, unknown>): string {
  const title = String(args.title ?? '').trim().slice(0, 80);
  const body = String(args.body ?? '').trim();
  if (!title || !body) return 'Give the draft a title and its text.';
  useApprovalQueue.getState().add(title, body);
  return `Saved "${title}" in Approvals for the person to read and send. Nothing was sent.`;
}
