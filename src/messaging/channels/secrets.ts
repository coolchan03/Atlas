/** Bot tokens and access tokens for the chat channels, kept in the secure store like the other keys. Never in settings, logs or backups. */
import * as Keychain from 'react-native-keychain';
import type { ChannelId } from './types';

export const channelSecretService = (channel: ChannelId): string => `ai.offgridmobile.channel.${channel}`;

/** True for channels that need a token. Signal uses a local bridge address instead. */
export const channelNeedsSecret = (channel: ChannelId): boolean => channel !== 'signal';

export async function saveChannelSecret(channel: ChannelId, value: string): Promise<void> {
  const trimmed = value.trim();
  const service = channelSecretService(channel);
  if (!trimmed) {
    await Keychain.resetGenericPassword({ service });
    return;
  }
  await Keychain.setGenericPassword(channel, trimmed, { service, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
}

export async function loadChannelSecret(channel: ChannelId): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({ service: channelSecretService(channel) });
    return credentials ? credentials.password : null;
  } catch {
    return null;
  }
}

export async function clearChannelSecret(channel: ChannelId): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service: channelSecretService(channel) });
  } catch {
    return;
  }
}
