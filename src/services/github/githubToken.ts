/** The GitHub token, kept in the OS Keychain like the other API keys. It is never written to settings or logs. */
import * as Keychain from 'react-native-keychain';

const SERVICE = 'ai.offgridmobile.github';

export async function saveGitHubToken(token: string): Promise<void> {
  const value = token.trim();
  if (!value) {
    await Keychain.resetGenericPassword({ service: SERVICE });
    return;
  }
  await Keychain.setGenericPassword('github', value, { service: SERVICE, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
}

/** The saved token, or null when there is none or the Keychain cannot be read. */
export async function loadGitHubToken(): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({ service: SERVICE });
    return credentials ? credentials.password : null;
  } catch {
    return null;
  }
}
