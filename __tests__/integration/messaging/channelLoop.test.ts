import { createChannelPoller, runChannelLoop, type ChannelLoopOptions } from '../../../src/messaging/channels/loop';
import { buildChannelConfig } from '../../../src/messaging/channels/runtime';
import { useChannels } from '../../../src/messaging/channels/store';
import type { ChannelEntry } from '../../../src/messaging/channels/store';
import type { ChannelDriver, FetchLike } from '../../../src/messaging/channels/types';
import { parseWhatsAppWebhook } from '../../../src/messaging/channels/whatsapp';

const DISCORD_TOKEN = 'discord.bot-secret-token-abcdefghijklmnopqrstuvwxyz';
const WHATSAPP_TOKEN = `EAA${'x'.repeat(24)}`;

const blank = (): ChannelEntry => ({ enabled: false, target: '', account: '', allowed: [], cursor: '', status: '' });

function resetChannels(): void {
  useChannels.setState({
    answer: true, secretVersion: 0,
    entries: { discord: blank(), slack: blank(), whatsapp: blank(), signal: blank() },
  });
}

function loopState(channel: 'discord' | 'whatsapp') {
  return {
    state: () => {
      const current = useChannels.getState();
      const row = current.entries[channel];
      return { enabled: row.enabled, answer: current.answer, cursor: row.cursor, status: row.status };
    },
    setCursor: (cursor: string) => useChannels.getState().setCursor(channel, cursor),
    setStatus: (status: string) => useChannels.getState().setStatus(channel, status),
  };
}

/** A wait that ends the loop if something goes wrong, so a broken test cannot spin forever. */
function guardedWait(controller: AbortController): () => Promise<void> {
  let calls = 0;
  return async () => {
    calls += 1;
    if (calls > 20) controller.abort();
  };
}

describe('Discord channel loop', () => {
  beforeEach(resetChannels);

  it('marks old messages as seen, then answers one new message and posts every part', async () => {
    useChannels.getState().patch('discord', { enabled: true, target: '12345' });
    const config = buildChannelConfig('discord', useChannels.getState().entries.discord, DISCORD_TOKEN);
    expect(config).not.toBeNull();
    const oldMsg = { id: '100', channel_id: '12345', content: 'old message', timestamp: '2026-01-01T00:00:00.000Z', author: { id: 'u1' } };
    const newMsg = { id: '105', channel_id: '12345', content: 'plan my week', timestamp: '2026-01-02T00:00:00.000Z', author: { id: 'u1' } };
    const botMsg = { id: '104', channel_id: '12345', content: 'bot echo', timestamp: '2026-01-02T00:00:00.000Z', author: { id: 'b1', bot: true } };
    const gets: string[] = [];
    const posts: string[] = [];
    let authHeaders: Array<string | undefined> = [];
    const fetcher: FetchLike = async (url, init) => {
      if (init?.method === 'POST') {
        posts.push(String(JSON.parse(String(init.body)).content));
        authHeaders = [...authHeaders, init.headers?.Authorization];
        return { ok: true, status: 200, json: async () => ({ id: '200' }) };
      }
      gets.push(url);
      const body = url.includes('after=100') ? [oldMsg, newMsg, botMsg] : [oldMsg];
      return { ok: true, status: 200, json: async () => body };
    };
    const controller = new AbortController();
    const kept: string[] = [];
    const opts: ChannelLoopOptions = {
      config: config!,
      fetcher,
      signal: controller.signal,
      ...loopState('discord'),
      ask: async (text: string) => {
        controller.abort();
        return `Plan for ${text}`;
      },
      keep: (question, answer) => { kept.push(`${question} -> ${answer}`); },
      offGrid: () => false,
      wait: guardedWait(controller),
    };
    await runChannelLoop(opts);
    expect(gets).toHaveLength(2);
    expect(gets[0]).toBe('https://discord.com/api/v10/channels/12345/messages?limit=50');
    expect(gets[1]).toBe('https://discord.com/api/v10/channels/12345/messages?limit=50&after=100');
    expect(posts).toEqual(['Got it. Atlantis is writing an answer on your computer.', 'Plan for plan my week']);
    expect(authHeaders).toEqual([`Bot ${DISCORD_TOKEN}`, `Bot ${DISCORD_TOKEN}`]);
    expect(kept).toEqual(['plan my week -> Plan for plan my week']);
    expect(useChannels.getState().entries.discord.cursor).toBe('105');
    expect(useChannels.getState().entries.discord.status).toBe('Connected to Discord.');
  });

  it('pauses on off-grid mode without reading the channel', async () => {
    useChannels.getState().patch('discord', { enabled: true, target: '12345' });
    const config = buildChannelConfig('discord', useChannels.getState().entries.discord, DISCORD_TOKEN)!;
    const fetcher = jest.fn(async () => ({ ok: true, status: 200, json: async () => [] })) as unknown as FetchLike;
    const controller = new AbortController();
    const opts: ChannelLoopOptions = {
      config,
      fetcher,
      signal: controller.signal,
      ...loopState('discord'),
      ask: async () => 'never',
      keep: () => undefined,
      offGrid: () => true,
      wait: async () => { controller.abort(); },
    };
    await runChannelLoop(opts);
    expect(fetcher).not.toHaveBeenCalled();
    expect(useChannels.getState().entries.discord.status).toBe('Paused: off-grid mode is on.');
  });
});

describe('WhatsApp channel loop', () => {
  beforeEach(resetChannels);

  it('answers only the allowlisted number from a webhook payload and sends through the Cloud API', async () => {
    useChannels.getState().patch('whatsapp', { enabled: true, target: '123456', allowed: ['+1 (555) 123-4567'] });
    const config = buildChannelConfig('whatsapp', useChannels.getState().entries.whatsapp, WHATSAPP_TOKEN);
    expect(config).toMatchObject({ allowed: ['15551234567'] });
    const queue = parseWhatsAppWebhook({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: {
        metadata: { phone_number_id: '123456' },
        messages: [
          { from: '15559998888', id: 'wamid.stranger', timestamp: '1767225600', type: 'text', text: { body: 'let me in' } },
          { from: '15551234567', id: 'wamid.ok', timestamp: '1767225601', type: 'text', text: { body: 'file my return' } },
        ],
      } }] }],
    }, '123456');
    const posts: Array<{ url: string; to: string; text: string; auth?: string }> = [];
    const fetcher: FetchLike = async (url, init) => {
      const body = JSON.parse(String(init?.body));
      posts.push({ url, to: body.to, text: body.text.body, auth: init?.headers?.Authorization });
      return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.reply' }] }) };
    };
    const controller = new AbortController();
    const opts: ChannelLoopOptions = {
      config: config!,
      fetcher,
      signal: controller.signal,
      ...loopState('whatsapp'),
      drainInbound: () => queue.splice(0),
      ask: async (text: string) => {
        controller.abort();
        return `Working on: ${text}`;
      },
      keep: () => undefined,
      offGrid: () => false,
      wait: guardedWait(controller),
    };
    await runChannelLoop(opts);
    expect(posts.map((p) => p.to)).toEqual(['15551234567', '15551234567']);
    expect(posts.map((p) => p.text)).toEqual(['Got it. Atlantis is writing an answer on your computer.', 'Working on: file my return']);
    expect(posts.every((p) => p.url === 'https://graph.facebook.com/v20.0/123456/messages')).toBe(true);
    expect(posts.every((p) => p.auth === `Bearer ${WHATSAPP_TOKEN}`)).toBe(true);
    expect(queue).toHaveLength(0);
    expect(useChannels.getState().entries.whatsapp.status).toBe('Connected to WhatsApp.');
  });
});

describe('channel poller allowlist and dedupe', () => {
  it('ignores a chat that is not allowed and never answers the same message twice', async () => {
    const sent: string[] = [];
    const message = { channel: 'discord' as const, chatId: '999', userId: 'u1', text: 'hi', messageId: 'm1', timestamp: 10 };
    const driver: ChannelDriver = {
      channel: 'discord', pullMode: 'cursor', maxChars: 2000,
      pull: async () => ({ messages: [message], cursor: 'm1' }),
      send: async (_chatId, text) => { sent.push(text); },
    };
    const ask = jest.fn(async () => 'hello');
    const poller = createChannelPoller({
      driver, channel: 'discord', allowed: ['12345'], answer: () => true, status: () => '',
      cursor: () => '0', setCursor: () => undefined, ask, keep: () => undefined,
    });
    await expect(poller.poll()).resolves.toEqual({ handled: 0, ignored: 1 });
    await expect(poller.poll()).resolves.toEqual({ handled: 0, ignored: 0 });
    expect(sent).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
  });
});
