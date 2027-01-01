/** End-to-end channel flows through the shared registry, signature check and approval policy with mocked transports. */
import { CHANNEL_ADAPTERS, CHANNEL_CATALOG, channelAdapterFor } from '../../../src/channelPlugins/registry';
import { handleInbound, sendThroughChannel } from '../../../src/channelPlugins/policy';
import { hmacHex } from '../../../src/channelPlugins/security';
import type { ChannelRuntime, SlackChannelConfig, WhatsAppChannelConfig, EmailChannelConfig } from '../../../src/channelPlugins/types';

const NOW = 1_700_000_010_000;
const SECRETS: Record<string, string> = {
  'slack-token': 'xoxb-integration-token', 'slack-sign': 'slack-integration-secret',
  'wa-token': 'wa-integration-token', 'wa-secret': 'wa-integration-secret', 'wa-verify': 'verify-integration',
  'mail-secret': 'mail-integration-secret',
};
const runtime = (fetchImpl: typeof fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => '{}' }) as Response)): ChannelRuntime => ({
  fetch: fetchImpl, now: () => NOW, getSecret: async (ref) => SECRETS[ref] ?? null,
});

it('registers every channel with matching metadata and permissions', () => {
  expect(CHANNEL_ADAPTERS.map((adapter) => adapter.kind).sort()).toEqual(['discord', 'email', 'signal', 'slack', 'teams', 'whatsapp']);
  for (const adapter of CHANNEL_ADAPTERS) {
    expect(channelAdapterFor(adapter.kind)).toBe(adapter);
    const info = CHANNEL_CATALOG.find((item) => item.kind === adapter.kind);
    expect(info).toBeTruthy();
    expect(info?.permissions).toEqual(adapter.permissions);
    expect(info?.setup.length).toBeGreaterThan(10);
  }
  expect(() => channelAdapterFor('unknown' as any)).toThrow(/No adapter/);
});

it('runs a signed Slack event through inbound policy and an approved reply through the send policy', async () => {
  const config: SlackChannelConfig = {
    id: 'slack-int', kind: 'slack', label: 'Team Slack', enabled: true, permissions: ['receive', 'send'],
    allowedChannels: ['C1'], allowedUsers: ['U1'], requireMention: true, botUserId: 'B1', botTokenRef: 'slack-token', signingSecretRef: 'slack-sign',
  };
  const event = JSON.stringify({ type: 'event_callback', event: { type: 'app_mention', user: 'U1', channel: 'C1', text: '<@B1> status', ts: '1700000000.5', channel_type: 'channel' } });
  const ts = Math.floor(NOW / 1000);
  const signed = `v0:${ts}:${event}`;
  const headers = { 'x-slack-request-timestamp': String(ts), 'x-slack-signature': `v0=${hmacHex(SECRETS['slack-sign'], signed)}` };
  const inbound = await handleInbound(channelAdapterFor('slack'), config, headers, event, runtime());
  expect(inbound.status).toBe('ok');
  expect(inbound.messages[0].text).toContain('status');

  const fetchMock = jest.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, ts: '1700000001.1' }) }) as Response);
  const blocked = await sendThroughChannel(channelAdapterFor('slack'), config, { channelId: 'C1', text: 'All green', threadId: '1700000000.5' }, runtime(fetchMock as any));
  expect(blocked.ok).toBe(false);
  const sent = await sendThroughChannel(channelAdapterFor('slack'), config, { channelId: 'C1', text: 'All green', threadId: '1700000000.5' }, runtime(fetchMock as any), { approved: true });
  expect(sent).toMatchObject({ ok: true, result: { ok: true, messageId: '1700000001.1' } });
});

it('completes the WhatsApp webhook challenge and a signed inbound message', async () => {
  const config: WhatsAppChannelConfig = {
    id: 'wa-int', kind: 'whatsapp', label: 'WhatsApp', enabled: true, permissions: ['receive', 'send'],
    phoneNumberId: 'PN1', accessTokenRef: 'wa-token', appSecretRef: 'wa-secret', verifyTokenRef: 'wa-verify',
  };
  const adapter = channelAdapterFor('whatsapp');
  const handshake = await handleInbound(adapter, config, {}, '', runtime(), { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-integration', 'hub.challenge': 'ok-123' });
  expect(handshake).toMatchObject({ status: 'challenge', challenge: 'ok-123' });
  const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '15550001', id: 'wamid.int', text: { body: 'hello' }, timestamp: '1700000000' }] } }] }] });
  const signature = `sha256=${hmacHex(SECRETS['wa-secret'], body)}`;
  const result = await handleInbound(adapter, config, { 'x-hub-signature-256': signature }, body, runtime());
  expect(result.status).toBe('ok');
  expect(result.messages[0].text).toBe('hello');
});

it('reads a signed email bridge payload and applies the sender allowlist', async () => {
  const config: EmailChannelConfig = {
    id: 'mail-int', kind: 'email', label: 'Support inbox', enabled: true, permissions: ['receive', 'send'],
    allowedUsers: ['sam@example.com'], bridgeUrl: 'https://mail.example/bridge', inboxAddress: 'atlas@example.com', bridgeSecretRef: 'mail-secret',
  };
  const body = JSON.stringify({ raw: 'From: Sam <sam@example.com>\r\nTo: atlas@example.com\r\nSubject: Help\r\nMessage-ID: <int@example>\r\n\r\nPlease help' });
  const ts = String(Math.floor(NOW / 1000));
  const signedBody = `${ts}.${body}`;
  const headers = { 'x-atlas-timestamp': ts, 'x-atlas-signature': `sha256=${hmacHex(SECRETS['mail-secret'], signedBody)}` };
  const result = await handleInbound(channelAdapterFor('email'), config, headers, body, runtime());
  expect(result.status).toBe('ok');
  expect(result.messages[0]).toMatchObject({ senderId: 'sam@example.com', text: 'Please help' });
  const blocked = await handleInbound(channelAdapterFor('email'), { ...config, id: 'mail-int-blocked', allowedUsers: ['other@example.com'] }, headers, body, runtime());
  expect(blocked.status).toBe('rejected');
  expect(blocked.reason).toMatch(/allowlist/i);
});
