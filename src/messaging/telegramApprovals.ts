/**
 * Sends questions that wait for a yes on this computer to the paired Telegram chat, with Approve and Decline buttons.
 * The first answer counts, here or there; the other side is told.
 */
import type { RemoteAsk } from './remoteApprovals';
import type { TgButton } from './telegramApi';

interface Waiting { resolve: (v: boolean | null) => void; messageId: number | null; text: string; settled?: string }

export interface ApprovalSender {
  chatId: () => number | null;
  on: () => boolean;
  send: (chatId: number, text: string, buttons: TgButton[][]) => Promise<{ message_id: number }>;
  edit: (chatId: number, messageId: number, text: string) => Promise<unknown>;
}

const MAX_LEN = 3500;

export function createApprovalDesk(sender: ApprovalSender, newId: () => string) {
  const waiting = new Map<string, Waiting>();

  const ask = (title: string, message: string, ok: string): RemoteAsk | null => {
    const chat = sender.chatId();
    if (!sender.on() || chat === null) return null;
    const id = newId();
    const text = `Atlantis on your computer asks: ${title}\n\n${message}`.slice(0, MAX_LEN);
    let resolve!: (v: boolean | null) => void;
    const answer = new Promise<boolean | null>((r) => { resolve = r; });
    const entry: Waiting = { resolve, messageId: null, text };
    waiting.set(id, entry);
    sender.send(chat, text, [[{ text: ok.slice(0, 30) || 'Approve', callback_data: `ap:${id}:y` }, { text: 'Decline', callback_data: `ap:${id}:n` }]])
      .then((sent) => {
        entry.messageId = sent.message_id;
        // The question may already be answered on the computer while the message was still being sent.
        if (entry.settled) sender.edit(chat, sent.message_id, `${text}\n\n${entry.settled}`).catch(() => undefined);
      })
      .catch(() => { waiting.delete(id); resolve(null); });
    const settle = (how: 'here-yes' | 'here-no' | 'timeout') => {
      if (!waiting.delete(id)) return;
      resolve(null);
      const said = how === 'here-yes' ? 'Approved on the computer.' : how === 'here-no' ? 'Declined on the computer.' : 'No answer in time, so it was declined.';
      entry.settled = said;
      if (entry.messageId !== null) sender.edit(chat, entry.messageId, `${text}\n\n${said}`).catch(() => undefined);
    };
    return { answer, settle };
  };

  const resolveApproval = (id: string, yes: boolean): boolean => {
    const entry = waiting.get(id);
    if (!entry) return false;
    waiting.delete(id);
    entry.resolve(yes);
    return true;
  };

  return { ask, resolveApproval, pending: () => [...waiting.keys()] };
}
