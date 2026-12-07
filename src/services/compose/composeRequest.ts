/**
 * Opens the full-screen text editor and waits for what the person writes. Any screen can ask (editing a message, writing a long
 * message); the editor answers once. One request is open at a time: a new one replaces an unanswered one, which then gets null.
 * Null also means the person cancelled, or the app could not open the editor.
 */

export interface ComposeRequest {
  title: string;
  initial: string;
  /** Offer "Save only" next to Save: keep the text without sending it again (used when editing a message you wrote). */
  offerSaveOnly?: boolean;
}
export interface ComposeResult { text: string; resend: boolean }

let open: { request: ComposeRequest; answer: (result: ComposeResult | null) => void } | null = null;

export function requestCompose(request: ComposeRequest): Promise<ComposeResult | null> {
  open?.answer(null);
  return new Promise((answer) => {
    open = { request, answer };
    // Loaded here, not at import: every chat screen imports this module, and only opening the editor needs navigation.
    const { navigationRef } = require('../../utils/navigationRef') as typeof import('../../utils/navigationRef');
    if (!navigationRef.isReady()) { finishCompose(null); return; }
    navigationRef.navigate('Compose' as never);
  });
}

/** The request the editor is showing, if any. */
export const currentCompose = (): ComposeRequest | null => open?.request ?? null;

/** The editor's answer. Called once: by Save, Cancel, or when the editor closes some other way. */
export function finishCompose(result: ComposeResult | null): void {
  const pending = open;
  open = null;
  pending?.answer(result);
}
