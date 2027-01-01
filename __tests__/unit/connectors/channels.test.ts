import { hmacHex, resetWebhookReplayCache, verifyDiscordSignatureDefault, verifyTimestampedHmac } from '../../../src/channelPlugins/security';
import { handleInbound, sendThroughChannel, checkInboundPolicy } from '../../../src/channelPlugins/policy';
import { normalizeAdminPolicy } from '../../../src/admin/policy';
import { slackChannelAdapter, verifySlackSignature } from '../../../src/channelPlugins/slack';
import { discordChannelAdapter } from '../../../src/channelPlugins/discord';
import { whatsappChannelAdapter } from '../../../src/channelPlugins/whatsapp';
import { signalChannelAdapter } from '../../../src/channelPlugins/signal';
import { teamsChannelAdapter } from '../../../src/channelPlugins/teams';
import { emailChannelAdapter, parseRfc822 } from '../../../src/channelPlugins/email';
import type {
  ChannelConfig, ChannelRuntime, DiscordChannelConfig, EmailChannelConfig, SignalChannelConfig,
  SlackChannelConfig, TeamsChannelConfig, WhatsAppChannelConfig,
} from '../../../src/channelPlugins/types';

const NOW = 1_700_000_010_000;
const TS = String(Math.floor(NOW / 1000));

beforeEach(() => { resetWebhookReplayCache(); });

function timestampedSignature(secret: string, body: string, timestamp = TS): string {
  const signed = `${timestamp}.${body}`;
  return `sha256=${hmacHex(secret, signed)}`;
}
const SECRETS: Record<string, string> = {
  'slack-token': 'xoxb-secret-slack-token', 'slack-sign': 'slack-signing-secret',
  'discord-token': 'discord-secret-token', 'wa-token': 'wa-secret-token', 'wa-secret': 'wa-app-secret',
  'wa-verify': 'verify-me', 'signal-token': 'signal-secret-token', 'teams-secret': 'teams-relay-secret',
  'mail-token': 'mail-secret-token', 'mail-secret': 'mail-bridge-secret',
};

function response(body: unknown, status = 200, ok = status < 400) {
  return { ok, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) } as Response;
}

function runtime(fetchImpl: typeof fetch = jest.fn(async () => response({})), extra: Partial<ChannelRuntime> = {}): ChannelRuntime {
  return {
    fetch: fetchImpl, now: () => NOW,
    getSecret: async (ref) => SECRETS[ref] ?? null,
    ...extra,
  };
}

const base = { label: 'Test', enabled: true, permissions: ['receive', 'send'] as const };

const slack: SlackChannelConfig = {
  ...base, id: 'slack-1', kind: 'slack', permissions: ['receive', 'send'], allowedChannels: ['C1'], allowedUsers: ['U1'],
  requireMention: true, botUserId: 'B1', botTokenRef: 'slack-token', signingSecretRef: 'slack-sign',
};

function slackSignature(secret: string, timestamp: number, body: string): string {
  const signed = `v0:${timestamp}:${body}`;
  return `v0=${hmacHex(secret, signed)}`;
}

function slackHeaders(body: string, timestamp = Math.floor(NOW / 1000)): Record<string, string> {
  return {
    'x-slack-request-timestamp': String(timestamp),
    'x-slack-signature': slackSignature(SECRETS['slack-sign'], timestamp, body),
  };
}

describe('Slack adapter', () => {
  it('checks signatures for freshness and value', () => {
    const body = '{"type":"event_callback"}';
    const ts = Math.floor(NOW / 1000);
    expect(verifySlackSignature({ signingSecret: 'secret', signature: slackSignature('secret', ts, body), timestamp: String(ts), body, now: NOW })).toEqual({ ok: true });
    expect(verifySlackSignature({ signingSecret: 'secret', signature: 'v0=bad', timestamp: String(ts), body, now: NOW }).ok).toBe(false);
    expect(verifySlackSignature({ signingSecret: 'secret', signature: slackSignature('secret', ts, body), timestamp: String(ts - 600), body, now: NOW }).ok).toBe(false);
  });

  it('accepts a signed mention, ignores a group message without a mention, and handles a challenge and allowlist', async () => {
    const r = runtime();
    const event = JSON.stringify({ type: 'event_callback', event: { type: 'app_mention', user: 'U1', channel: 'C1', text: 'hello <@B1>', ts: '1700000000.1', channel_type: 'channel' } });
    const accepted = await handleInbound(slackChannelAdapter, slack, slackHeaders(event), event, r);
    expect(accepted.status).toBe('ok');
    expect(accepted.messages[0].mentionsSelf).toBe(true);

    const plain = JSON.stringify({ type: 'event_callback', event: { type: 'message', user: 'U1', channel: 'C1', text: 'no mention', ts: '2', channel_type: 'channel' } });
    expect((await handleInbound(slackChannelAdapter, slack, slackHeaders(plain), plain, r)).status).toBe('ignored');

    const direct = JSON.stringify({ type: 'event_callback', event: { type: 'message', user: 'U1', channel: 'C1', text: 'direct', ts: '3', channel_type: 'im' } });
    expect((await handleInbound(slackChannelAdapter, slack, slackHeaders(direct), direct, r)).status).toBe('ok');

    const stranger = JSON.stringify({ type: 'event_callback', event: { type: 'message', user: 'U9', channel: 'C1', text: 'hi', ts: '4', channel_type: 'im' } });
    const rejected = await handleInbound(slackChannelAdapter, slack, slackHeaders(stranger), stranger, r);
    expect(rejected.status).toBe('rejected');
    expect(rejected.reason).toMatch(/allowlist/i);

    const bot = JSON.stringify({ type: 'event_callback', event: { type: 'message', user: 'U1', channel: 'C1', text: 'bot', bot_id: 'B2', ts: '5' } });
    expect((await handleInbound(slackChannelAdapter, slack, slackHeaders(bot), bot, r)).status).toBe('ignored');

    const challenge = JSON.stringify({ type: 'url_verification', challenge: 'abc' });
    const result = await handleInbound(slackChannelAdapter, slack, slackHeaders(challenge), challenge, r);
    expect(result).toMatchObject({ status: 'challenge', challenge: 'abc' });

    const bad = await handleInbound(slackChannelAdapter, slack, { ...slackHeaders(event), 'x-slack-signature': 'v0=wrong' }, event, r);
    expect(bad.status).toBe('rejected');
    expect(bad.reason).toMatch(/signature/i);
  });

  it('sends only after approval and never leaks the token in errors', async () => {
    const fetchMock = jest.fn(async () => response({ ok: true, ts: '123.4' }));
    const sent = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hello', threadId: '111.2' }, runtime(fetchMock as any));
    expect(sent.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    const approved = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hello', threadId: '111.2' }, runtime(fetchMock as any), { approved: true });
    expect(approved).toMatchObject({ ok: true, result: { ok: true, messageId: '123.4' } });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://slack.com/api/chat.postMessage');
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRETS['slack-token']}`);
    expect(JSON.parse(String(call[1].body))).toMatchObject({ channel: 'C1', text: 'hello', thread_ts: '111.2' });

    const failing = jest.fn(async () => { throw new Error(`network failed with ${SECRETS['slack-token']}`); });
    const failed = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hello' }, runtime(failing as any), { approved: true });
    expect(failed.ok).toBe(false);
    expect(failed.reason).not.toContain(SECRETS['slack-token']);
    expect(failed.reason).toContain('[secret]');
  });
});

describe('Discord adapter', () => {
  const config: DiscordChannelConfig = {
    ...base, id: 'discord-1', kind: 'discord', permissions: ['receive', 'send'], allowedChannels: ['C1'],
    requireMention: true, botUserId: 'B1', botTokenRef: 'discord-token', applicationPublicKey: 'public-key',
  };
  const logger = (value: string) => ({ type: 'MESSAGE_CREATE', d: { id: 'm1', channel_id: 'C1', guild_id: 'G1', content: value, author: { id: 'U1', username: 'Sam' } } });
  const headers = { 'x-signature-ed25519': 'good', 'x-signature-timestamp': TS };

  it('verifies Ed25519 through the injected check and parses messages and interactions', async () => {
    const verify = jest.fn(async (key: string, sig: string, ts: string, body: string) => key === 'public-key' && sig === 'good' && ts === TS && body.length > 0);
    const r = runtime(undefined, { verifyDiscordSignature: verify });
    const mention = JSON.stringify(logger('<@B1> hello'));
    expect((await handleInbound(discordChannelAdapter, config, headers, mention, r)).status).toBe('ok');
    expect((await handleInbound(discordChannelAdapter, config, headers, mention, r)).status).toBe('rejected');
    expect((await handleInbound(discordChannelAdapter, config, headers, mention, runtime(undefined, { verifyDiscordSignature: async () => false }))).status).toBe('rejected');
    expect((await handleInbound(discordChannelAdapter, config, { ...headers, 'x-signature-timestamp': String(Number(TS) - 600) }, mention, runtime(undefined, { verifyDiscordSignature: verify }))).reason).toMatch(/old/i);

    const plain = JSON.stringify(logger('hello'));
    expect((await handleInbound(discordChannelAdapter, config, headers, plain, r)).status).toBe('ignored');

    const botBody = JSON.stringify({ type: 'MESSAGE_CREATE', d: { id: 'm2', channel_id: 'C1', guild_id: 'G1', content: 'bot', author: { id: 'B2', bot: true } } });
    expect((await handleInbound(discordChannelAdapter, config, headers, botBody, r)).status).toBe('ignored');

    const interaction = JSON.stringify({ type: 2, id: 'i1', channel_id: 'C1', guild_id: 'G1', member: { user: { id: 'U1', username: 'Sam' } }, data: { name: 'ping', options: [{ value: 'hello' }] } });
    const parsed = await handleInbound(discordChannelAdapter, config, headers, interaction, r);
    expect(parsed.status).toBe('ok');
    expect(parsed.messages[0].text).toBe('/ping hello');
  });

  it('fails closed in the default Ed25519 check when the key or crypto support is invalid', async () => {
    await expect(verifyDiscordSignatureDefault('not-base64', 'bad', TS, '{}')).resolves.toBe(false);
    await expect(verifyDiscordSignatureDefault('AAAA', '', TS, '{}')).resolves.toBe(false);
  });

  it('sends with the bot header and handles an HTTP failure', async () => {
    const fetchMock = jest.fn(async () => response({ id: 'msg-1' }));
    const sent = await sendThroughChannel(discordChannelAdapter, config, { channelId: 'C1', text: 'hello', replyToId: 'm0' }, runtime(fetchMock as any), { approved: true });
    expect(sent).toMatchObject({ ok: true, result: { ok: true, messageId: 'msg-1' } });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://discord.com/api/v10/channels/C1/messages');
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Bot ${SECRETS['discord-token']}`);
    expect(JSON.parse(String(call[1].body))).toMatchObject({ content: 'hello', message_reference: { message_id: 'm0' } });

    const failed = jest.fn(async () => response('nope', 500, false));
    const result = await sendThroughChannel(discordChannelAdapter, config, { channelId: 'C1', text: 'hello' }, runtime(failed as any), { approved: true });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('HTTP 500');
  });
});

describe('WhatsApp adapter', () => {
  const config: WhatsAppChannelConfig = {
    ...base, id: 'wa-1', kind: 'whatsapp', permissions: ['receive', 'send'], allowedChannels: ['15550001'],
    phoneNumberId: 'PN1', accessTokenRef: 'wa-token', appSecretRef: 'wa-secret', verifyTokenRef: 'wa-verify',
  };

  it('verifies the webhook challenge and HMAC signature, and parses incoming messages', async () => {
    const r = runtime();
    const challenge = await handleInbound(whatsappChannelAdapter, config, {}, '', r, { 'hub.mode': 'subscribe', 'hub.verify_token': 'verify-me', 'hub.challenge': 'challenge-1' });
    expect(challenge).toMatchObject({ status: 'challenge', challenge: 'challenge-1' });
    const wrongToken = await handleInbound(whatsappChannelAdapter, config, {}, '', r, { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'challenge-1' });
    expect(wrongToken.status).toBe('rejected');

    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '15550001', id: 'wamid.1', timestamp: '1700000000', text: { body: 'hello' }, profile: { name: 'Sam' } }] } }] }] });
    const headers = { 'x-hub-signature-256': `sha256=${hmacHex(SECRETS['wa-secret'], body)}` };
    const accepted = await handleInbound(whatsappChannelAdapter, config, headers, body, r);
    expect(accepted.status).toBe('ok');
    expect(accepted.messages[0]).toMatchObject({ senderId: '15550001', text: 'hello', mentionsSelf: true });
    expect((await handleInbound(whatsappChannelAdapter, config, { 'x-hub-signature-256': 'sha256=bad' }, body, r)).status).toBe('rejected');
    expect((await handleInbound(whatsappChannelAdapter, config, {}, body, r)).status).toBe('rejected');

    const blocked = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '15559999', id: 'wamid.2', text: { body: 'hello' } }] } }] }] });
    const blockedHeaders = { 'x-hub-signature-256': `sha256=${hmacHex(SECRETS['wa-secret'], blocked)}` };
    expect((await handleInbound(whatsappChannelAdapter, config, blockedHeaders, blocked, r)).status).toBe('rejected');
  });

  it('sends through the Graph endpoint after approval and keeps errors safe', async () => {
    const fetchMock = jest.fn(async () => response({ messages: [{ id: 'wamid.sent' }] }));
    const sent = await sendThroughChannel(whatsappChannelAdapter, config, { channelId: '15550001', text: 'hello' }, runtime(fetchMock as any), { approved: true });
    expect(sent).toMatchObject({ ok: true, result: { ok: true, messageId: 'wamid.sent' } });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://graph.facebook.com/v20.0/PN1/messages');
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRETS['wa-token']}`);
    expect(JSON.parse(String(call[1].body))).toMatchObject({ to: '15550001', type: 'text', text: { body: 'hello' } });

    const missing = await whatsappChannelAdapter.health({ ...config, accessTokenRef: 'missing-ref' }, runtime());
    expect(missing.state).toBe('needs-setup');
  });
});

describe('Signal adapter', () => {
  const config: SignalChannelConfig = {
    ...base, id: 'signal-1', kind: 'signal', permissions: ['receive', 'send'], allowedChannels: ['G1'],
    requireMention: true, bridgeUrl: 'https://signal.local:8080/', accountNumber: '+15550001111', bridgeTokenRef: 'signal-token',
  };

  it('checks the bridge token, parses JSON-RPC envelopes and applies mention rules', async () => {
    const headers = { 'x-atlas-bridge-token': SECRETS['signal-token'] };
    const envelope = { jsonrpc: '2.0', method: 'receive', params: { envelope: { sourceNumber: 'U1', sourceName: 'Sam', id: 'sig-1', dataMessage: { message: 'hello @+15550001111', timestamp: 1700000000000, groupInfo: { groupId: 'G1' } } } } };
    const body = JSON.stringify(envelope);
    const accepted = await handleInbound(signalChannelAdapter, config, headers, body, runtime());
    expect(accepted.status).toBe('ok');
    expect(accepted.messages[0]).toMatchObject({ channelId: 'G1', senderId: 'U1', mentionsSelf: true, isGroup: true });
    expect((await handleInbound(signalChannelAdapter, { ...config, requireMention: true }, headers, JSON.stringify({ sourceNumber: 'U1', id: 'sig-2', dataMessage: { message: 'no mention', groupInfo: { groupId: 'G1' } } }), runtime())).status).toBe('ignored');
    expect((await handleInbound(signalChannelAdapter, config, { 'x-atlas-bridge-token': 'wrong' }, body, runtime())).status).toBe('rejected');
  });

  it('sends through the bridge after approval', async () => {
    const fetchMock = jest.fn(async () => response({ timestamp: '1700000000123' }));
    const sent = await sendThroughChannel(signalChannelAdapter, config, { channelId: 'G1', text: 'hello' }, runtime(fetchMock as any), { approved: true });
    expect(sent).toMatchObject({ ok: true, result: { ok: true, messageId: '1700000000123' } });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://signal.local:8080/v2/send');
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRETS['signal-token']}`);
    expect(JSON.parse(String(call[1].body))).toMatchObject({ message: 'hello', number: '+15550001111', recipients: ['G1'] });
  });
});

describe('Microsoft Teams adapter', () => {
  const config: TeamsChannelConfig = {
    ...base, id: 'teams-1', kind: 'teams', permissions: ['receive', 'send'], allowedChannels: ['conv1'],
    requireMention: true, botUserId: 'BOT1', relayWebhookUrl: 'https://teams.relay/send', relaySecretRef: 'teams-secret',
  };
  const activity = (conversationType: string, text: string, entities?: unknown[]) => JSON.stringify({
    type: 'message', id: 'act-1', from: { id: 'U1', name: 'Sam' }, conversation: { id: 'conv1', conversationType },
    text, timestamp: '2027-01-01T10:00:00.000Z',
    entities: entities ?? (text.includes('<at>BOT1</at>') ? [{ type: 'mention', mentioned: { id: 'BOT1' } }] : []),
  });
  const signed = (body: string, timestamp = TS) => ({ 'x-atlas-timestamp': timestamp, 'x-atlas-signature': timestampedSignature(SECRETS['teams-secret'], body, timestamp) });

  it('uses the injected verifier or relay HMAC, and parses group mention rules', async () => {
    const body = activity('groupChat', '<at>BOT1</at> hello');
    const ok = await handleInbound(teamsChannelAdapter, config, { 'x-test': 'ok' }, body, runtime(undefined, { verifyTeamsAuth: async (headers) => headers['x-test'] === 'ok' }));
    expect(ok.status).toBe('ok');
    expect(ok.messages[0]).toMatchObject({ channelId: 'conv1', senderId: 'U1', mentionsSelf: true, isGroup: true });

    expect((await handleInbound(teamsChannelAdapter, config, signed(body), body, runtime())).status).toBe('ok');
    expect((await handleInbound(teamsChannelAdapter, config, signed(body), body, runtime())).reason).toMatch(/already processed/i);
    expect((await handleInbound(teamsChannelAdapter, config, { ...signed(body), 'x-atlas-signature': 'sha256=bad' }, body, runtime())).status).toBe('rejected');
    expect((await handleInbound(teamsChannelAdapter, config, {}, body, runtime())).status).toBe('rejected');
    expect((await handleInbound(teamsChannelAdapter, config, { ...signed(body), 'x-atlas-timestamp': String(Number(TS) - 600) }, body, runtime())).reason).toMatch(/old/i);

    const plain = activity('groupChat', 'no mention');
    expect((await handleInbound(teamsChannelAdapter, config, signed(plain), plain, runtime())).status).toBe('ignored');
    const otherMention = activity('groupChat', '<at>OTHER</at> hello', [{ type: 'mention', mentioned: { id: 'OTHER' } }]);
    expect((await handleInbound(teamsChannelAdapter, config, signed(otherMention), otherMention, runtime())).status).toBe('ignored');
    const direct = activity('personal', 'hello');
    expect((await handleInbound(teamsChannelAdapter, config, signed(direct), direct, runtime())).status).toBe('ok');
  });

  it('replies through an injected connector or the relay webhook', async () => {
    const reply = jest.fn(async () => ({ ok: true, messageId: 'reply-1' }));
    const injected = await sendThroughChannel(teamsChannelAdapter, config, { channelId: 'conv1', text: 'hello' }, runtime(undefined, { teamsReply: reply }), { approved: true });
    expect(injected).toMatchObject({ ok: true, result: { ok: true, messageId: 'reply-1' } });
    expect(reply).toHaveBeenCalledTimes(1);

    const fetchMock = jest.fn(async () => response({ id: 'relay-1' }));
    const sent = await sendThroughChannel(teamsChannelAdapter, config, { channelId: 'conv1', text: 'hello' }, runtime(fetchMock as any), { approved: true });
    expect(sent).toMatchObject({ ok: true, result: { ok: true, messageId: 'relay-1' } });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://teams.relay/send');
    expect(JSON.parse(String(call[1].body))).toMatchObject({ channelId: 'conv1', text: 'hello' });
  });
});

describe('Email adapter and RFC822 parsing', () => {
  const config: EmailChannelConfig = {
    ...base, id: 'mail-1', kind: 'email', permissions: ['receive', 'send'], allowedUsers: ['sam@example.com'],
    bridgeUrl: 'https://mail.bridge/', inboxAddress: 'atlas@example.com', bridgeTokenRef: 'mail-token', bridgeSecretRef: 'mail-secret',
  };

  it('parses headers, multipart text, quoted-printable and HTML safely', () => {
    const raw = [
      'From: Sam <Sam@Example.com>', 'To: atlas@example.com', 'Subject: =?UTF-8?Q?Hello_=E2=9C=93?=',
      'Message-ID: <msg-1@example.com>', 'Date: Fri, 01 Jan 2027 10:00:00 +0000', 'Content-Type: multipart/alternative; boundary="b1"', '',
      '--b1', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '', 'Hello=20Sam=0Aline=', 'two', '--b1',
      'Content-Type: text/html; charset=UTF-8', '', '<p>Hello <b>Sam</b></p><script>bad()</script>', '--b1--',
    ].join('\r\n');
    const parsed = parseRfc822(raw);
    expect(parsed.fromEmail).toBe('sam@example.com');
    expect(parsed.fromName).toBe('Sam');
    expect(parsed.subject).toContain('Hello');
    expect(parsed.text).toContain('Hello Sam');
    expect(parsed.text).toContain('linetwo');
    expect(parsed.text).not.toContain('bad()');
    const html = parseRfc822('From: a@b.c\nSubject: Hi\nContent-Type: text/html\n\n<p>One</p><p>Two &amp; Three</p>');
    expect(html.text).toBe('One\nTwo & Three');
  });

  it('decodes multibyte UTF-8 in quoted-printable, base64 and encoded headers', () => {
    const quoted = parseRfc822([
      'From: Sam <sam@example.com>', 'Subject: =?UTF-8?Q?Caf=C3=A9_=E4=BD=A0=E5=A5=BD?=',
      'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '',
      'Caf=C3=A9 =E4=BD=A0=E5=A5=BD =F0=9F=98=80',
    ].join('\r\n'));
    expect(quoted.subject).toBe('Café 你好');
    expect(quoted.text).toBe('Café 你好 😀');

    const base64Body = Buffer.from('Grüße 世界 🚀', 'utf8').toString('base64');
    const encoded = parseRfc822([
      'From: Sam <sam@example.com>', 'Subject: =?UTF-8?B?5L2g5aW9?=',
      'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', base64Body,
    ].join('\r\n'));
    expect(encoded.subject).toBe('你好');
    expect(encoded.text).toBe('Grüße 世界 🚀');
  });

  it('verifies the bridge signature and sender allowlist, and sends through the bridge', async () => {
    const raw = 'From: sam@example.com\r\nTo: atlas@example.com\r\nSubject: Hi\r\nMessage-ID: <m1@example.com>\r\n\r\nHello there';
    const body = JSON.stringify({ raw });
    const signed = (value: string, timestamp = TS) => ({ 'x-atlas-timestamp': timestamp, 'x-atlas-signature': timestampedSignature(SECRETS['mail-secret'], value, timestamp) });
    const accepted = await handleInbound(emailChannelAdapter, config, signed(body), body, runtime());
    expect(accepted.status).toBe('ok');
    expect(accepted.messages[0]).toMatchObject({ senderId: 'sam@example.com', text: 'Hello there', isDirect: true });
    expect((await handleInbound(emailChannelAdapter, config, signed(body), body, runtime())).reason).toMatch(/already processed/i);

    const blockedBody = JSON.stringify({ raw: raw.replace('sam@example.com', 'other@example.com') });
    const blocked = await handleInbound(emailChannelAdapter, config, signed(blockedBody), blockedBody, runtime());
    expect(blocked.status).toBe('rejected');
    expect(blocked.reason).toMatch(/allowlist/i);
    expect((await handleInbound(emailChannelAdapter, config, {}, body, runtime())).status).toBe('rejected');
    expect((await handleInbound(emailChannelAdapter, config, { ...signed(body), 'x-atlas-timestamp': String(Number(TS) - 600) }, body, runtime())).reason).toMatch(/old/i);
    expect((await handleInbound(emailChannelAdapter, config, { 'x-atlas-timestamp': TS, 'x-atlas-signature': `sha256=${hmacHex(SECRETS['mail-secret'], body)}` }, body, runtime())).status).toBe('rejected');
    expect((await handleInbound(emailChannelAdapter, { ...config, bridgeSecretRef: undefined, allowUnsignedBridge: true }, {}, body, runtime())).status).toBe('ok');

    const fetchMock = jest.fn(async () => response({ messageId: '<sent@example.com>' }));
    const sent = await sendThroughChannel(emailChannelAdapter, config, { channelId: 'sam@example.com', text: 'Reply body', subject: 'Re: Hi', replyToId: '<m1@example.com>' }, runtime(fetchMock as any), { approved: true });
    expect(sent).toMatchObject({ ok: true, result: { ok: true, messageId: '<sent@example.com>' } });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://mail.bridge/send');
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRETS['mail-token']}`);
    expect(JSON.parse(String(call[1].body))).toMatchObject({ from: 'atlas@example.com', to: 'sam@example.com', subject: 'Re: Hi', text: 'Reply body', inReplyTo: '<m1@example.com>' });
  });
});

describe('shared channel policy', () => {
  it('requires receive and send permissions, valid destinations and an approval callback when provided', async () => {
    const noReceive: ChannelConfig = { ...slack, permissions: ['send'] };
    expect(checkInboundPolicy(noReceive, {
      channelKind: 'slack', channelId: 'C1', messageId: 'm', senderId: 'U1', text: 'hi', isDirect: true, isGroup: false, mentionsSelf: true,
    }).decision).toBe('reject');

    const noSend: ChannelConfig = { ...slack, permissions: ['receive'] };
    expect((await sendThroughChannel(slackChannelAdapter, noSend, { channelId: 'C1', text: 'hi' }, runtime(), { approved: true })).ok).toBe(false);

    const empty = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: '   ' }, runtime(), { approved: true });
    expect(empty.ok).toBe(false);

    const scope = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C2', text: 'hi' }, runtime(), { approved: true });
    expect(scope.ok).toBe(false);
    expect(scope.reason).toMatch(/allowlist/i);

    const asked: string[] = [];
    const denied = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hi' }, runtime(), { approve: async (message) => { asked.push(message.text); return false; } });
    expect(denied.ok).toBe(false);
    expect(asked).toEqual(['hi']);

    const fetchMock = jest.fn(async () => response({ ok: true, ts: '1' }));
    const accepted = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hi' }, runtime(fetchMock as any), { approve: async () => true });
    expect(accepted.ok).toBe(true);
  });

  it('enforces admin policy before any outbound channel request', async () => {
    const fetchMock = jest.fn(async () => response({ ok: true, ts: '1' }));
    const offline = normalizeAdminPolicy({ offlineOnly: true });
    const offlineResult = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hi' }, runtime(fetchMock as any), { approved: true, adminPolicy: offline });
    expect(offlineResult.ok).toBe(false);
    expect(offlineResult.reason).toMatch(/offline/i);

    const blocked = normalizeAdminPolicy({ blockedChannels: ['slack-1'] });
    const blockedResult = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hi' }, runtime(fetchMock as any), { approved: true, adminPolicy: blocked });
    expect(blockedResult.ok).toBe(false);
    expect(blockedResult.reason).toMatch(/blocked/i);

    const notAllowed = normalizeAdminPolicy({ allowedChannels: ['other-channel'] });
    const notAllowedResult = await sendThroughChannel(slackChannelAdapter, slack, { channelId: 'C1', text: 'hi' }, runtime(fetchMock as any), { approved: true, adminPolicy: notAllowed });
    expect(notAllowedResult.ok).toBe(false);
    expect(notAllowedResult.reason).toMatch(/allowed list/i);
    expect(fetchMock).not.toHaveBeenCalled();

    const noApprovalConfig = { ...slack, requireApproval: false };
    const approvalPolicy = normalizeAdminPolicy({ requireApprovalForExternalSend: true });
    const approvalResult = await sendThroughChannel(slackChannelAdapter, noApprovalConfig, { channelId: 'C1', text: 'hi' }, runtime(fetchMock as any), { adminPolicy: approvalPolicy });
    expect(approvalResult.ok).toBe(false);
    expect(approvalResult.reason).toMatch(/approval/i);
    expect(fetchMock).not.toHaveBeenCalled();
    const approvedResult = await sendThroughChannel(slackChannelAdapter, noApprovalConfig, { channelId: 'C1', text: 'hi' }, runtime(fetchMock as any), { approved: true, adminPolicy: approvalPolicy });
    expect(approvedResult.ok).toBe(true);
  });
});

describe('timestamped webhook HMAC helper', () => {
  it('accepts a fresh signature once and rejects stale, future and tampered requests', () => {
    const body = '{"ok":true}';
    const signature = timestampedSignature('secret', body);
    expect(verifyTimestampedHmac({ secret: 'secret', body, timestamp: TS, signature, replayScope: 'test', now: NOW })).toEqual({ ok: true });
    expect(verifyTimestampedHmac({ secret: 'secret', body, timestamp: TS, signature, replayScope: 'test', now: NOW }).ok).toBe(false);
    expect(verifyTimestampedHmac({ secret: 'secret', body, timestamp: String(Number(TS) - 600), signature: timestampedSignature('secret', body, String(Number(TS) - 600)), replayScope: 'test', now: NOW }).reason).toMatch(/old/i);
    expect(verifyTimestampedHmac({ secret: 'secret', body, timestamp: String(Number(TS) + 600), signature: timestampedSignature('secret', body, String(Number(TS) + 600)), replayScope: 'test', now: NOW }).reason).toMatch(/future/i);
    expect(verifyTimestampedHmac({ secret: 'secret', body: `${body}x`, timestamp: TS, signature, replayScope: 'test', now: NOW }).ok).toBe(false);
  });
});
