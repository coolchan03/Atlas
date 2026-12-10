/**
 * Session recovery for an unsent message: when the app is closed or the chat is left with text still in the box, the draft is kept
 * for a day and restored into the same chat. This decides whether a saved draft should be restored now. Pure, so it is tested
 * without a device.
 */

export interface SavedDraft {
  chatId: string;
  text: string;
  savedAt: number;
}

export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type DraftRecoveryDecision =
  | { action: 'restore'; text: string }
  | { action: 'discard'; reason: 'empty' | 'expired' }
  | { action: 'none' };

/** Restore only into the chat the draft came from, only while it is fresh, and only when it has text. */
export function decideDraftRecovery(saved: SavedDraft | null, currentChatId: string, now: number): DraftRecoveryDecision {
  if (!saved) return { action: 'none' };
  if (!saved.text.trim()) return { action: 'discard', reason: 'empty' };
  if (saved.chatId !== currentChatId) return { action: 'none' };
  if (now - saved.savedAt > DRAFT_MAX_AGE_MS) return { action: 'discard', reason: 'expired' };
  return { action: 'restore', text: saved.text };
}
