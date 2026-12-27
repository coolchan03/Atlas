/**
 * Turns saved channel settings plus the secret from the secure store into a channel config for the loop,
 * or a short message saying what is missing.
 */
import { cleanAllowlist } from './core';
import { validateDiscordConfig } from './discord';
import { signalBaseUrl, validateSignalConfig } from './signal';
import { validateSlackConfig } from './slack';
import type { ChannelEntry } from './store';
import type { ChannelConfig, ChannelId } from './types';
import { validateWhatsAppConfig } from './whatsapp';

/** What is missing or wrong in the channel settings, or null when the channel is ready to connect. */
export function validateChannelSetup(channel: ChannelId, entry: ChannelEntry, secret: string | null): string | null {
  if (channel === 'discord') {
    if (!secret?.trim()) return 'Paste the Discord bot token.';
    return validateDiscordConfig({ channel: 'discord', token: secret, channelId: entry.target, allowed: [] });
  }
  if (channel === 'slack') {
    if (!secret?.trim()) return 'Paste the Slack bot token.';
    return validateSlackConfig({ channel: 'slack', token: secret, channelId: entry.target, allowed: [] });
  }
  if (channel === 'whatsapp') {
    if (!secret?.trim()) return 'Paste the WhatsApp access token.';
    return validateWhatsAppConfig({ channel: 'whatsapp', token: secret, phoneNumberId: entry.target, allowed: [] });
  }
  return validateSignalConfig({ channel: 'signal', baseUrl: entry.target, number: entry.account, allowed: [] });
}

/**
 * The channel config for the loop, or null when the setup is not valid. Discord and Slack always allow the
 * configured channel; other chats and numbers are answered only when the person adds them to the allowlist.
 */
export function buildChannelConfig(channel: ChannelId, entry: ChannelEntry, secret: string | null): ChannelConfig | null {
  if (validateChannelSetup(channel, entry, secret)) return null;
  const token = (secret ?? '').trim();
  if (channel === 'discord') {
    const channelId = entry.target.trim();
    return { channel: 'discord', token, channelId, allowed: cleanAllowlist('discord', [channelId, ...entry.allowed]) };
  }
  if (channel === 'slack') {
    const channelId = entry.target.trim();
    return { channel: 'slack', token, channelId, allowed: cleanAllowlist('slack', [channelId, ...entry.allowed]) };
  }
  if (channel === 'whatsapp') {
    return { channel: 'whatsapp', token, phoneNumberId: entry.target.trim(), allowed: cleanAllowlist('whatsapp', entry.allowed) };
  }
  return {
    channel: 'signal',
    baseUrl: signalBaseUrl(entry.target),
    number: entry.account.trim(),
    allowed: cleanAllowlist('signal', entry.allowed),
  };
}
