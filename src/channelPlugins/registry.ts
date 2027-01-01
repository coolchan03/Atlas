import type { ChannelAdapter, ChannelKind } from './types';
import { slackChannelAdapter } from './slack';
import { discordChannelAdapter } from './discord';
import { whatsappChannelAdapter } from './whatsapp';
import { signalChannelAdapter } from './signal';
import { teamsChannelAdapter } from './teams';
import { emailChannelAdapter } from './email';

export const CHANNEL_ADAPTERS: readonly ChannelAdapter[] = [
  slackChannelAdapter, discordChannelAdapter, whatsappChannelAdapter, signalChannelAdapter, teamsChannelAdapter, emailChannelAdapter,
];

export function channelAdapterFor(kind: ChannelKind): ChannelAdapter {
  const adapter = CHANNEL_ADAPTERS.find((item) => item.kind === kind);
  if (!adapter) throw new Error(`No adapter exists for channel ${kind}.`);
  return adapter;
}

export interface ChannelCatalogInfo {
  kind: ChannelKind;
  label: string;
  description: string;
  permissions: readonly string[];
  setup: string;
}

/** Plain descriptions for the catalog panel. No secret values and no fake "connected" state. */
export const CHANNEL_CATALOG: readonly ChannelCatalogInfo[] = [
  { kind: 'slack', label: 'Slack', description: 'Send and receive messages in Slack channels and direct messages.', permissions: ['receive', 'send'], setup: 'Save a bot token and signing secret, then allow channels or people.' },
  { kind: 'discord', label: 'Discord', description: 'Answer mentions and use slash commands in Discord servers.', permissions: ['receive', 'send'], setup: 'Save a bot token and application public key.' },
  { kind: 'whatsapp', label: 'WhatsApp', description: 'Read and reply to WhatsApp Cloud API messages.', permissions: ['receive', 'send'], setup: 'Save the phone number id, access token, app secret and verify token.' },
  { kind: 'signal', label: 'Signal', description: 'Talk through a Signal bridge on your own network or server.', permissions: ['receive', 'send'], setup: 'Save the bridge address, account number and bridge token.' },
  { kind: 'teams', label: 'Microsoft Teams', description: 'Answer Bot Framework messages and reply through your connector.', permissions: ['receive', 'send'], setup: 'Set the reply route or inject a Teams connector. Relay requests need x-atlas-timestamp and x-atlas-signature (sha256 HMAC over timestamp.body).' },
  { kind: 'email', label: 'Email', description: 'Read and send mail through an IMAP/SMTP bridge.', permissions: ['receive', 'send'], setup: 'Save the bridge address, inbox address and secret or token. Bridge requests need x-atlas-timestamp and x-atlas-signature (sha256 HMAC over timestamp.body).' },
];

export function channelCatalogInfo(kind: ChannelKind): ChannelCatalogInfo {
  return CHANNEL_CATALOG.find((item) => item.kind === kind) ?? { kind, label: kind, description: '', permissions: [], setup: '' };
}
