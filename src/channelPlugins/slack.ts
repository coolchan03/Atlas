import type {
  ChannelAdapter, ChannelConfig, ChannelHealth, ChannelSendResult, ChannelVerifyResult,
  InboundMessage, OutboundMessage, ParsedInbound, SlackChannelConfig,
} from './types';
import { validateChannelBase } from './policy';
import {
  headerValue, hmacHex, isRecord, normalizeBaseUrl, readJsonBody, redactText, registerWebhookReplay,
  resolveSecretOrError, safeEqual, safeRequestError, stringValue,
} from './security';

const SLACK_API = 'https://slack.com/api';
const MAX_SIGNATURE_AGE_MS = 5 * 60 * 1000;

function asSlack(config: ChannelConfig): SlackChannelConfig {
  if (config.kind !== 'slack') throw new Error('Channel type does not match this adapter.');
  return config;
}

export function verifySlackSignature(input: {
  signingSecret: string; signature: string; timestamp: string; body: string; now?: number;
}): ChannelVerifyResult {
  if (!input.signingSecret) return { ok: false, reason: 'Slack signing secret is not configured.' };
  const timestamp = Number(input.timestamp);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return { ok: false, reason: 'Slack request timestamp is missing or not valid.' };
  const age = (input.now ?? Date.now()) - timestamp * 1000;
  if (age > MAX_SIGNATURE_AGE_MS) return { ok: false, reason: 'Slack request is too old.' };
  if (age < -60_000) return { ok: false, reason: 'Slack request timestamp is in the future.' };
  const signed = `v0:${input.timestamp}:${input.body}`;
  const expected = `v0=${hmacHex(input.signingSecret, signed)}`;
  if (!safeEqual(input.signature.trim().toLowerCase(), expected)) return { ok: false, reason: 'Slack signature does not match.' };
  return { ok: true };
}

function slackEventMessage(config: SlackChannelConfig, event: Record<string, unknown>): InboundMessage | null {
  if (event.type !== 'message' && event.type !== 'app_mention') return null;
  if (event.subtype === 'bot_message' || event.subtype === 'message_changed' || event.subtype === 'message_deleted' || event.bot_id) return null;
  const senderId = stringValue(event.user);
  const channelId = stringValue(event.channel);
  const text = stringValue(event.text);
  if (!senderId || !channelId) return null;
  const botId = config.botUserId ?? '';
  const mentionsSelf = event.type === 'app_mention' || (!!botId && text.includes(`<@${botId}>`));
  const ts = Number(event.ts);
  const threadId = stringValue(event.thread_ts) || undefined;
  return {
    channelKind: 'slack',
    channelId,
    messageId: stringValue(event.ts) || stringValue(event.client_msg_id) || `slack-${Date.now()}`,
    senderId,
    text,
    ...(threadId ? { threadId } : {}),
    isDirect: event.channel_type === 'im',
    isGroup: event.channel_type !== 'im',
    mentionsSelf,
    ...(Number.isFinite(ts) ? { timestamp: Math.round(ts * 1000) } : {}),
  };
}

export const slackChannelAdapter: ChannelAdapter = {
  kind: 'slack',
  label: 'Slack',
  permissions: ['receive', 'send'],

  validateConfig(config) {
    if (config.kind !== 'slack') return ['Channel type does not match this adapter.'];
    const errors = validateChannelBase(config);
    if (!config.botTokenRef.trim()) errors.push('Slack bot token reference is missing.');
    if (!config.signingSecretRef?.trim()) errors.push('Slack signing secret reference is missing.');
    return errors;
  },

  async verifyInbound({ config, headers, rawBody, runtime }) {
    const slack = asSlack(config);
    const timestamp = headerValue(headers, 'x-slack-request-timestamp');
    const signature = headerValue(headers, 'x-slack-signature');
    if (!timestamp || !signature) return { ok: false, reason: 'Slack signature headers are missing.' };
    if (!slack.signingSecretRef) return { ok: false, reason: 'Slack signing secret is not configured.' };
    let secret: string;
    try { secret = await resolveSecretOrError(runtime, slack.signingSecretRef, 'Slack signing secret'); }
    catch (error) { return { ok: false, reason: error instanceof Error ? error.message : 'Slack signing secret is missing.' }; }
    const now = runtime.now?.() ?? Date.now();
    const result = verifySlackSignature({ signingSecret: secret, signature, timestamp, body: rawBody, now });
    if (!result.ok) return result;
    if (!registerWebhookReplay({ scope: `slack:${slack.id}`, timestamp, signature, body: rawBody, now })) {
      return { ok: false, reason: 'Slack request was already processed.' };
    }
    return result;
  },

  parseInbound(config, rawBody, _headers): ParsedInbound {
    try {
      const payload = JSON.parse(rawBody) as Record<string, unknown>;
      if (payload.type === 'url_verification' && typeof payload.challenge === 'string') return { messages: [], challenge: payload.challenge };
      const event = isRecord(payload.event) ? payload.event : payload;
      const message = slackEventMessage(asSlack(config), event);
      return { messages: message ? [message] : [] };
    } catch { return { messages: [] }; }
  },

  async send(config, message: OutboundMessage, runtime): Promise<ChannelSendResult> {
    const slack = asSlack(config);
    let token = '';
    try {
      token = await resolveSecretOrError(runtime, slack.botTokenRef, 'Slack bot token');
      const response = await runtime.fetch(`${SLACK_API}/chat.postMessage`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          channel: message.channelId, text: message.text,
          ...(message.threadId ? { thread_ts: message.threadId } : {}),
        }),
      });
      if (!response.ok) return { ok: false, error: safeRequestError('Slack', response.status) };
      const body = await readJsonBody(response);
      if (!isRecord(body) || body.ok !== true) {
        const code = isRecord(body) && typeof body.error === 'string' ? body.error.slice(0, 80) : 'unknown error';
        return { ok: false, error: `Slack refused the message: ${code}.` };
      }
      return { ok: true, ...(typeof body.ts === 'string' ? { messageId: body.ts } : {}) };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : 'Slack request failed.', [token]) };
    }
  },

  async health(config, runtime): Promise<ChannelHealth> {
    const errors = this.validateConfig(config);
    if (errors.length) return { state: 'needs-setup', detail: errors[0] };
    try {
      const token = await resolveSecretOrError(runtime, asSlack(config).botTokenRef, 'Slack bot token');
      if (!token) return { state: 'needs-setup', detail: 'Slack bot token is missing.' };
      const signing = await resolveSecretOrError(runtime, asSlack(config).signingSecretRef, 'Slack signing secret');
      return signing ? { state: 'ready', detail: 'Slack token and signing secret are saved.' } : { state: 'needs-setup', detail: 'Slack signing secret is missing.' };
    } catch (error) {
      return { state: 'needs-setup', detail: redactText(error instanceof Error ? error.message : 'Slack setup is incomplete.') };
    }
  },
};

export function slackApiBase(config: SlackChannelConfig): string {
  return normalizeBaseUrl((config as SlackChannelConfig & { apiBaseUrl?: string }).apiBaseUrl ?? '', SLACK_API);
}
