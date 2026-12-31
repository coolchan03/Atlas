import { callUrl, splitForTelegram, tgCall } from '../../../src/messaging/telegramApi';
import { codeIn, handleUpdate, type BridgeDeps, type BridgeState } from '../../../src/messaging/telegramBridge';
import { createApprovalDesk } from '../../../src/messaging/telegramApprovals';
import { createPairing } from '../../../src/pairing/pairingCode';
import { looksLikeBotToken } from '../../../src/messaging/telegramToken';

const PAIRED = 111;

function setup(over: Partial<BridgeState> = {}) {
  let state: BridgeState = { chatId: null, pairing: null, answer: true, ...over };
  const sent: Array<{ chat: number; text: string }> = [];
  const kept: string[] = [];
  const resolved: Array<[string, boolean]> = [];
  const deps: BridgeDeps = {
    state: () => state,
    paired: (chatId) => { state = { ...state, chatId, pairing: null }; },
    failedTry: (pending) => { state = { ...state, pairing: pending }; },
    send: jest.fn(async (chat: number, text: string) => { sent.push({ chat, text }); }),
    answerCallback: jest.fn(async () => undefined),
    editText: jest.fn(async () => undefined),
    ask: jest.fn(async (q: string) => `Answer to ${q}`),
    keep: (q, a) => { kept.push(`${q} -> ${a}`); },
    resolveApproval: (id, yes) => { resolved.push([id, yes]); return id === 'live'; },
    pendingApprovals: () => ['live'],
    now: () => 1000,
  };
  return { deps, sent, kept, resolved, state: () => state };
}

const msg = (chatId: number, text: string, type = 'private') => ({ update_id: 1, message: { message_id: 5, chat: { id: chatId, type }, from: { id: chatId, username: 'jordan' }, text } });

describe('Telegram API helpers', () => {
  it('puts fields in the address, objects as JSON, and drops empty ones', () => {
    expect(callUrl('T', 'sendMessage', { chat_id: 5, text: 'hi there', reply_markup: { a: 1 }, x: undefined }))
      .toBe('https://api.telegram.org/botT/sendMessage?chat_id=5&text=hi%20there&reply_markup=%7B%22a%22%3A1%7D');
  });
  it('keeps the token out of errors', async () => {
    const fetcher = jest.fn(async () => ({ ok: false, status: 401, json: async () => ({ ok: false, description: 'Unauthorized' }) }));
    await expect(tgCall({ fetcher, token: 'SECRET' }, 'getMe')).rejects.toThrow(/did not accept the bot token/);
    await expect(tgCall({ fetcher, token: 'SECRET' }, 'getMe')).rejects.not.toThrow(/SECRET/);
  });
  it('cuts long answers into parts Telegram accepts', () => {
    const parts = splitForTelegram(`${'a'.repeat(3000)}\n${'b'.repeat(3000)}`);
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.length <= 4000)).toBe(true);
  });
  it('knows a bot token when it sees one', () => {
    expect(looksLikeBotToken('123456789:AAH-abcdefghijklmnopqrstuvwxyz_0123')).toBe(true);
    expect(looksLikeBotToken('hello')).toBe(false);
  });
  it('reads the pairing code with or without /start', () => {
    expect(codeIn('/start ABCD-2345')).toBe('ABCD-2345');
    expect(codeIn('ABCD2345')).toBe('ABCD2345');
    expect(codeIn('what is the weather')).toBeNull();
  });
});

describe('approval desk', () => {
  it('marks the Telegram question as answered even when the answer comes before the send finishes', async () => {
    let finishSend: (v: { message_id: number }) => void = (_v) => undefined;
    const edit = jest.fn(async () => undefined);
    const desk = createApprovalDesk({
      chatId: () => 9, on: () => true, edit,
      send: () => new Promise((resolve) => { finishSend = resolve; }),
    }, () => 'id1');
    const question = desk.ask('Run the command?', 'ls', 'Run');
    expect(question).not.toBeNull();
    question!.settle('here-yes');
    finishSend({ message_id: 5 });
    await new Promise((r) => setTimeout(r, 0));
    expect(edit).toHaveBeenCalledWith(9, 5, expect.stringContaining('Approved on the computer.'));
  });
});

describe('pairing', () => {
  const pairing = createPairing(() => 0.5, 0);
  it('pairs the private chat that sends the code', async () => {
    const t = setup({ pairing });
    await handleUpdate(msg(PAIRED, `/start ${pairing.code}`), t.deps);
    expect(t.state().chatId).toBe(PAIRED);
    expect(t.sent[0].text).toMatch(/Paired with Atlantis/);
  });
  it('ignores strangers and group chats without a word', async () => {
    const t = setup({ pairing });
    await handleUpdate(msg(222, 'hello'), t.deps);
    await handleUpdate(msg(333, `/start ${pairing.code}`, 'group'), t.deps);
    expect(t.sent).toHaveLength(0);
    expect(t.state().chatId).toBeNull();
  });
  it('counts a wrong code and says so', async () => {
    const t = setup({ pairing });
    await handleUpdate(msg(PAIRED, '/start ZZZZ-ZZZZ'), t.deps);
    expect(t.state().pairing?.failures).toBe(1);
    expect(t.sent[0].text).toMatch(/does not match/);
  });
  it('once paired, other chats are still ignored', async () => {
    const t = setup({ chatId: PAIRED });
    await handleUpdate(msg(999, 'run rm -rf'), t.deps);
    expect(t.sent).toHaveLength(0);
    expect(t.deps.ask).not.toHaveBeenCalled();
  });
});

describe('messages from the paired chat', () => {
  it('says it is working, answers, and keeps the chat', async () => {
    const t = setup({ chatId: PAIRED });
    await handleUpdate(msg(PAIRED, 'plan my week'), t.deps);
    expect(t.sent.map((s) => s.text)).toEqual(['Got it. Atlantis is writing an answer on your computer.', 'Answer to plan my week']);
    expect(t.kept).toEqual(['plan my week -> Answer to plan my week']);
  });
  it('says so when answering is turned off', async () => {
    const t = setup({ chatId: PAIRED, answer: false });
    await handleUpdate(msg(PAIRED, 'hi'), t.deps);
    expect(t.deps.ask).not.toHaveBeenCalled();
    expect(t.sent[0].text).toMatch(/turned off/);
  });
  it('tells the person when the model fails', async () => {
    const t = setup({ chatId: PAIRED });
    (t.deps.ask as jest.Mock).mockRejectedValueOnce(new Error('No model is loaded'));
    await handleUpdate(msg(PAIRED, 'hi'), t.deps);
    expect(t.sent[1].text).toBe('Atlantis could not answer: No model is loaded');
  });
  it('returns a precise tool limitation instead of pretending when a message asks for a command or web search (N13)', async () => {
    const t = setup({ chatId: PAIRED });
    await handleUpdate(msg(PAIRED, 'run a command to delete my file and search the web'), t.deps);
    expect(t.deps.ask).not.toHaveBeenCalled();
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0].text).toMatch(/Messages from Telegram are answered in plain text only/);
    expect(t.sent[0].text).toMatch(/No files, commands, web search, browser, calendar or other tools run from Telegram/);
    expect(t.sent[0].text).toMatch(/use Atlantis on the computer/);
    expect(t.kept).toEqual([]);
  });
});

describe('approval buttons', () => {
  const tap = (chatId: number, data: string) => ({ update_id: 2, callback_query: { id: 'cb', from: { id: chatId }, data, message: { message_id: 9, chat: { id: chatId, type: 'private' }, text: 'Run git status?' } } });
  it('answers only from the paired chat', async () => {
    const t = setup({ chatId: PAIRED });
    await handleUpdate(tap(999, 'ap:live:y'), t.deps);
    expect(t.resolved).toHaveLength(0);
    await handleUpdate(tap(PAIRED, 'ap:live:y'), t.deps);
    expect(t.resolved).toEqual([['live', true]]);
    expect(t.deps.editText).toHaveBeenCalledWith(PAIRED, 9, 'Run git status?\n\nApproved on the phone.');
  });
  it('says when the question was already answered', async () => {
    const t = setup({ chatId: PAIRED });
    await handleUpdate(tap(PAIRED, 'ap:old:n'), t.deps);
    expect(t.deps.answerCallback).toHaveBeenCalledWith('cb', 'Already answered');
    expect(t.deps.editText).not.toHaveBeenCalled();
  });
});

describe('the approval desk', () => {
  const sender = (on = true) => ({
    chatId: () => PAIRED,
    on: () => on,
    send: jest.fn(async () => ({ message_id: 42 })),
    edit: jest.fn(async () => undefined),
  });
  it('asks nothing when turned off', () => {
    expect(createApprovalDesk(sender(false), () => 'x').ask('Run?', 'git status', 'Run')).toBeNull();
  });
  it('a tap on the phone answers the question', async () => {
    const s = sender();
    const desk = createApprovalDesk(s, () => 'q1');
    const ask = desk.ask('Run a command?', 'git status', 'Run')!;
    expect(s.send).toHaveBeenCalledWith(PAIRED, expect.stringContaining('git status'), [[{ text: 'Run', callback_data: 'ap:q1:y' }, { text: 'Decline', callback_data: 'ap:q1:n' }]]);
    expect(desk.resolveApproval('q1', true)).toBe(true);
    await expect(ask.answer).resolves.toBe(true);
    expect(desk.resolveApproval('q1', false)).toBe(false);
  });
  it('an answer on the computer updates the phone message', async () => {
    const s = sender();
    const desk = createApprovalDesk(s, () => 'q2');
    const ask = desk.ask('Write a file?', 'notes.txt', 'Write')!;
    await Promise.resolve();
    ask.settle('here-no');
    await expect(ask.answer).resolves.toBeNull();
    expect(s.edit).toHaveBeenCalledWith(PAIRED, 42, expect.stringMatching(/Declined on the computer/));
    expect(desk.pending()).toEqual([]);
  });
});
