/**
 * Discord adapter: Discord REST API v10 with a bot token. It reads new messages in one configured channel and
 * posts plain-text answers there. The bot token stays in the secure store and is never put in an error message.
 */
import { ChannelError, type ChannelMessage, type DiscordConfig, type FetchLike, type InboundBatch } from './types';

export const DISCORD_API = 'https://discord.com/api/v10';
export const DISCORD_MAX_CHARS = 2000;

/** A Discord bot token is a long run of letters, digits, dots, dashes and underscores. */
export const looksLikeDiscordToken = (token: string): boolean => /^[A-Za-z0-9_.-]{30,}$/.test(token.trim());

export function validateDiscordConfig(config: DiscordConfig): string | null {
  if (!looksLikeDiscordToken(config.token)) return 'Paste the Discord bot token from the Developer Portal.';
  if (!/^\d{5,25}$/.test(config.channelId.trim())) return 'Enter the Discord channel ID (numbers only).';
  return null;
}

/** Compares two Discord IDs (large numbers written as text): the newer one is longer, or larger at the same length. */
export function newerDiscordId(a: string, b: string): string {
  if (a.length !== b.length) return a.length > b.length ? a : b;
  return a > b ? a : b;
}

function discordError(status: number): ChannelError {
  if (status === 401) return new ChannelError('Discord did not accept the bot token. Check it in the Discord Developer Portal.', status);
  if (status === 403) return new ChannelError('Discord refused access to that channel. Check the bot is in the server and can read and send messages.', status);
  if (status === 404) return new ChannelError('Discord could not find that channel. Check the channel ID.', status);
  if (status === 429) return new ChannelError('Discord is limiting requests. Trying again shortly.', status);
  return new ChannelError(`Discord said: error ${status}`, status);
}

/** One Discord message as a channel message, or null for a bot, a webhook or a message with no text. */
export function parseDiscordMessage(raw: unknown): ChannelMessage | null {
  const m = raw as { id?: unknown; channel_id?: unknown; content?: unknown; timestamp?: unknown; author?: { id?: unknown; bot?: unknown } } | null;
  if (!m || typeof m !== 'object') return null;
  if (m.author?.bot === true) return null;
  const text = typeof m.content === 'string' ? m.content.trim() : '';
  const id = typeof m.id === 'string' ? m.id : '';
  if (!text || !id) return null;
  const time = Date.parse(String(m.timestamp ?? ''));
  return {
    channel: 'discord',
    chatId: String(m.channel_id ?? ''),
    userId: String(m.author?.id ?? ''),
    text,
    messageId: id,
    timestamp: Number.isFinite(time) ? time : 0,
  };
}

export function parseDiscordMessages(raw: unknown): ChannelMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const msg = parseDiscordMessage(entry);
    return msg ? [msg] : [];
  });
}

/** Reads messages in the channel. With a cursor, only messages newer than that ID are asked for. */
export interface PullOptions {
  cursor?: string;
  signal?: AbortSignal;
}

export async function pullDiscord(
  config: DiscordConfig,
  fetcher: FetchLike,
  opts: PullOptions = {},
): Promise<InboundBatch> {
  const { cursor, signal } = opts;
  const after = cursor ? `&after=${encodeURIComponent(cursor)}` : '';
  const url = `${DISCORD_API}/channels/${encodeURIComponent(config.channelId.trim())}/messages?limit=50${after}`;
  const res = await fetcher(url, { headers: { Authorization: `Bot ${config.token.trim()}`, Accept: 'application/json' }, signal });
  if (!res.ok) throw discordError(res.status);
  const raw = await res.json?.();
  const messages = parseDiscordMessages(raw)
    .filter((m) => m.chatId === config.channelId.trim())
    .sort((a, b) => a.timestamp - b.timestamp);
  const ids: string[] = Array.isArray(raw)
    ? raw.map((entry: { id?: unknown }) => String(entry?.id ?? '')).filter((id: string) => id.length > 0)
    : [];
  const newest = ids.reduce((best, id) => newerDiscordId(best, id), cursor ?? '');
  return { messages, cursor: newest };
}

export async function sendDiscord(
  config: DiscordConfig,
  fetcher: FetchLike,
  message: { chatId: string; text: string },
): Promise<void> {
  const { chatId, text } = message;
  const target = chatId.trim();
  if (!/^\d{5,25}$/.test(target)) throw new ChannelError('That Discord channel ID is not valid.', 0);
  const url = `${DISCORD_API}/channels/${encodeURIComponent(target)}/messages`;
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${config.token.trim()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ content: text }),
  });
  if (!res.ok) throw discordError(res.status);
}
