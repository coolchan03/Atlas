import type { AdminPolicy } from '../admin/types';

/** First-party connector contract. Tokens are passed by the caller; this layer never stores or logs them. */
export type ConnectorId = 'google' | 'microsoft' | 'slack' | 'notion' | 'jira' | 'linear' | 'github' | 'gitlab';
export type ConnectorActionRisk = 'read' | 'send' | 'write';

export interface ConnectorTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenType?: string;
  scope?: string;
}

export interface OAuthConfig {
  authorizeUrl: string;
  tokenUrl: string;
  refreshUrl?: string;
  scopes: readonly string[];
  pkce?: boolean;
  tokenAuthStyle?: 'body' | 'basic';
  tokenRequestFormat?: 'form' | 'json';
  tokenHeaders?: Record<string, string>;
  extraAuthParams?: Record<string, string>;
}

export interface ConnectorActionContext {
  fetch: typeof fetch;
  accessToken: string;
  /** Scopes granted in the token response. When provided, actions refuse missing scopes before any request. */
  grantedScopes?: readonly string[];
  baseUrl?: string;
  now?: () => number;
  /** Admin policy bundle. When set, offline-only and connector allow/block lists are enforced before network calls. */
  adminPolicy?: AdminPolicy;
}

export interface ConnectorAction<TInput = Record<string, unknown>, TResult = unknown> {
  id: string;
  name: string;
  description: string;
  risk: ConnectorActionRisk;
  scopes: readonly string[];
  run(input: TInput, context: ConnectorActionContext): Promise<TResult>;
}

export interface ConnectorDefinition {
  id: ConnectorId;
  name: string;
  description: string;
  oauth: OAuthConfig;
  dataNote: string;
  actions: readonly ConnectorAction[];
}

export class ConnectorError extends Error {
  readonly provider: string;
  readonly status?: number;
  constructor(provider: string, message: string, status?: number) {
    super(message);
    this.name = 'ConnectorError';
    this.provider = provider;
    this.status = status;
  }
}

/** Refuses an action when the token was granted fewer scopes than the action needs. */
export function requireConnectorScopes(context: ConnectorActionContext, provider: string, needed: readonly string[]): void {
  if (!needed.length || !context.grantedScopes) return;
  const granted = new Set(context.grantedScopes);
  const missing = needed.filter((scope) => !granted.has(scope));
  if (missing.length) throw new ConnectorError(provider, `This connection is missing permission: ${missing.join(', ')}. Reconnect and approve it.`);
}

export function connectorById(connectors: readonly ConnectorDefinition[], id: ConnectorId): ConnectorDefinition {
  const connector = connectors.find((item) => item.id === id);
  if (!connector) throw new ConnectorError(id, `No connector is defined for ${id}.`);
  return connector;
}
