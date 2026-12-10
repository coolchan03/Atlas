/**
 * The secret values Atlas holds on this phone: the GitHub token and each remote server's API key. A shared export passes
 * them to `redactForSharing`, so a key with no recognizable shape is still masked. Values come from the Keychain; one that
 * cannot be read is skipped rather than failing the export.
 */
import { loadGitHubToken } from '../services/github/githubToken';
import { remoteServerManager } from '../services/remoteServerManager';
import { useRemoteServerStore } from '../stores/remoteServerStore';

export async function knownSecretValues(): Promise<string[]> {
  const values: string[] = [];
  const github = await loadGitHubToken();
  if (github) values.push(github);
  for (const server of useRemoteServerStore.getState().servers) {
    try {
      const key = await remoteServerManager.getApiKey(server.id);
      if (key) values.push(key);
    } catch { /* unreadable: nothing to mask for this server */ }
  }
  return values;
}
