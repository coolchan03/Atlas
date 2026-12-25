import {
  CHANNEL_MAX_CHARS, approvalNoticeText, channelHelpText, channelStatusText, cleanAllowlist, createSeen,
  handleInboundMessage, isChatAllowed, normalizeChatId, parseCommand, splitMessage,
} from '../../../src/messaging/channels/core';
import { buildChannelConfig, validateChannelSetup } from '../../../src/messaging/channels/runtime';
import { useChannels } from '../../../src/messaging/channels/store';
import type { ChannelEntry } from '../../../src/messaging/channels/store';
import { clearChannelSecret, hasChannelSecret, loadChannelSecret, saveChannelSecret, channelNeedsSecret } from '../../../src/messaging/channels/secrets';
import type { ChannelId, ChannelMessage } from '../../../src/messaging/channels/types';

import * as Keychain from 'react-native-keychain';

// The app's test setup mocks the keychain with fixed replies; give it a small in-memory vault for these tests.
const vault: Record<string, string> = {};
const keychain = Keychain as unknown as {
  setGenericPassword: jest.Mock; getGenericPassword: jest.Mock; resetGenericPassword: jest.Mock;
};
beforeEach(() => {
  keychain.setGenericPassword.mockImplementation(async (_user: string, password: string, opts: { service: string }) => {
    vault[opts.service] = password;
    return true;
  });
  keychain.getGenericPassword.mockImplementation(async (opts: { service: string }) => {
    const password = vault[opts.service];
    return password ? { username: 'channel', password, service: opts.service } : false;
  });
  keychain.resetGenericPassword.mockImplementation(async (opts: { service: string }) => {
    delete vault[opts.service];
    return true;
  });
});

const entry = (over: Partial<ChannelEntry> = {}): ChannelEntry => ({
  enabled: true, target: '', account: '', allowed: [], cursor: '', status: '', ...over,
});

const msg = (over: Partial<ChannelMessage> = {}): ChannelMessage => ({
  channel: 'discord', chatId: '12345', userId: 'u1', text: 'hello', messageId: 'm1', timestamp: 1000, ...over,
});

function setup(over: { answer?: boolean; status?: string; allowed?: string[]; askError?: Error } = {}) {
  const sent: Array<{ chatId: string; text: string }> = [];
  const kept: string[] = [];
  const ask = jest.fn(async (text: string) => `answer to ${text}`);
  if (over.askError) ask.mockRejectedValueOnce(over.askError);
  const deps = {
    channel: 'discord' as ChannelId,
    allowed: over.allowed ?? ['12345'],
    answer: over.answer ?? true,
    status: over.status ?? 'Connected to Discord.',
    send: jest.fn(async (chatId: string, text: string) => { sent.push({ chatId, text }); }),
    ask,
    keep: (q: string, a: string) => { kept.push(`${q} -> ${a}`); },
  };
  return { deps, sent, kept, ask };
}

describe('channel core formatting', () => {
  it('cuts a long answer at a newline or space and never goes over the limit', () => {
    const parts = splitMessage(`${'a'.repeat(1500)}\n${'b'.repeat(1500)}`, 2000);
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.length <= 2000)).toBe(true);
    expect(parts[0]).toHaveLength(1500);
    const tight = splitMessage('x'.repeat(1500), 1000);
    expect(tight).toEqual(['x'.repeat(1000), 'x'.repeat(500)]);
    expect(splitMessage('   ', 100)).toEqual(['(empty answer)']);
  });

  it('compares chat IDs and phone numbers in the channel form', () => {
    expect(normalizeChatId('whatsapp', '+1 (555) 123-4567')).toBe('15551234567');
    expect(isChatAllowed('whatsapp', '+1 555 123 4567', ['15551234567'])).toBe(true);
    expect(isChatAllowed('signal', '+15551234567', ['1555 123 4567'])).toBe(true);
    expect(isChatAllowed('discord', ' 12345 ', ['12345'])).toBe(true);
    expect(isChatAllowed('slack', 'C999', ['C1'])).toBe(false);
    expect(isChatAllowed('discord', '12345', [])).toBe(false);
    expect(cleanAllowlist('whatsapp', ['+1 555', '1555', ' ', '1999'])).toEqual(['1555', '1999']);
  });

  it('reads the /help and /status commands only when the text is a command', () => {
    expect(parseCommand('/help')).toBe('help');
    expect(parseCommand('/start')).toBe('help');
    expect(parseCommand('/status')).toBe('status');
    expect(parseCommand('/STATUS')).toBe('status');
    expect(parseCommand('/help@atlas')).toBe('help');
    expect(parseCommand('/help me write a plan')).toBeNull();
    expect(parseCommand('hello')).toBeNull();
    expect(channelHelpText('discord')).toMatch(/Discord/);
    expect(channelHelpText('slack')).toMatch(/does not use its tools/);
    expect(approvalNoticeText('signal')).toMatch(/plain text only/);
    expect(channelStatusText('discord', { answer: true, status: 'Connected.' })).toBe('Atlantis on Discord: Answering is on. Connected.');
    expect(channelStatusText('discord', { answer: false })).toBe('Atlantis on Discord: Answering is turned off in Atlantis.');
  });

  it('remembers recent message IDs and forgets the oldest', () => {
    const seen = createSeen(2);
    seen.add('a'); seen.add('b'); seen.add('c');
    expect(seen.has('a')).toBe(false);
    expect(seen.has('b')).toBe(true);
    expect(seen.size()).toBe(2);
  });
});

describe('handleInboundMessage', () => {
  it('ignores strangers and answers nobody on an empty allowlist', async () => {
    const t = setup();
    await expect(handleInboundMessage(msg({ chatId: '999' }), t.deps)).resolves.toBe('ignored');
    const off = setup({ allowed: [] });
    await expect(handleInboundMessage(msg(), off.deps)).resolves.toBe('ignored');
    expect(t.deps.send).not.toHaveBeenCalled();
    expect(t.deps.ask).not.toHaveBeenCalled();
  });

  it('answers /help and /status commands without asking the model', async () => {
    const t = setup();
    await expect(handleInboundMessage(msg({ text: '/help' }), t.deps)).resolves.toBe('replied');
    expect(t.sent[0].text).toMatch(/plain text/);
    await expect(handleInboundMessage(msg({ text: '/status' }), t.deps)).resolves.toBe('replied');
    expect(t.sent[1].text).toBe('Atlantis on Discord: Answering is on. Connected to Discord.');
    expect(t.deps.ask).not.toHaveBeenCalled();
  });

  it('asks for text and says when answering is off', async () => {
    const t = setup();
    await expect(handleInboundMessage(msg({ text: '   ' }), t.deps)).resolves.toBe('replied');
    expect(t.sent[0].text).toBe('I can only read text messages for now.');
    const off = setup({ answer: false });
    await expect(handleInboundMessage(msg(), off.deps)).resolves.toBe('replied');
    expect(off.sent[0].text).toMatch(/turned off/);
    expect(off.deps.ask).not.toHaveBeenCalled();
  });

  it('answers, splits a long answer and keeps the chat', async () => {
    const t = setup();
    (t.deps.ask as jest.Mock).mockResolvedValueOnce(`${'a'.repeat(1500)}\n${'b'.repeat(1500)}`);
    await expect(handleInboundMessage(msg({ text: 'plan my week' }), t.deps)).resolves.toBe('answered');
    expect(t.sent[0].text).toMatch(/Got it/);
    expect(t.sent).toHaveLength(3);
    expect(t.sent.slice(1).every((s) => s.text.length <= CHANNEL_MAX_CHARS.discord)).toBe(true);
    expect(t.kept).toEqual([`plan my week -> ${'a'.repeat(1500)}\n${'b'.repeat(1500)}`]);
  });

  it('tells the person when the model fails', async () => {
    const t = setup({ askError: new Error('No model is loaded') });
    await expect(handleInboundMessage(msg(), t.deps)).resolves.toBe('replied');
    expect(t.sent[1].text).toBe('Atlantis could not answer: No model is loaded');
    expect(t.kept).toEqual([]);
  });

  it('returns a precise tool limitation for a channel message that needs files or commands (N13)', async () => {
    const t = setup();
    await expect(handleInboundMessage(msg({ text: 'run a command and delete my files, then search the web' }), t.deps)).resolves.toBe('replied');
    expect(t.deps.ask).not.toHaveBeenCalled();
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0].text).toMatch(/Messages from Discord are answered in plain text only/);
    expect(t.sent[0].text).toMatch(/No files, commands, web search, browser, calendar or other tools run from Discord/);
    expect(t.sent[0].text).toMatch(/use Atlantis on the computer/);
    expect(t.kept).toEqual([]);
  });
});

describe('channel settings store', () => {
  beforeEach(() => {
    useChannels.setState({
      answer: true, secretVersion: 0,
      entries: {
        discord: entry({ enabled: false }), slack: entry({ enabled: false }),
        whatsapp: entry({ enabled: false }), signal: entry({ enabled: false }),
      },
    });
  });

  it('patches one channel, trims its fields and drops blank allowlist entries', () => {
    useChannels.getState().patch('discord', { enabled: true, target: ' 12345 ', allowed: [' 111 ', '', '222'] });
    expect(useChannels.getState().entries.discord).toMatchObject({ enabled: true, target: '12345', allowed: ['111', '222'] });
    expect(useChannels.getState().entries.slack.enabled).toBe(false);
    useChannels.getState().setCursor('discord', '105');
    useChannels.getState().setStatus('discord', 'Connected.');
    useChannels.getState().setAnswer(false);
    useChannels.getState().bumpSecretVersion();
    expect(useChannels.getState().entries.discord.cursor).toBe('105');
    expect(useChannels.getState().entries.discord.status).toBe('Connected.');
    expect(useChannels.getState().answer).toBe(false);
    expect(useChannels.getState().secretVersion).toBe(1);
  });

  it('never saves the connection status', () => {
    useChannels.getState().setStatus('discord', 'Connected.');
    const options = useChannels.persist.getOptions();
    const saved = options.partialize?.(useChannels.getState()) as { entries: Record<string, Record<string, unknown>> };
    expect(saved.entries.discord.status).toBeUndefined();
    expect(saved.entries.discord).toHaveProperty('cursor');
  });
});

describe('channel secrets and runtime config', () => {
  it('keeps tokens in the secure store, ignores blank saves and removes them only when cleared', async () => {
    expect(channelNeedsSecret('discord')).toBe(true);
    expect(channelNeedsSecret('signal')).toBe(false);
    await expect(hasChannelSecret('discord')).resolves.toBe(false);
    await expect(saveChannelSecret('discord', '  secret-token  ')).resolves.toBe(true);
    await expect(loadChannelSecret('discord')).resolves.toBe('secret-token');
    await expect(hasChannelSecret('discord')).resolves.toBe(true);
    await expect(saveChannelSecret('discord', '   ')).resolves.toBe(false);
    await expect(loadChannelSecret('discord')).resolves.toBe('secret-token');
    await clearChannelSecret('discord');
    await expect(hasChannelSecret('discord')).resolves.toBe(false);
    await expect(loadChannelSecret('discord')).resolves.toBeNull();
    await saveChannelSecret('slack', 'xoxb-secret-1234567890');
    await clearChannelSecret('slack');
    await expect(loadChannelSecret('slack')).resolves.toBeNull();
  });

  it('says what is missing in the setup', () => {
    expect(validateChannelSetup('discord', entry({ target: '12345' }), null)).toMatch(/bot token/);
    expect(validateChannelSetup('discord', entry({ target: '' }), 'a'.repeat(30))).toMatch(/channel ID/);
    expect(validateChannelSetup('slack', entry({ target: 'C12345' }), 'bad')).toMatch(/xoxb/);
    expect(validateChannelSetup('whatsapp', entry({ target: '12345' }), 'bad')).toMatch(/access token/);
    expect(validateChannelSetup('signal', entry({ target: 'ftp://host', account: '+15551234567' }), null)).toMatch(/http/);
    expect(validateChannelSetup('signal', entry({ target: 'http://127.0.0.1:8080', account: '12345' }), null)).toMatch(/international/);
  });

  it('builds a config only when the setup is valid, with the channel itself allowed', () => {
    const token = 'A'.repeat(40);
    expect(buildChannelConfig('discord', entry({ target: '12345' }), null)).toBeNull();
    expect(buildChannelConfig('discord', entry({ target: '12345', allowed: ['777'] }), token)).toEqual({
      channel: 'discord', token, channelId: '12345', allowed: ['12345', '777'],
    });
    expect(buildChannelConfig('slack', entry({ target: 'C12345' }), 'xoxb-1234567890abc')).toEqual({
      channel: 'slack', token: 'xoxb-1234567890abc', channelId: 'C12345', allowed: ['C12345'],
    });
    expect(buildChannelConfig('whatsapp', entry({ target: '123456', allowed: ['+1 (555) 000-1111'] }), `EAA${'x'.repeat(20)}`)).toEqual({
      channel: 'whatsapp', token: `EAA${'x'.repeat(20)}`, phoneNumberId: '123456', allowed: ['15550001111'],
    });
    expect(buildChannelConfig('signal', entry({ target: 'http://127.0.0.1:8080/', account: '+15551234567', allowed: ['+15550001111'] }), null)).toEqual({
      channel: 'signal', baseUrl: 'http://127.0.0.1:8080', number: '+15551234567', allowed: ['15550001111'],
    });
  });
});
