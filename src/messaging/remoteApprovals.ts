/**
 * Questions that wait for a yes on this computer can also be answered somewhere else (Telegram, on the phone). The confirm
 * dialog asks here and there at once; the first answer counts, and the other side is told it was answered.
 * A leaf module: the dialog depends on this, and Telegram registers itself, so there is no import cycle.
 */
export interface RemoteAsk {
  /** Resolves with the answer, or null when the remote side cannot ask (not paired, turned off, no network). */
  answer: Promise<boolean | null>;
  /** The question was answered on this computer or timed out: tell the remote side. */
  settle: (how: 'here-yes' | 'here-no' | 'timeout') => void;
}

type Asker = (title: string, message: string, ok: string) => RemoteAsk | null;
let asker: Asker | null = null;

export const registerRemoteAsker = (fn: Asker | null): void => { asker = fn; };

/** Asks the remote side too, when one is set up. */
export function askRemotely(title: string, message: string, ok: string): RemoteAsk | null {
  try { return asker ? asker(title, message, ok) : null; } catch { return null; }
}
