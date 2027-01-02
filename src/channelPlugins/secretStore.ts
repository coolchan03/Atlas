import * as Keychain from 'react-native-keychain';

const SERVICE_PREFIX = 'ai.offgridmobile.channel.';

/** Secure storage for channel secrets. Configuration stores only the reference name, never the value. */
export async function saveChannelSecret(ref: string, value: string): Promise<void> {
  const name = ref.trim();
  if (!name) throw new Error('Secret reference is missing.');
  const secret = value.trim();
  if (!secret) { await clearChannelSecret(name); return; }
  await Keychain.setGenericPassword(name, secret, {
    service: `${SERVICE_PREFIX}${name}`, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
  });
}

export async function loadChannelSecret(ref: string): Promise<string | null> {
  try {
    const stored = await Keychain.getGenericPassword({ service: `${SERVICE_PREFIX}${ref.trim()}` });
    return stored ? stored.password : null;
  } catch { return null; }
}

export async function clearChannelSecret(ref: string): Promise<void> {
  try { await Keychain.resetGenericPassword({ service: `${SERVICE_PREFIX}${ref.trim()}` }); } catch { /* nothing to clear */ }
}
