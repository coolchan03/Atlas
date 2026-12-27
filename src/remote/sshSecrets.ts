/**
 * SSH passwords for saved hosts. Kept in the OS keychain under one service per host, like the other app keys. They are
 * never written to the host list, logs, backups, command text or error messages.
 */
import * as Keychain from 'react-native-keychain';

export const sshPasswordService = (hostId: string): string => `ai.offgridmobile.ssh.${hostId}`;

const HOST_ID = /^[A-Za-z0-9._-]+$/;
const MAX_PASSWORD_CHARS = 1024;

/** Saves or replaces the password for one saved host. Throws a sentence the person can act on. */
export async function saveSshPassword(hostId: string, password: string): Promise<void> {
  const id = String(hostId ?? '').trim();
  const value = String(password ?? '');
  if (!id || !HOST_ID.test(id)) throw new Error('Save the SSH host before you save its password.');
  if (!value) throw new Error('Type the SSH password first.');
  if (value.length > MAX_PASSWORD_CHARS) throw new Error('The SSH password is too long.');
  if (/[\r\n\0]/.test(value)) throw new Error('The SSH password cannot hold line breaks.');
  await Keychain.setGenericPassword(id, value, {
    service: sshPasswordService(id), accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
  });
}

/** The saved password for one host, or null when none is saved or the keychain cannot be read. */
export async function loadSshPassword(hostId: string): Promise<string | null> {
  const id = String(hostId ?? '').trim();
  if (!id || !HOST_ID.test(id)) return null;
  try {
    const credentials = await Keychain.getGenericPassword({ service: sshPasswordService(id) });
    return credentials ? credentials.password : null;
  } catch {
    return null;
  }
}

/** Removes the saved password for one host. Safe to call when none is saved. */
export async function clearSshPassword(hostId: string): Promise<void> {
  const id = String(hostId ?? '').trim();
  if (!id || !HOST_ID.test(id)) return;
  try {
    await Keychain.resetGenericPassword({ service: sshPasswordService(id) });
  } catch {
    /* Nothing to clear, or the keychain is locked. */
  }
}
