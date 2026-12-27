/** The GitHub token, kept in the OS Keychain like the other API keys. It is never written to settings or logs. */
import * as Keychain from 'react-native-keychain';
import { notifyAvailabilityChanged } from '../../platform/availabilityEvents';

const SERVICE = 'ai.offgridmobile.github';

/** Whether a token is known to be saved. Starts false until the Keychain is read or a token is saved. */
let cachedReady = false;
let revision = 0;
const listeners = new Set<() => void>();

function publishReady(ready: boolean): void {
  if (cachedReady === ready) return;
  cachedReady = ready;
  listeners.forEach((listener) => listener());
  notifyAvailabilityChanged();
}

/** Subscribe to token readiness changes (for the Tools screen and runtime tool filter). */
export function subscribeGitHubToken(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** True when a GitHub token is saved. Used without waiting, so key-gated tools stay off during a turn. */
export function getGitHubTokenReady(): boolean {
  return cachedReady;
}

export async function saveGitHubToken(token: string): Promise<void> {
  const value = token.trim();
  const mine = ++revision;
  if (!value) {
    await Keychain.resetGenericPassword({ service: SERVICE });
    if (mine === revision) publishReady(false);
    return;
  }
  await Keychain.setGenericPassword('github', value, { service: SERVICE, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
  if (mine === revision) publishReady(true);
}

/** The saved token, or null when there is none or the Keychain cannot be read. */
export async function loadGitHubToken(): Promise<string | null> {
  const start = revision;
  try {
    const credentials = await Keychain.getGenericPassword({ service: SERVICE });
    const token = credentials ? credentials.password : null;
    // A save that happened while this read was in flight is newer; do not let the old read overwrite it.
    if (start === revision) publishReady(!!token);
    return token;
  } catch {
    if (start === revision) publishReady(false);
    return null;
  }
}

// Read the saved state once when the module loads, so Tools screens and chat turns see it without waiting.
void loadGitHubToken();
