import type {
  ChannelAdapter, ChannelConfig, ChannelHealth, ChannelSendResult, ChannelVerifyResult, DiscordChannelConfig,
  InboundMessage, OutboundMessage, ParsedInbound,
} from './types';
import { validateChannelBase } from './policy';
import {
  checkTimestampFreshness, headerValue, isRecord, normalizeBaseUrl, readJsonBody, redactText,
  registerWebhookReplay, resolveSecretOrError, safeRequestError, stringValue, verifyDiscordSignatureDefault,
  WEBHOOK_MAX_AGE_MS,
} from './security';

const DISCORD_API = 'https://discord.com/api/v10';

function asDiscord(config: ChannelConfig): DiscordChannelConfig {
  if (config.kind !== 'discord') throw new Error('Channel type does not match this adapter.');
  return config;
}

function discordApiBase(config: DiscordChannelConfig): string {
  return normalizeBaseUrl(config.apiBaseUrl ?? '', DISCORD_API);
}

function discordMessage(config: DiscordChannelConfig, data: Record<string, unknown>, direct = false): InboundMessage | null {
  const author = isRecord(data.author) ? data.author : null;
  if (author?.bot === true) return null;
  const senderId = author ? stringValue(author.id) : '';
  const channelId = stringValue(data.channel_id);
  const text = stringValue(data.content);
  if (!senderId || !channelId || !text) return null;
  const botId = config.botUserId ?? '';
  const mentionsSelf = !!botId && (text.includes(`<@${botId}>`) || text.includes(`<@!${botId}>`));
  const isGroup = !direct && !!data.guild_id;
  const referenced = isRecord(data.referenced_message) ? data.referenced_message : null;
  return {
    channelKind: 'discord', channelId, messageId: stringValue(data.id) || `discord-${Date.now()}`,
    senderId, senderName: author ? stringValue(author.username) || undefined : undefined, text,
    ...(referenced ? { replyToId: stringValue(referenced.id) || undefined } : {}),
    isDirect: direct, isGroup, mentionsSelf,
  };
}

function parseInteraction(config: DiscordChannelConfig, payload: Record<string, unknown>): InboundMessage | null {
  if (payload.type !== 2) return null;
  const data = isRecord(payload.data) ? payload.data : {};
  const user = isRecord(payload.member) && isRecord(payload.member.user) ? payload.member.user
    : isRecord(payload.user) ? payload.user : null;
  const senderId = user ? stringValue(user.id) : '';
  const channelId = stringValue(payload.channel_id);
  if (!senderId || !channelId) return null;
  const command = stringValue(data.name);
  const options = Array.isArray(data.options) ? data.options : [];
  const parts = options.flatMap((option): string[] => {
    if (!isRecord(option)) return [];
    const value = option.value;
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? [String(value)] : [];
  });
  const text = [command ? `/${command}` : '', ...parts].filter(Boolean).join(' ').trim();
  const guildId = stringValue(payload.guild_id);
  return {
    channelKind: 'discord', channelId, messageId: stringValue(payload.id) || `discord-interaction-${Date.now()}`,
    senderId, senderName: user ? stringValue(user.username) || undefined : undefined, text,
    isDirect: !guildId, isGroup: !!guildId, mentionsSelf: true,
  };
}

export const discordChannelAdapter: ChannelAdapter = {
  kind: 'discord',
  label: 'Discord',
  permissions: ['receive', 'send'],

  validateConfig(config) {
    if (config.kind !== 'discord') return ['Channel type does not match this adapter.'];
    const errors = validateChannelBase(config);
    if (!config.botTokenRef.trim()) errors.push('Discord bot token reference is missing.');
    if (!config.applicationPublicKey?.trim()) errors.push('Discord application public key is missing.');
    return errors;
  },

  async verifyInbound({ config, headers, rawBody, runtime }): Promise<ChannelVerifyResult> {
    const discord = asDiscord(config);
    const signature = headerValue(headers, 'x-signature-ed25519');
    const timestamp = headerValue(headers, 'x-signature-timestamp');
    if (!signature || !timestamp) return { ok: false, reason: 'Discord signature headers are missing.' };
    const publicKey = discord.applicationPublicKey?.trim() ?? '';
    if (!publicKey) return { ok: false, reason: 'Discord application public key is missing.' };
    const now = runtime.now?.() ?? Date.now();
    const freshness = checkTimestampFreshness({ timestamp, now });
    if (!freshness.ok) return { ok: false, reason: freshness.reason };
    const verifier = runtime.verifyDiscordSignature ?? verifyDiscordSignatureDefault;
    let ok = false;
    try { ok = await verifier(publicKey, signature, timestamp, rawBody); } catch { ok = false; }
    if (!ok) return { ok: false, reason: 'Discord signature does not match.' };
    if (!registerWebhookReplay({ scope: `discord:${discord.id}`, timestamp, signature, body: rawBody, now, ttlMs: WEBHOOK_MAX_AGE_MS })) {
      return { ok: false, reason: 'Discord request was already processed.' };
    }
    return { ok: true };
  },

  parseInbound(config, rawBody): ParsedInbound {
    try {
      const payload = JSON.parse(rawBody) as Record<string, unknown>;
      const discord = asDiscord(config);
      if (payload.t === 'MESSAGE_CREATE' && isRecord(payload.d)) {
        const message = discordMessage(discord, payload.d);
        return { messages: message ? [message] : [] };
      }
      if (payload.type === 'MESSAGE_CREATE' && isRecord(payload.d ?? payload)) {
        const message = discordMessage(discord, isRecord(payload.d) ? payload.d : payload);
        return { messages: message ? [message] : [] };
      }
      if (payload.type === 2) {
        const interaction = parseInteraction(discord, payload);
        return { messages: interaction ? [interaction] : [] };
      }
      return { messages: [] };
    } catch { return { messages: [] }; }
  },

  async send(config, message: OutboundMessage, runtime): Promise<ChannelSendResult> {
    const discord = asDiscord(config);
    let token = '';
    try {
      token = await resolveSecretOrError(runtime, discord.botTokenRef, 'Discord bot token');
      const url = `${discordApiBase(discord)}/channels/${encodeURIComponent(message.channelId)}/messages`;
      const response = await runtime.fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: message.text,
          ...(message.replyToId ? { message_reference: { message_id: message.replyToId } } : {}),
        }),
      });
      if (!response.ok) return { ok: false, error: safeRequestError('Discord', response.status) };
      const body = await readJsonBody(response);
      return { ok: true, ...(isRecord(body) && typeof body.id === 'string' ? { messageId: body.id } : {}) };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : 'Discord request failed.', [token]) };
    }
  },

  async health(config, runtime): Promise<ChannelHealth> {
    const errors = this.validateConfig(config);
    if (errors.length) return { state: 'needs-setup', detail: errors[0] };
    try {
      const token = await resolveSecretOrError(runtime, asDiscord(config).botTokenRef, 'Discord bot token');
      return token ? { state: 'ready', detail: 'Discord bot token and public key are saved.' } : { state: 'needs-setup', detail: 'Discord bot token is missing.' };
    } catch (error) {
      return { state: 'needs-setup', detail: redactText(error instanceof Error ? error.message : 'Discord setup is incomplete.') };
    }
  },
};
