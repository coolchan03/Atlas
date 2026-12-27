/**
 * Secure credential references for the integration directory (audit NBUG-14). Tokens are kept in the OS Keychain,
 * never in plain settings. The saved GitHub token can be reused only by a listing that asks for it and only after
 * the person allows that server. A token never appears in chat text, logs, exports or model context.
 */
import * as Keychain from 'react-native-keychain';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadGitHubToken } from '../services/github/githubToken';

export type IntegrationCredentialRef = 'github-token';

const CONSENT_KEY = 'atlas-integration-credential-refs';

export const integrationSecretService = (serverId: string): string => `ai.offgridmobile.mcp.${serverId}`;

/** Saves a server token in secure storage. An empty value removes it. */
export async function saveIntegrationToken(serverId: string, value: string): Promise<void> {
  const trimmed = value.trim();
  if (!trimmed) {
    await clearIntegrationToken(serverId);
    return;
  }
  await Keychain.setGenericPassword(serverId, trimmed, {
    service: integrationSecretService(serverId), accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
  });
}

/** The saved server token, or null when none exists or secure storage cannot be read. */
export async function loadIntegrationToken(serverId: string): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({ service: integrationSecretService(serverId) });
    return credentials ? credentials.password : null;
  } catch {
    return null;
  }
}

export async function clearIntegrationToken(serverId: string): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service: integrationSecretService(serverId) });
  } catch {
    return;
  }
}

async function readConsent(): Promise<Record<string, IntegrationCredentialRef>> {
  try {
    const raw = await AsyncStorage.getItem(CONSENT_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, IntegrationCredentialRef> : {};
  } catch {
    return {};
  }
}

async function writeConsent(next: Record<string, IntegrationCredentialRef>): Promise<void> {
  try {
    await AsyncStorage.setItem(CONSENT_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

/** Allows one server to reuse one secure stored credential. This stores only the reference name, never a token. */
export async function grantCredentialReuse(serverId: string, ref: IntegrationCredentialRef): Promise<void> {
  const consent = await readConsent();
  consent[serverId] = ref;
  await writeConsent(consent);
}

/** Stops reuse right away and forgets the consent record. */
export async function revokeCredentialReuse(serverId: string): Promise<void> {
  const consent = await readConsent();
  delete consent[serverId];
  await writeConsent(consent);
}

export async function credentialReuseAllowed(serverId: string, ref: IntegrationCredentialRef): Promise<boolean> {
  const consent = await readConsent();
  return consent[serverId] === ref;
}

/**
 * Resolves the token for a server at call time. A GitHub reference is read only while consent is on.
 * Revoking consent makes the next lookup return null, so an old token cannot keep working.
 */
export async function resolveCredentialToken(serverId: string, ref?: IntegrationCredentialRef): Promise<string | null> {
  if (ref === 'github-token') {
    if (!(await credentialReuseAllowed(serverId, ref))) return null;
    return loadGitHubToken();
  }
  return loadIntegrationToken(serverId);
}
