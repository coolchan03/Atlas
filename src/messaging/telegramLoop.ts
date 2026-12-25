/**
 * The polling loop: reads new Telegram updates while Atlas is open and hands each to the bridge. Stops when turned off,
 * unpaired from the network (off-grid mode) or when the screen that started it goes away.
 */
import { tgCall, TelegramError, type Fetch, type TgButton, type TgUpdate } from './telegramApi';
import { createApprovalDesk } from './telegramApprovals';
import { handleUpdate, type BridgeDeps } from './telegramBridge';
import { registerRemoteAsker } from './remoteApprovals';
import { useTelegram } from './telegramStore';
import { CHANNEL_TOOL_SCOPE, messageRequestsComputerTools, toolLimitationFor } from './toolScope';

/** Telegram is conversational only: no tools run from a Telegram message, and polling runs only while the app is open or "Always on" allows it (audit C13/N13). */
export const TELEGRAM_TOOL_SCOPE = CHANNEL_TOOL_SCOPE;
export const TELEGRAM_BACKGROUND = 'app-open-or-always-on' as const;
export const TELEGRAM_TOOL_LIMITATION = toolLimitationFor('Telegram');
export const telegramMessageNeedsTools = messageRequestsComputerTools;
export const TELEGRAM_ASK_SYSTEM = `${TELEGRAM_TOOL_LIMITATION} You answer in plain text, briefly, with no tables. You cannot use tools from here; if the task needs files, commands, the web, the browser or the calendar, say plainly that Telegram messages cannot run tools and tell the person to use Atlantis on the computer.`;

function newId(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 10; i += 1) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

/** Keeps a Telegram conversation as an app chat called "Telegram", so answers can be read on the computer too. */
function keepInChat(question: string, answer: string): void {
  const { useChatStore, useAppStore } = require('../stores');
  const app = useAppStore.getState();
  const chat = useChatStore.getState();
  const telegram = useTelegram.getState();
  // Only the chat this loop made is reused, never a chat the person named "Telegram" themselves.
  const known = telegram.keepChatId ? chat.conversations.find((c: { id: string }) => c.id === telegram.keepChatId) : undefined;
  // Quiet: a chat made by an incoming Telegram message is history, not a chat the person started, so session hooks stay off.
  const id = known?.id ?? chat.createConversation(app.activeModelId ?? app.loadedTextModelId ?? app.downloadedModels[0]?.id ?? '', 'Telegram', undefined, false, undefined, true);
  if (!known) telegram.set({ keepChatId: id });
  chat.addMessage(id, { role: 'user', content: question });
  chat.addMessage(id, { role: 'assistant', content: answer });
}

export interface LoopOptions {
  token: string; fetcher: Fetch; offGrid: () => boolean; signal: AbortSignal; wait?: (ms: number) => Promise<void>;
  /** True while the app is in the background and "Always on" is off: reading updates waits until the app returns. */
  shouldPause?: () => boolean;
}

export async function runTelegramLoop(opts: LoopOptions): Promise<void> {
  const { token, fetcher, signal } = opts;
  const rawWait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // Wake at once when the loop is stopped, even in the middle of a pause (up to 60 seconds).
  const wait = (ms: number) => new Promise<void>((resolve) => {
    if (signal.aborted) { resolve(); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; signal.removeEventListener('abort', finish); resolve(); };
    signal.addEventListener('abort', finish);
    rawWait(ms).then(finish, finish);
  });
  const store = useTelegram;
  const bot = { fetcher, token };
  const send = (chatId: number, text: string, buttons?: TgButton[][]) =>
    tgCall<{ message_id: number }>(bot, 'sendMessage', { chat_id: chatId, text, reply_markup: buttons ? { inline_keyboard: buttons } : undefined });
  const editText = (chatId: number, messageId: number, text: string) => tgCall(bot, 'editMessageText', { chat_id: chatId, message_id: messageId, text });
  const desk = createApprovalDesk({ chatId: () => store.getState().chatId, on: () => store.getState().enabled && store.getState().approvals && !opts.offGrid(), send: (c, t, b) => send(c, t, b), edit: editText }, newId);
  registerRemoteAsker(desk.ask);
  const deps: BridgeDeps = {
    state: () => store.getState(),
    paired: (chatId, name) => store.getState().set({ chatId, chatName: name, pairing: null }),
    failedTry: (pending) => store.getState().set({ pairing: pending }),
    send,
    answerCallback: (id, text) => tgCall(bot, 'answerCallbackQuery', { callback_query_id: id, text }),
    editText,
    ask: (text) => require('../study/engine').askModel(TELEGRAM_ASK_SYSTEM, text),
    keep: keepInChat,
    resolveApproval: desk.resolveApproval,
    pendingApprovals: desk.pending,
    now: () => Date.now(),
  };
  let pause = 2000;
  try {
    while (!signal.aborted) {
      if (opts.offGrid()) { store.getState().set({ status: 'Paused: off-grid mode is on.' }); await wait(5000); continue; }
      if (opts.shouldPause?.()) { store.getState().set({ status: 'Paused: Atlantis is in the background. Turn on "Always on in the background" to keep answering.' }); await wait(5000); continue; }
      try {
        const updates = await tgCall<TgUpdate[]>({ ...bot, signal }, 'getUpdates', { offset: store.getState().offset || undefined, timeout: 25, allowed_updates: ['message', 'callback_query'] });
        store.getState().set({ status: 'Connected.' });
        pause = 2000;
        for (const u of updates) {
          store.getState().set({ offset: u.update_id + 1 }); // moved on first, so a message that fails is not answered twice
          await handleUpdate(u, deps).catch(() => undefined);
        }
      } catch (e) {
        if (signal.aborted) break;
        const bad = e instanceof TelegramError && (e.status === 401 || e.status === 404);
        store.getState().set({ status: bad ? e.message : `Cannot reach Telegram right now. Trying again.` });
        await wait(bad ? 60000 : pause);
        pause = Math.min(pause * 2, 60000);
      }
    }
  } finally {
    registerRemoteAsker(null);
  }
}
