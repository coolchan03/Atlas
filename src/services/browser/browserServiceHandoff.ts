/** Handoff state helpers shared by BrowserService and BrowserScreen. */
import { type HandoffRequest, isBlockingHandoff, useBrowserHandoff } from './browserHandoff';

/** Message returned while a blocking handoff (CAPTCHA or code) waits for the person, or null when none blocks. */
export function blockedByHandoffMessage(): string | null {
  if (!isBlockingHandoff()) return null;
  const state = useBrowserHandoff.getState();
  return `Waiting for the person: ${state.message} Atlantis cannot act on the page until they finish and call browse_resume.`;
}

/** Records the handoff the person must handle for one element. */
export function noteHandoffRequest(handoff: HandoffRequest, url: string): void {
  useBrowserHandoff.getState().request(handoff, url);
}

/** Shows a page-wide handoff unless the same or a stronger blocking handoff is already active. */
export function applyHandoffRequest(detected: HandoffRequest | null, url: string): void {
  if (!detected) return;
  const current = useBrowserHandoff.getState();
  if (current.active && (current.kind === detected.kind || current.kind === 'takeover')) return; // the person is driving
  if (current.active && current.blocking && !detected.blocking) return;
  useBrowserHandoff.getState().request(detected, url);
}
