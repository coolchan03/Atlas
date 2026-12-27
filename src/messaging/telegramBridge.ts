/**
 * What Atlas does with each Telegram update. Kept free of React and of the network so it can be tested: the loop in
 * TelegramBridgeHost passes in how to send, how to ask the model and how to keep the chat.
 *
 * Rules:
 * - Only a private chat that sent the current pairing code is ever answered. Every other chat is ignored without a reply.
 * - Messages from Telegram get a plain answer from the model. No tools run from Telegram, so a message there cannot read,
 *   change or send anything on this computer.
 * - Approval buttons only answer questions this computer asked, and only from the paired chat.
 */
import { checkPairing, type PendingPairing } from '../pairing/pairingCode';
import { splitForTelegram, type TgButton, type TgCallback, type TgMessage, type TgUpdate } from './telegramApi';
import { messageRequestsComputerTools, toolLimitationFor } from './toolScope';

export interface BridgeState { chatId: number | null; pairing: PendingPairing | null; answer: boolean }

export interface BridgeDeps {
  state: () => BridgeState;
  paired: (chatId: number, name: string | null) => void;
  failedTry: (pending: PendingPairing) => void;
  send: (chatId: number, text: string, buttons?: TgButton[][]) => Promise<unknown>;
  answerCallback: (id: string, text: string) => Promise<unknown>;
  editText: (chatId: number, messageId: number, text: string) => Promise<unknown>;
  ask: (text: string) => Promise<string>;
  keep: (question: string, answer: string) => void;
  /** Resolves a waiting approval. False when it was already answered or timed out. */
  resolveApproval: (id: string, yes: boolean) => boolean;
  pendingApprovals: () => string[];
  now: () => number;
}

export const HELP_TEXT = [
  'Send me a message and Atlantis answers it here, using the model on your computer.',
  'If Atlantis asks for your yes on the computer, the question can also appear here with Approve and Decline buttons.',
  '/approvals lists questions that are waiting.',
  'Answers from here are plain text: Atlantis does not use its tools for messages sent from Telegram. No files, commands, web search, browser or calendar actions run from here.',
  toolLimitationFor('Telegram'),
].join('\n');

/** "/start ABCD-2345", "/start@bot ABCD2345" or just the code. */
export function codeIn(text: string): string | null {
  const m = text.trim().match(/^(?:\/start(?:@\w+)?\s+)?([A-Za-z0-9]{4}[\s-]?[A-Za-z0-9]{4})$/);
  return m ? m[1] : null;
}

async function pairFrom(msg: TgMessage, deps: BridgeDeps): Promise<void> {
  const { pairing } = deps.state();
  const typed = msg.text ? codeIn(msg.text) : null;
  if (!pairing || !typed || msg.chat.type !== 'private') return; // strangers get no reply at all
  const { verdict, pending } = checkPairing(pairing, typed, deps.now());
  if (verdict.ok) {
    deps.paired(msg.chat.id, msg.from?.username ?? msg.from?.first_name ?? null);
    await deps.send(msg.chat.id, `Paired with Atlantis.\n\n${HELP_TEXT}`);
    return;
  }
  deps.failedTry(pending);
  const why = verdict.reason === 'expired' ? 'That code has run out. Make a new one in Atlantis.' : verdict.reason === 'locked' ? 'Too many wrong tries. Make a new code in Atlantis.' : 'That code does not match. Check it in Atlantis and send it again.';
  await deps.send(msg.chat.id, why);
}

async function answerMessage(msg: TgMessage, deps: BridgeDeps): Promise<void> {
  const text = (msg.text ?? '').trim();
  const chat = msg.chat.id;
  if (!text) { await deps.send(chat, 'I can only read text messages for now.'); return; }
  if (/^\/(help|start)\b/i.test(text)) { await deps.send(chat, HELP_TEXT); return; }
  if (/^\/approvals\b/i.test(text)) {
    const waiting = deps.pendingApprovals();
    await deps.send(chat, waiting.length ? `${waiting.length} waiting. The buttons are on the messages above.` : 'Nothing is waiting for your yes.');
    return;
  }
  if (!deps.state().answer) { await deps.send(chat, 'Answering messages from Telegram is turned off in Atlantis.'); return; }
  if (messageRequestsComputerTools(text)) { await deps.send(chat, toolLimitationFor('Telegram')); return; }
  await deps.send(chat, 'Got it. Atlantis is writing an answer on your computer.');
  let answer: string;
  try {
    answer = await deps.ask(text);
  } catch (e) {
    await deps.send(chat, `Atlantis could not answer: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  for (const part of splitForTelegram(answer)) await deps.send(chat, part);
  deps.keep(text, answer);
}

async function onButton(cb: TgCallback, deps: BridgeDeps): Promise<void> {
  const { chatId } = deps.state();
  const m = (cb.data ?? '').match(/^ap:([\w-]+):(y|n)$/);
  if (!m || chatId === null || cb.message?.chat.id !== chatId) { await deps.answerCallback(cb.id, 'This button is not for this chat.'); return; }
  const yes = m[2] === 'y';
  const done = deps.resolveApproval(m[1], yes);
  await deps.answerCallback(cb.id, done ? (yes ? 'Approved' : 'Declined') : 'Already answered');
  if (done && cb.message) await deps.editText(chatId, cb.message.message_id, `${cb.message.text ?? ''}\n\n${yes ? 'Approved' : 'Declined'} on the phone.`);
}

/** One update. Never throws for a bad message; a send that fails is left to the loop. */
export async function handleUpdate(update: TgUpdate, deps: BridgeDeps): Promise<void> {
  if (update.callback_query) { await onButton(update.callback_query, deps); return; }
  const msg = update.message;
  if (!msg) return;
  const { chatId } = deps.state();
  if (chatId !== null && msg.chat.id === chatId) { await answerMessage(msg, deps); return; }
  await pairFrom(msg, deps);
}
