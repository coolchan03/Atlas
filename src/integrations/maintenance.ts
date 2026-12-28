/** Connector maintenance: expiry warnings, duplicate actions, usage limits, secret-free export and missing-connector hints. */
export interface ConnectorCredential { serverId: string; label?: string; expiresAt?: number }
export interface ConnectorActionLike { id: string; name: string; method: string; path: string }
export interface ConnectorLike { id: string; name: string; baseUrl: string; secretRef?: { ref: string; name: string }; actions: ConnectorActionLike[] }

export function credentialWarnings(credentials: ConnectorCredential[], now = Date.now()): Array<{ serverId: string; daysLeft: number; message: string }> {
  return credentials.flatMap((cred) => {
    if (cred.expiresAt === undefined) return [];
    const daysLeft = Math.ceil((cred.expiresAt - now) / 86_400_000);
    if (daysLeft > 14) return [];
    const message = daysLeft < 0 ? 'The credential has expired.' : `The credential expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`;
    return [{ serverId: cred.serverId, daysLeft, message }];
  });
}

export function duplicateActions(actions: ConnectorActionLike[]): Array<{ kept: string; duplicates: string[]; reason: string }> {
  const groups = new Map<string, ConnectorActionLike[]>();
  for (const action of actions) {
    const key = `${action.method.toUpperCase()} ${action.path.trim()} ${action.name.trim().toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), action]);
  }
  return [...groups.values()].filter((g) => g.length > 1).map((g) => ({ kept: g[0].id, duplicates: g.slice(1).map((a) => a.id), reason: 'Same method, path and name.' }));
}

export function usageLimitStatus(input: { used: number; limit: number; window: 'minute' | 'day'; resetAt?: number }, now = Date.now()): { allowed: boolean; remaining: number; retryAfterSec: number; message: string } {
  const limit = Math.max(1, input.limit);
  const remaining = Math.max(0, limit - input.used);
  if (remaining > 0) return { allowed: true, remaining, retryAfterSec: 0, message: '' };
  const retryAfterSec = Math.max(0, Math.ceil(((input.resetAt ?? now + 60_000) - now) / 1000));
  return { allowed: false, remaining: 0, retryAfterSec, message: `The ${input.window} connector limit is reached. Try again in ${retryAfterSec} seconds.` };
}

/** Export only safe settings. Secret values and headers never leave the device. */
export function exportConnectorConfig(connectors: ConnectorLike[]): string {
  const safe = connectors.map((c) => ({
    id: c.id, name: c.name, baseUrl: c.baseUrl,
    ...(c.secretRef ? { secretRef: c.secretRef.ref } : {}),
    actions: c.actions.map((a) => ({ id: a.id, name: a.name, method: a.method, path: a.path })),
  }));
  return JSON.stringify({ version: 1, connectors: safe }, null, 2);
}

const HINTS: Array<{ words: string[]; connector: string }> = [
  { words: ['github', 'pull request', 'repository', 'issue'], connector: 'GitHub' },
  { words: ['gmail', 'email', 'mailbox'], connector: 'Email' },
  { words: ['calendar', 'meeting', 'event'], connector: 'Calendar' },
  { words: ['slack', 'channel'], connector: 'Slack' },
  { words: ['notion', 'page'], connector: 'Notion' },
];

export function suggestMissingConnector(failedTask: string, connectedNames: string[]): string | null {
  const lower = failedTask.toLowerCase();
  const connected = new Set(connectedNames.map((n) => n.toLowerCase()));
  for (const hint of HINTS) {
    if (hint.words.some((w) => lower.includes(w)) && !connected.has(hint.connector.toLowerCase())) return hint.connector;
  }
  return null;
}
