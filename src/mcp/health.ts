/**
 * Connector health for MCP servers (audit C14). Keeps the last outcome, last success time and an actionable
 * error, with the sign-in state, so a failed connector can say what to do (sign in again, check permission,
 * wait, or check the server) instead of only showing a status code.
 */

export type McpTransport = 'http' | 'stdio';
export type McpAuthState = 'ok' | 'needs-sign-in' | 'none';

export interface McpServerHealth {
  url: string;
  serverId?: string;
  transport: McpTransport;
  ok: boolean;
  auth: McpAuthState;
  lastOkAt?: number;
  lastErrorAt?: number;
  error?: string;
}

/** The parts of a connection that health only needs. */
export interface HealthConnection {
  url?: string;
  serverId?: string;
  oauth?: unknown;
  token?: string;
  headers?: Record<string, string>;
  stdio?: { command?: string };
}

const serverHealth = new Map<string, McpServerHealth>();

const healthKey = (connection: HealthConnection): string => connection.serverId || connection.url || connection.stdio?.command || 'mcp';

function setHealth(connection: HealthConnection, patch: Partial<McpServerHealth>): void {
  const key = healthKey(connection);
  const previous: McpServerHealth = serverHealth.get(key) ?? {
    url: connection.url || connection.stdio?.command || '',
    ...(connection.serverId ? { serverId: connection.serverId } : {}),
    transport: connection.stdio ? 'stdio' : 'http',
    ok: false,
    auth: connection.oauth || connection.token || connection.headers?.authorization ? 'ok' : 'none',
  };
  serverHealth.set(key, { ...previous, ...patch });
}

export function markHealthOk(connection: HealthConnection): void {
  setHealth(connection, { ok: true, lastOkAt: Date.now(), error: undefined, auth: 'ok' });
}

export function markHealthError(connection: HealthConnection, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error ?? 'unknown error');
  const needsSignIn = /status 401|sign[ -]?in|unauthori[sz]ed/i.test(message);
  setHealth(connection, {
    ok: false, lastErrorAt: Date.now(), error: message.slice(0, 300),
    auth: needsSignIn ? 'needs-sign-in' : serverHealth.get(healthKey(connection))?.auth ?? 'none',
  });
}

/** Only for tests: forget connector health. */
export function resetMcpHealth(): void {
  serverHealth.clear();
}

/** The last known health of this connector, or undefined before its first call. */
export function mcpServerHealth(connection: HealthConnection): McpServerHealth | undefined {
  return serverHealth.get(healthKey(connection));
}

/** Health of every connector called in this session, for a connector health list. */
export function mcpHealthSnapshot(): McpServerHealth[] {
  return [...serverHealth.values()];
}

/** One plain line about a connector's health and what to do when it fails. */
export function mcpServerHealthLine(connection: HealthConnection): string {
  const health = mcpServerHealth(connection);
  if (!health) return 'Not checked yet.';
  const when = (at?: number) => (at ? new Date(at).toISOString() : 'never');
  if (health.ok) return `Connected (${health.transport}); last success ${when(health.lastOkAt)}.`;
  if (health.auth === 'needs-sign-in') return `Needs sign-in (${health.transport}). Sign in again in MCP tool servers, then reconnect. Last error: ${health.error ?? 'unauthorized'}`;
  return `Unavailable (${health.transport}): ${health.error ?? 'no successful call yet'}. Last success: ${when(health.lastOkAt)}.`;
}
