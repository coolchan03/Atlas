/**
 * Sharing a copy through the system share sheet. Cancelling is not a failure and needs no error message; a real
 * failure must be shown to the person instead of being swallowed.
 */
import { Share } from 'react-native';

export interface ShareOutcome {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

const CANCEL_WORDS = /\b(cancel(?:led|ed)?|dismiss(?:ed)?|abort(?:ed)?|did not share|not shared|user closed)\b/i;

/** True when a rejected share call was the person closing the share sheet, not a broken share. */
export function isShareCancellation(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === 'object') {
    const value = error as { code?: unknown; message?: unknown; name?: unknown };
    if (/cancel|abort|dismiss/i.test(String(value.code ?? ''))) return true;
    return CANCEL_WORDS.test(`${String(value.message ?? '')} ${String(value.name ?? '')}`);
  }
  return CANCEL_WORDS.test(String(error));
}

/**
 * Shows the system share sheet for a text copy and always resolves to a typed outcome. A dismissal (via the
 * result action or a cancel rejection) returns `cancelled: true`; a real failure returns a plain error message.
 */
export async function shareCopy(
  title: string,
  message: string,
  share: (content: { title: string; message: string }) => Promise<{ action?: string } | void> = (content) => Share.share(content),
): Promise<ShareOutcome> {
  try {
    const result = await share({ title, message });
    const action = result && typeof result === 'object' ? result.action : undefined;
    if (action && (action === Share.dismissedAction || action === 'dismissedAction')) return { ok: false, cancelled: true };
    return { ok: true };
  } catch (error) {
    if (isShareCancellation(error)) return { ok: false, cancelled: true };
    const detail = error instanceof Error && error.message ? error.message : 'The share sheet could not open.';
    return { ok: false, error: detail };
  }
}
