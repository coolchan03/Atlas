import { createDriver } from '../../../src/messaging/channels/adapters';
import { newerDiscordId, parseDiscordMessages, pullDiscord, sendDiscord, validateDiscordConfig } from '../../../src/messaging/channels/discord';
import { parseSignalEnvelopes, pullSignal, sendSignal, signalBaseUrl, validateSignalConfig } from '../../../src/messaging/channels/signal';
import { parseSlackMessages, pullSlack, sendSlack, validateSlackConfig } from '../../../src/messaging/channels/slack';
import type { DiscordConfig, FetchLike, SignalConfig, SlackConfig, WhatsAppConfig } from '../../../src/messaging/channels/types';
import { parseWhatsAppWebhook, sendWhatsApp, validateWhatsAppConfig } from '../../../src/messaging/channels/whatsapp';

interface FakeReply { ok?: boolean; status?: number; body?: unknown }

function fakeFetch(replies: FakeReply[]) {
  const calls: Array<{ url: string; init?: { method?: string; headers?: Record<string, string>; body?: string } }> = [];
  const fetcher: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const reply = replies.shift() ?? { body: {} };
    return { ok: reply.ok !== false, status: reply.status ?? 200, json: async () => reply.body };
  };
  return { fetcher, calls };
}

const DISCORD_TOKEN = 'discord.bot-secret-token-abcdefghijklmnopqrstuvwxyz';
const discordConfig: DiscordConfig = { channel: 'discord', token: DISCORD_TOKEN, channelId: '12345', allowed: ['12345'] };
const slackConfig: SlackConfig = { channel: 'slack', token: 'xoxb-secret-1234567890', channelId: 'C12345', allowed: ['C12345'] };
const whatsappConfig: WhatsAppConfig = { channel: 'whatsapp', token: `EAA${'secret'.repeat(4)}`, phoneNumberId: '123456', allowed: ['15551234567'] };
const signalConfig: SignalConfig = { channel: 'signal', baseUrl: 'http://127.0.0.1:8080/', number: '+15550002222', allowed: ['+15551234567'] };

describe('Discord adapter', () => {
  it('validates the bot token and channel ID', () => {
    expect(validateDiscordConfig(discordConfig)).toBeNull();
    expect(validateDiscordConfig({ ...discordConfig, token: 'short' })).toMatch(/bot token/);
    expect(validateDiscordConfig({ ...discordConfig, channelId: 'general' })).toMatch(/channel ID/);
  });

  it('parses user text messages and ignores bots and empty messages', () => {
    const raw = [
      { id: '105', channel_id: '12345', content: ' plan my week ', timestamp: '2026-01-02T00:00:00.000Z', author: { id: 'u1' } },
      { id: '106', channel_id: '12345', content: 'bot echo', author: { id: 'b1', bot: true } },
      { id: '107', channel_id: '12345', content: '   ', author: { id: 'u1' } },
      { id: '108', channel_id: '12345', content: 'sticker', author: { id: 'u1' } },
    ];
    const parsed = parseDiscordMessages(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      channel: 'discord', chatId: '12345', userId: 'u1', text: 'plan my week', messageId: '105', timestamp: Date.parse('2026-01-02T00:00:00.000Z'),
    });
    expect(newerDiscordId('999', '1000')).toBe('1000');
    expect(newerDiscordId('1000', '999')).toBe('1000');
  });

  it('pulls messages after the cursor with the bot header and returns the newest ID', async () => {
    const { fetcher, calls } = fakeFetch([{ body: [
      { id: '105', channel_id: '12345', content: 'newer', timestamp: '2026-01-03T00:00:00.000Z', author: { id: 'u1' } },
      { id: '104', channel_id: '12345', content: 'older', timestamp: '2026-01-02T00:00:00.000Z', author: { id: 'u1' } },
    ] }]);
    const batch = await pullDiscord(discordConfig, fetcher, { cursor: '100' });
    expect(calls[0].url).toBe('https://discord.com/api/v10/channels/12345/messages?limit=50&after=100');
    expect(calls[0].init?.headers?.Authorization).toBe(`Bot ${DISCORD_TOKEN}`);
    expect(batch.messages.map((m) => m.text)).toEqual(['older', 'newer']);
    expect(batch.cursor).toBe('105');
  });

  it('asks for the latest messages when there is no cursor', async () => {
    const { fetcher, calls } = fakeFetch([{ body: [] }]);
    const batch = await pullDiscord(discordConfig, fetcher);
    expect(calls[0].url).toBe('https://discord.com/api/v10/channels/12345/messages?limit=50');
    expect(batch.cursor).toBe('');
  });

  it('maps auth errors to a clear message without the token', async () => {
    const first = fakeFetch([{ ok: false, status: 401 }]);
    await expect(pullDiscord(discordConfig, first.fetcher)).rejects.toThrow(/did not accept the bot token/);
    const second = fakeFetch([{ ok: false, status: 401 }]);
    await expect(pullDiscord(discordConfig, second.fetcher)).rejects.not.toThrow(new RegExp(DISCORD_TOKEN));
  });

  it('sends one message and refuses a bad channel ID before any network call', async () => {
    const { fetcher, calls } = fakeFetch([{ body: { id: '1' } }]);
    await sendDiscord(discordConfig, fetcher, { chatId: ' 12345 ', text: 'hello' });
    expect(calls[0].url).toBe('https://discord.com/api/v10/channels/12345/messages');
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].init?.headers?.Authorization).toBe(`Bot ${DISCORD_TOKEN}`);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ content: 'hello' });
    const other = fakeFetch([]);
    await expect(sendDiscord(discordConfig, other.fetcher, { chatId: 'abc', text: 'hi' })).rejects.toThrow(/not valid/);
    expect(other.calls).toHaveLength(0);
  });
});

describe('Slack adapter', () => {
  it('validates the bot token and channel ID', () => {
    expect(validateSlackConfig(slackConfig)).toBeNull();
    expect(validateSlackConfig({ ...slackConfig, token: 'nope' })).toMatch(/xoxb/);
    expect(validateSlackConfig({ ...slackConfig, channelId: 'general' })).toMatch(/channel ID/);
  });

  it('parses user messages and ignores bots, edits and join events', () => {
    const parsed = parseSlackMessages([
      { ts: '1700000000.000100', user: 'U1', text: ' hello ' },
      { ts: '1700000001.000100', bot_id: 'B1', text: 'bot' },
      { ts: '1700000002.000100', subtype: 'channel_join', text: 'joined' },
      { ts: '1700000003.000100', user: 'U1', text: '' },
    ], 'C12345');
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      channel: 'slack', chatId: 'C12345', userId: 'U1', text: 'hello', messageId: '1700000000.000100', timestamp: 1700000000000,
    });
  });

  it('pulls history with oldest when a cursor is saved', async () => {
    const { fetcher, calls } = fakeFetch([{ body: { ok: true, messages: [
      { ts: '1700000002.000100', user: 'U1', text: 'newer' },
      { ts: '1700000001.000100', user: 'U1', text: 'older' },
    ] } }]);
    const batch = await pullSlack(slackConfig, fetcher, { cursor: '1700000000.000100' });
    expect(calls[0].url).toBe('https://slack.com/api/conversations.history');
    expect(calls[0].init?.headers?.Authorization).toBe('Bearer xoxb-secret-1234567890');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ channel: 'C12345', limit: 50, oldest: '1700000000.000100' });
    expect(batch.messages.map((m) => m.text)).toEqual(['older', 'newer']);
    expect(batch.cursor).toBe('1700000002.000100');
  });

  it('maps slack error codes to clear messages without the token', async () => {
    const { fetcher } = fakeFetch([{ body: { ok: false, error: 'invalid_auth' } }]);
    await expect(pullSlack(slackConfig, fetcher)).rejects.toThrow(/did not accept the bot token/);
    await expect(pullSlack(slackConfig, fetcher)).rejects.not.toThrow(/xoxb-secret/);
    const limited = fakeFetch([{ body: { ok: false, error: 'ratelimited' } }]);
    await expect(pullSlack(slackConfig, limited.fetcher)).rejects.toThrow(/limiting requests/);
    const channel = fakeFetch([{ body: { ok: false, error: 'not_in_channel' } }]);
    await expect(pullSlack(slackConfig, channel.fetcher)).rejects.toThrow(/not in it/);
  });

  it('sends with chat.postMessage', async () => {
    const { fetcher, calls } = fakeFetch([{ body: { ok: true, ts: '1.2' } }]);
    await sendSlack(slackConfig, fetcher, { chatId: ' C12345 ', text: 'hello' });
    expect(calls[0].url).toBe('https://slack.com/api/chat.postMessage');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ channel: 'C12345', text: 'hello' });
  });
});

describe('WhatsApp adapter', () => {
  const payload = (phoneNumberId: string) => ({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp',
      metadata: { phone_number_id: phoneNumberId },
      contacts: [{ profile: { name: 'Jordan' }, wa_id: '15551234567' }],
      messages: [
        { from: '15551234567', id: 'wamid.1', timestamp: '1767225600', type: 'text', text: { body: ' plan my week ' } },
        { from: '15551234567', id: 'wamid.2', timestamp: '1767225601', type: 'image', image: { id: 'img' } },
      ],
      statuses: [{ id: 'wamid.1', status: 'delivered' }],
    } }] }],
  });

  it('validates the access token and phone number ID', () => {
    expect(validateWhatsAppConfig(whatsappConfig)).toBeNull();
    expect(validateWhatsAppConfig({ ...whatsappConfig, token: 'bad' })).toMatch(/access token/);
    expect(validateWhatsAppConfig({ ...whatsappConfig, phoneNumberId: 'abc' })).toMatch(/phone number ID/);
  });

  it('parses text messages from the webhook and ignores statuses, media and other numbers', () => {
    const messages = parseWhatsAppWebhook(payload('123456'), '123456');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toEqual({
      channel: 'whatsapp', chatId: '15551234567', userId: '15551234567', text: 'plan my week', messageId: 'wamid.1', timestamp: 1767225600000,
    });
    expect(parseWhatsAppWebhook(payload('123456'), '999')).toEqual([]);
    expect(parseWhatsAppWebhook({ hello: 'world' })).toEqual([]);
    expect(parseWhatsAppWebhook(null)).toEqual([]);
  });

  it('sends a text message with the Cloud API and digits-only recipient', async () => {
    const { fetcher, calls } = fakeFetch([{ body: { messages: [{ id: 'wamid.2' }] } }]);
    await sendWhatsApp(whatsappConfig, fetcher, { chatId: '+1 (555) 123-4567', text: 'hello' });
    expect(calls[0].url).toBe('https://graph.facebook.com/v20.0/123456/messages');
    expect(calls[0].init?.headers?.Authorization).toBe(`Bearer ${whatsappConfig.token}`);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      messaging_product: 'whatsapp', recipient_type: 'individual', to: '15551234567', type: 'text', text: { preview_url: false, body: 'hello' },
    });
  });

  it('shows the API detail on a refused message and hides the token on an auth error', async () => {
    const refused = fakeFetch([{ ok: false, status: 400, body: { error: { message: 'Recipient phone number not in allowed list' } } }]);
    await expect(sendWhatsApp(whatsappConfig, refused.fetcher, { chatId: '15551234567', text: 'hi' })).rejects.toThrow(/not in allowed list/);
    const denied = fakeFetch([{ ok: false, status: 401 }]);
    await expect(sendWhatsApp(whatsappConfig, denied.fetcher, { chatId: '15551234567', text: 'hi' })).rejects.toThrow(/did not accept the access token/);
    const deniedAgain = fakeFetch([{ ok: false, status: 401 }]);
    await expect(sendWhatsApp(whatsappConfig, deniedAgain.fetcher, { chatId: '15551234567', text: 'hi' })).rejects.not.toThrow(/EAAsecret/);
  });
});

describe('Signal adapter', () => {
  const envelope = (over: Record<string, unknown> = {}) => ({ envelope: {
    source: '+15551234567', sourceNumber: '+15551234567', sourceUuid: 'uuid-1', timestamp: 1767225600000,
    dataMessage: { timestamp: 1767225600000, message: ' plan my week ' },
    ...over,
  } });

  it('validates the bridge address and account number', () => {
    expect(validateSignalConfig(signalConfig)).toBeNull();
    expect(validateSignalConfig({ ...signalConfig, baseUrl: '' })).toMatch(/bridge address/);
    expect(validateSignalConfig({ ...signalConfig, baseUrl: 'ftp://host' })).toMatch(/http/);
    expect(validateSignalConfig({ ...signalConfig, number: '12345' })).toMatch(/international/);
    expect(signalBaseUrl(' http://127.0.0.1:8080/// ')).toBe('http://127.0.0.1:8080');
  });

  it('parses direct messages and ignores our own, group and empty envelopes', () => {
    const parsed = parseSignalEnvelopes([
      envelope(),
      envelope({ dataMessage: { timestamp: 1767225600001, message: 'mine' }, source: '+15550002222', sourceNumber: '+15550002222' }),
      envelope({ dataMessage: { timestamp: 1767225600002, message: 'group', groupInfo: { groupId: 'g1' } } }),
      envelope({ dataMessage: { timestamp: 1767225600003, message: '   ' } }),
      { envelope: { source: '+15551234567', receiptMessage: { when: 1 } } },
    ], '+15550002222');
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      channel: 'signal', chatId: '+15551234567', userId: 'uuid-1', text: 'plan my week', messageId: '1767225600000-+15551234567', timestamp: 1767225600000,
    });
  });

  it('pulls queued messages from the bridge and keeps the newest timestamp as cursor', async () => {
    const { fetcher, calls } = fakeFetch([{ body: [envelope()] }]);
    const batch = await pullSignal(signalConfig, fetcher);
    expect(calls[0].url).toBe(`http://127.0.0.1:8080/v1/receive/${encodeURIComponent('+15550002222')}`);
    expect(batch.messages).toHaveLength(1);
    expect(batch.cursor).toBe('1767225600000');
    const failed = fakeFetch([{ ok: false, status: 404 }]);
    await expect(pullSignal(signalConfig, failed.fetcher)).rejects.toThrow(/registered in signal-cli/);
  });

  it('sends through the bridge REST send endpoint', async () => {
    const { fetcher, calls } = fakeFetch([{ ok: true, status: 204, body: {} }]);
    await sendSignal(signalConfig, fetcher, { chatId: '+15551234567', text: 'hello' });
    expect(calls[0].url).toBe('http://127.0.0.1:8080/v2/send');
    expect(calls[0].init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ message: 'hello', number: '+15550002222', recipients: ['+15551234567'] });
    const failed = fakeFetch([{ ok: false, status: 400 }]);
    await expect(sendSignal(signalConfig, failed.fetcher, { chatId: '+15551234567', text: 'hi' })).rejects.toThrow(/refused the request/);
  });
});

describe('channel drivers', () => {
  it('binds each channel with its max length and pull mode', () => {
    const { fetcher } = fakeFetch([]);
    expect(createDriver(discordConfig, fetcher)).toMatchObject({ channel: 'discord', pullMode: 'cursor', maxChars: 2000 });
    expect(createDriver(slackConfig, fetcher)).toMatchObject({ channel: 'slack', pullMode: 'cursor', maxChars: 3800 });
    expect(createDriver(whatsappConfig, fetcher)).toMatchObject({ channel: 'whatsapp', pullMode: 'push', maxChars: 4000 });
    expect(createDriver(signalConfig, fetcher)).toMatchObject({ channel: 'signal', pullMode: 'cursor', maxChars: 4000 });
  });

  it('drains webhook messages in time order for the WhatsApp driver', async () => {
    const { fetcher, calls } = fakeFetch([{ body: {} }]);
    const queued = [
      { channel: 'whatsapp' as const, chatId: '1', userId: '1', text: 'later', messageId: 'b', timestamp: 20 },
      { channel: 'whatsapp' as const, chatId: '1', userId: '1', text: 'earlier', messageId: 'a', timestamp: 10 },
    ];
    const driver = createDriver(whatsappConfig, fetcher, { drainInbound: () => queued.splice(0) });
    const batch = await driver.pull(undefined);
    expect(batch.messages.map((m) => m.text)).toEqual(['earlier', 'later']);
    expect((await driver.pull(undefined)).messages).toEqual([]);
    await driver.send('15551234567', 'hello');
    expect(calls[0].url).toBe('https://graph.facebook.com/v20.0/123456/messages');
  });
});
