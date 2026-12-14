/** The Telegram bot token, kept in the secure store like the other keys. Never written to settings, logs or backups. */
import * as Keychain from 'react-native-keychain';

const SERVICE = 'ai.offgridmobile.telegram';

export async function saveTelegramToken(token: string): Promise<void> {
  const value = token.trim();
  if (!value) { await Keychain.resetGenericPassword({ service: SERVICE }); return; }
  await Keychain.setGenericPassword('telegram', value, { service: SERVICE, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
}

export async function loadTelegramToken(): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({ service: SERVICE });
    return credentials ? credentials.password : null;
  } catch {
    return null;
  }
}

/** A bot token looks like 123456789:AAH... (digits, a colon, then letters, digits, dashes and underscores). */
export const looksLikeBotToken = (token: string): boolean => /^\d{5,12}:[A-Za-z0-9_-]{30,}$/.test(token.trim());
