/** Bot tokens and access tokens for the chat channels, kept in the secure store like the other keys. Never in settings, logs or backups. */
import * as Keychain from 'react-native-keychain';
import type { ChannelId } from './types';

export const channelSecretService = (channel: ChannelId): string => `ai.offgridmobile.channel.${channel}`;

/** True for channels that need a token. Signal uses a local bridge address instead. */
export const channelNeedsSecret = (channel: ChannelId): boolean => channel !== 'signal';

/**
 * Saves a new, nonempty token. A blank value does nothing: removing a saved token must use clearChannelSecret
 * so a form saved without a token can never erase an existing credential. Returns true only when a token was written.
 */
export async function saveChannelSecret(channel: ChannelId, value: string): Promise<boolean> {
  const trimmed = value.trim();
  if (!trimmed) return false;
  await Keychain.setGenericPassword(channel, trimmed, {
    service: channelSecretService(channel), accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
  });
  return true;
}

/** Reads the token for the channel runtime. Never put the returned value in UI text, logs or error messages. */
export async function loadChannelSecret(channel: ChannelId): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({ service: channelSecretService(channel) });
    return credentials ? credentials.password : null;
  } catch {
    return null;
  }
}

/** Says whether a nonempty token is already stored, without revealing it. */
export async function hasChannelSecret(channel: ChannelId): Promise<boolean> {
  const secret = await loadChannelSecret(channel);
  return typeof secret === 'string' && secret.trim().length > 0;
}

/** Explicitly removes the stored token (the screen asks for confirmation first). */
export async function clearChannelSecret(channel: ChannelId): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service: channelSecretService(channel) });
  } catch {
    return;
  }
}
