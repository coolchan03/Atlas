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

/**
 * Default retention for unsent text: seven days (longer than one day, so a phone restart or a weekend
 * away does not lose a draft). The value can be changed from Settings code with setDraftRetentionDays
 * (1 to 30 days); drafts stay keyed by chat, so a draft never appears in another chat.
 */
export const DEFAULT_DRAFT_RETENTION_DAYS = 7;
export const MAX_DRAFT_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
let retentionDays = DEFAULT_DRAFT_RETENTION_DAYS;
export const DRAFT_MAX_AGE_MS = DEFAULT_DRAFT_RETENTION_DAYS * DAY_MS;

/** Sets how many days an unsent draft is kept (whole days, clamped to 1..30). Returns the value in use. */
export function setDraftRetentionDays(days: number): number {
  retentionDays = Math.min(MAX_DRAFT_RETENTION_DAYS, Math.max(1, Math.round(Number.isFinite(days) ? days : DEFAULT_DRAFT_RETENTION_DAYS)));
  return retentionDays;
}
export function getDraftRetentionDays(): number { return retentionDays; }
export function draftMaxAgeMs(): number { return retentionDays * DAY_MS; }
/** Test helper: back to the seven-day default. */
export function resetDraftRetentionForTests(): void { retentionDays = DEFAULT_DRAFT_RETENTION_DAYS; }

export type DraftRecoveryDecision =
  | { action: 'restore'; text: string }
  | { action: 'discard'; reason: 'empty' | 'expired' }
  | { action: 'none' };

/** Restore only into the chat the draft came from, only while it is fresh, and only when it has text. */
export function decideDraftRecovery(saved: SavedDraft | null, currentChatId: string, now: number): DraftRecoveryDecision {
  if (!saved) return { action: 'none' };
  if (!saved.text.trim()) return { action: 'discard', reason: 'empty' };
  if (saved.chatId !== currentChatId) return { action: 'none' };
  if (now - saved.savedAt > draftMaxAgeMs()) return { action: 'discard', reason: 'expired' };
  return { action: 'restore', text: saved.text };
}
