/** One hub for MCP servers, A2A agents, OpenAPI actions, webhooks, channels and email. */

export const INTEGRATION_KINDS = ['mcp', 'a2a', 'openapi', 'webhook', 'channel', 'email'] as const;
export type IntegrationKind = typeof INTEGRATION_KINDS[number];

export const INTEGRATION_KIND_LABEL: Record<IntegrationKind, string> = {
  mcp: 'MCP server',
  a2a: 'A2A agent',
  openapi: 'OpenAPI connector',
  webhook: 'Webhook',
  channel: 'Chat channel',
  email: 'Email',
};

export type IntegrationStatus = 'connected' | 'disconnected' | 'error' | 'disabled' | 'pending';

export interface IntegrationUsageEvent {
  at: number;
  action: string;
  ok: boolean;
  detail?: string;
  durationMs?: number;
}

export interface IntegrationRecord {
  id: string;
  kind: IntegrationKind;
  name: string;
  config: Record<string, unknown>;
  version?: string;
  source?: string;
  enabled: boolean;
  status: IntegrationStatus;
  permissions: string[];
  scopes: string[];
  approvedAt?: number;
  createdAt: number;
  updatedAt: number;
  lastCheckedAt?: number;
  lastSuccessAt?: number;
  lastError?: string;
  usage: IntegrationUsageEvent[];
}

export interface IntegrationKindSummary {
  total: number;
  enabled: number;
  connected: number;
  error: number;
  needsApproval: number;
}

export interface IntegrationSummary {
  total: number;
  enabled: number;
  byKind: Record<IntegrationKind, IntegrationKindSummary>;
}

export interface IntegrationInput {
  id?: string;
  kind: IntegrationKind;
  name: string;
  config: Record<string, unknown>;
  permissions?: string[];
  scopes?: string[];
  version?: string;
  source?: string;
  enabled?: boolean;
}

export interface IntegrationApproval {
  permissions: string[];
  scopes?: string[];
}

export interface IntegrationConsent {
  permissions: string[];
  scopes: string[];
}

export type IntegrationFailureCode = 'invalid' | 'duplicate' | 'consent-required' | 'not-found' | 'policy-denied';

export type IntegrationResult =
  | { ok: true; integration: IntegrationRecord }
  | { ok: false; code: IntegrationFailureCode; reason: string; errors?: string[]; consent?: IntegrationConsent };
