/**
 * Slack adapter: Slack Web API with a bot token. It reads new messages in one configured channel with
 * conversations.history and posts answers with chat.postMessage. The token stays in the secure store and never
 * appears in an error message.
 */
import { ChannelError, type ChannelMessage, type FetchLike, type InboundBatch, type SlackConfig } from './types';

export const SLACK_API = 'https://slack.com/api';
export const SLACK_MAX_CHARS = 3800;

/** A Slack bot token starts with xoxb- (or another xox?-) and has no spaces. */
export const looksLikeSlackToken = (token: string): boolean => /^xox[a-z]-[A-Za-z0-9-]{10,}$/.test(token.trim());

export function validateSlackConfig(config: SlackConfig): string | null {
  if (!looksLikeSlackToken(config.token)) return 'Paste the Slack bot token (it starts with xoxb-).';
  if (!/^[CGD][A-Z0-9]{5,32}$/.test(config.channelId.trim())) return 'Enter the Slack channel ID (for example C0123456789).';
  return null;
}

function slackMessage(code: unknown, status: number): string {
  const key = typeof code === 'string' ? code : '';
  if (['invalid_auth', 'not_authed', 'token_revoked', 'token_expired', 'account_inactive'].includes(key)) {
    return 'Slack did not accept the bot token. Check it in the Slack app settings.';
  }
  if (key === 'channel_not_found' || key === 'not_in_channel' || key === 'is_archived') {
    return 'Slack could not find that channel or the bot is not in it. Invite the bot to the channel and check the channel ID.';
  }
  if (key === 'ratelimited' || status === 429) return 'Slack is limiting requests. Trying again shortly.';
  if (key === 'missing_scope') return 'The Slack bot token is missing a permission (scope) for this action.';
  const reason = key || `error ${status}`;
  return `Slack said: ${reason}`;
}

export interface SlackCallOptions {
  fetcher: FetchLike;
  body?: Record<string, unknown>;
  signal?: AbortSignal;
}

interface SlackReply {
  ok?: boolean;
  error?: string;
  messages?: unknown[];
  ts?: string;
}

async function callSlack(method: string, config: SlackConfig, opts: SlackCallOptions): Promise<SlackReply> {
  const { fetcher, body = {}, signal } = opts;
  const res = await fetcher(`${SLACK_API}/${method}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token.trim()}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json?.().catch(() => ({}))) as SlackReply | undefined;
  if (!res.ok || !json?.ok) throw new ChannelError(slackMessage(json?.error, res.status), res.status);
  return json;
}

/** One Slack message as a channel message, or null for a bot, an edit, a join/leave event or empty text. */
export function parseSlackMessage(raw: unknown, channelId: string): ChannelMessage | null {
  const m = raw as { ts?: unknown; user?: unknown; text?: unknown; bot_id?: unknown; subtype?: unknown } | null;
  if (!m || typeof m !== 'object') return null;
  if (m.bot_id || m.subtype) return null;
  const ts = typeof m.ts === 'string' ? m.ts : '';
  const text = typeof m.text === 'string' ? m.text.trim() : '';
  if (!ts || !text) return null;
  const seconds = Number.parseFloat(ts);
  return {
    channel: 'slack',
    chatId: channelId,
    userId: String(m.user ?? ''),
    text,
    messageId: ts,
    timestamp: Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0,
  };
}

export function parseSlackMessages(raw: unknown, channelId: string): ChannelMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const msg = parseSlackMessage(entry, channelId);
    return msg ? [msg] : [];
  });
}

/** Reads newer messages in the channel. With a cursor, asks for messages older than nothing: oldest = cursor. */
export async function pullSlack(
  config: SlackConfig,
  fetcher: FetchLike,
  opts: { cursor?: string; signal?: AbortSignal } = {},
): Promise<InboundBatch> {
  const { cursor, signal } = opts;
  const channelId = config.channelId.trim();
  const body: Record<string, unknown> = { channel: channelId, limit: 50 };
  if (cursor) body.oldest = cursor;
  const reply = await callSlack('conversations.history', config, { fetcher, body, signal });
  const messages = parseSlackMessages(reply.messages, channelId).sort((a, b) => a.timestamp - b.timestamp);
  let newest = cursor ?? '';
  for (const entry of Array.isArray(reply.messages) ? reply.messages : []) {
    const ts = String((entry as { ts?: unknown })?.ts ?? '');
    if (ts && (!newest || Number.parseFloat(ts) > Number.parseFloat(newest))) newest = ts;
  }
  return { messages, cursor: newest };
}

export async function sendSlack(
  config: SlackConfig,
  fetcher: FetchLike,
  message: { chatId: string; text: string },
): Promise<void> {
  await callSlack('chat.postMessage', config, { fetcher, body: { channel: message.chatId.trim(), text: message.text } });
}
