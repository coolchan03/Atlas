/** Validation for the unified integration hub. Secrets are references only; inline credentials are refused. */
import { INTEGRATION_KINDS, type IntegrationApproval, type IntegrationConsent, type IntegrationKind } from './types';

export const INTEGRATION_ID = /^[a-z0-9][a-z0-9._-]{1,63}$/;
export const INTEGRATION_SCOPE = /^[a-z][a-z0-9_.:-]{1,63}$/;
export const SECRET_REF_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const CONFIG_LIMIT = 100_000;

const DEFAULT_PERMISSIONS: Record<IntegrationKind, string[]> = {
  mcp: ['network', 'tools.invoke'],
  a2a: ['network'],
  openapi: ['network'],
  webhook: ['webhook'],
  channel: ['network', 'channels.send'],
  email: ['network'],
};

const SECRET_KEY = /token|secret|password|passwd|api[-_]?key|authorization|cookie|private[-_]?key/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function httpUrl(value: unknown, label: string): string {
  const url = text(value);
  if (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 500) throw new Error(`${label} must start with https:// or http://.`);
  return url.replace(/\/+$/, '');
}

function optionalSecretRef(value: unknown, label = 'secretRef'): string | undefined {
  if (value === undefined) return undefined;
  const ref = text(value);
  if (!SECRET_REF_NAME.test(ref)) throw new Error(`${label} must be a secret reference name, not a secret value.`);
  return ref;
}

function optionalString(value: unknown, max = 200): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error('Expected text.');
  return value.trim().slice(0, max);
}

function checkSecurityList(value: unknown, path: string, depth: number): void {
  if (depth > 10 || !Array.isArray(value) || value.length > 50) throw new Error(`${path} must be a list of at most 50 security requirements.`);
  for (const group of value) {
    if (!isRecord(group) || Object.keys(group).length > 20) throw new Error(`${path} contains an invalid security requirement.`);
    for (const scopes of Object.values(group)) {
      if (!Array.isArray(scopes) || scopes.length > 50 || scopes.some((scope) => typeof scope !== 'string' || scope.length > 200)) {
        throw new Error(`${path} security scopes must be lists of text.`);
      }
    }
  }
}

function checkSafeConfig(value: unknown, path: string, depth: number): void {
  if (depth > 10) throw new Error('The integration config is nested too deeply.');
  if (Array.isArray(value)) {
    if (value.length > 500) throw new Error(`${path} has too many entries.`);
    value.forEach((item, index) => checkSafeConfig(item, `${path}[${index}]`, depth + 1));
    return;
  }
  if (!isRecord(value)) return;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new Error(`The integration config contains a forbidden key: ${key}`);
    if (key === 'security') { checkSecurityList(value[key], `${path}.security`, depth + 1); continue; }
    const refLike = /refs?$/i.test(key) || key === 'secretRef';
    if (SECRET_KEY.test(key) && !refLike) throw new Error(`Use secretRef instead of an inline credential (${path}.${key}).`);
    checkSafeConfig(value[key], `${path}.${key}`, depth + 1);
  }
}

function validateList(raw: unknown, label: string, pattern: RegExp): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`${label} must be a list.`);
  if (raw.length > 30) throw new Error(`${label} has too many entries.`);
  const values: string[] = [];
  for (const item of raw) {
    const value = typeof item === 'string' ? item.trim() : '';
    if (!pattern.test(value)) throw new Error(`${label} contains an invalid entry: ${String(item).slice(0, 40)}`);
    if (!values.includes(value)) values.push(value);
  }
  return values;
}

function validateStringList(value: unknown, label: string, maxItems: number): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`);
  const values = value.map((item) => text(item)).filter(Boolean);
  if (values.length > maxItems || values.some((item) => item.length > 160)) throw new Error(`${label} has an invalid entry.`);
  return Array.from(new Set(values));
}

function validateOpenApiConfig(config: Record<string, unknown>): Record<string, unknown> {
  const baseUrl = httpUrl(config.baseUrl, 'OpenAPI baseUrl');
  const specUrl = config.specUrl === undefined ? undefined : httpUrl(config.specUrl, 'OpenAPI specUrl');
  if (config.actions !== undefined) {
    if (!Array.isArray(config.actions) || config.actions.length > 200) throw new Error('OpenAPI actions must be a list of at most 200 entries.');
    config.actions.forEach((action, index) => {
      if (!isRecord(action) || !text(action.name) || !text(action.path) || !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(text(action.method).toUpperCase())) {
        throw new Error(`OpenAPI action ${index + 1} is invalid.`);
      }
    });
  }
  return { baseUrl, ...(specUrl ? { specUrl } : {}), ...(config.actions !== undefined ? { actions: config.actions } : {}) };
}

function validateWebhookConfig(config: Record<string, unknown>): Record<string, unknown> {
  const direction = text(config.direction);
  if (!['inbound', 'outbound', 'both'].includes(direction)) throw new Error('Webhook direction must be inbound, outbound or both.');
  const outbound = direction === 'outbound' || direction === 'both';
  const targetUrl = outbound ? httpUrl(config.targetUrl, 'Webhook targetUrl') : undefined;
  const path = config.path === undefined ? undefined : optionalString(config.path, 120);
  if (path && !path.startsWith('/')) throw new Error('Webhook path must start with /.');
  const secretRef = optionalSecretRef(config.secretRef);
  const tolerance = config.toleranceMs === undefined ? undefined : Number(config.toleranceMs);
  if (tolerance !== undefined && (!Number.isFinite(tolerance) || tolerance < 1000 || tolerance > 86_400_000)) throw new Error('Webhook toleranceMs must be between 1000 and 86400000.');
  return {
    direction, ...(path ? { path } : {}), ...(targetUrl ? { targetUrl } : {}), ...(secretRef ? { secretRef } : {}),
    ...(tolerance !== undefined ? { toleranceMs: tolerance } : {}),
  };
}

function validateChannelConfig(config: Record<string, unknown>): Record<string, unknown> {
  const provider = text(config.provider).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(provider)) throw new Error('Channel provider must be a short name such as slack, discord or teams.');
  const allowlist = validateStringList(config.allowlist, 'Channel allowlist', 200);
  const secretRef = optionalSecretRef(config.secretRef);
  if (config.mentionOnly !== undefined && typeof config.mentionOnly !== 'boolean') throw new Error('Channel mentionOnly must be true or false.');
  return {
    provider, ...(allowlist ? { allowlist } : {}), ...(secretRef ? { secretRef } : {}),
    ...(config.mentionOnly !== undefined ? { mentionOnly: config.mentionOnly } : {}),
  };
}

function validateMcpConfig(config: Record<string, unknown>): Record<string, unknown> {
  const url = config.url === undefined ? undefined : httpUrl(config.url, 'MCP url');
  const command = optionalString(config.command, 300);
  if (!url && !command) throw new Error('MCP config needs a url or a local command.');
  const secretRef = optionalSecretRef(config.secretRef);
  const transport = config.transport === undefined ? undefined : text(config.transport);
  if (transport && !['http', 'sse', 'stdio'].includes(transport)) throw new Error('MCP transport must be http, sse or stdio.');
  return { ...(url ? { url } : {}), ...(command ? { command } : {}), ...(transport ? { transport } : {}), ...(secretRef ? { secretRef } : {}) };
}

function validateEmailConfig(config: Record<string, unknown>): Record<string, unknown> {
  const address = text(config.address);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254) throw new Error('Email address is invalid.');
  const secretRef = optionalSecretRef(config.secretRef);
  const port = config.port === undefined ? undefined : Number(config.port);
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) throw new Error('Email port must be between 1 and 65535.');
  for (const key of ['imapHost', 'smtpHost'] as const) {
    const host = optionalString(config[key], 253);
    if (host && !/^[a-z0-9.-]+$/i.test(host)) throw new Error(`${key} is not a valid host name.`);
  }
  for (const key of ['inbound', 'outbound'] as const) {
    if (config[key] !== undefined && typeof config[key] !== 'boolean') throw new Error(`Email ${key} must be true or false.`);
  }
  const out: Record<string, unknown> = { address, ...(secretRef ? { secretRef } : {}) };
  if (port !== undefined) out.port = port;
  for (const key of ['imapHost', 'smtpHost'] as const) { const host = optionalString(config[key], 253); if (host) out[key] = host; }
  for (const key of ['inbound', 'outbound'] as const) { if (typeof config[key] === 'boolean') out[key] = config[key]; }
  return out;
}

/** Validates and normalizes kind-specific config. Throws a plain error for anything unsafe or malformed. */
export function validateIntegrationConfig(kind: IntegrationKind, raw: Record<string, unknown>): Record<string, unknown> {
  if (!INTEGRATION_KINDS.includes(kind)) throw new Error('Unknown integration kind.');
  if (!isRecord(raw)) throw new Error('Integration config must be an object.');
  let serialized: string;
  try { serialized = JSON.stringify(raw); } catch { throw new Error('Integration config must be JSON data.'); }
  if (serialized.length > CONFIG_LIMIT) throw new Error('Integration config is too large.');
  checkSafeConfig(raw, 'config', 0);
  switch (kind) {
    case 'mcp': return validateMcpConfig(raw);
    case 'a2a': {
      const endpoint = httpUrl(raw.endpoint, 'A2A endpoint');
      const agentCardUrl = raw.agentCardUrl === undefined ? undefined : httpUrl(raw.agentCardUrl, 'A2A agentCardUrl');
      return { endpoint, ...(agentCardUrl ? { agentCardUrl } : {}) };
    }
    case 'openapi': return validateOpenApiConfig(raw);
    case 'webhook': return validateWebhookConfig(raw);
    case 'channel': return validateChannelConfig(raw);
    case 'email': return validateEmailConfig(raw);
  }
}

export interface NormalizedIntegrationInput {
  id?: string;
  kind: IntegrationKind;
  name: string;
  config: Record<string, unknown>;
  permissions: string[];
  scopes: string[];
  version?: string;
  source?: string;
  enabled: boolean;
}

export function validateIntegrationInput(input: unknown): { ok: true; value: NormalizedIntegrationInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['Integration input must be an object.'] };
  const kind = text(input.kind) as IntegrationKind;
  if (!INTEGRATION_KINDS.includes(kind)) errors.push(`kind must be one of: ${INTEGRATION_KINDS.join(', ')}.`);
  const id = input.id === undefined ? undefined : text(input.id);
  if (id !== undefined && !INTEGRATION_ID.test(id)) errors.push('id must use lower-case letters, numbers, dots, dashes or underscores (2 to 64 characters).');
  const name = text(input.name).replace(/\s+/g, ' ').slice(0, 80);
  if (!name) errors.push('name is required.');
  let permissions: string[] = [];
  let scopes: string[] = [];
  try {
    permissions = input.permissions === undefined ? [...(DEFAULT_PERMISSIONS[kind] ?? [])] : validateList(input.permissions, 'permissions', INTEGRATION_SCOPE);
    scopes = validateList(input.scopes, 'scopes', INTEGRATION_SCOPE);
  } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  let config: Record<string, unknown> = {};
  if (!errors.length) {
    try { config = validateIntegrationConfig(kind, input.config as Record<string, unknown>); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  }
  const version = optionalString(input.version, 40);
  const source = optionalString(input.source, 80);
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') errors.push('enabled must be true or false.');
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      ...(id ? { id } : {}), kind, name, config, permissions, scopes,
      ...(version ? { version } : {}), ...(source ? { source } : {}), enabled: input.enabled !== false,
    },
  };
}

export function diffIntegrationConsent(previous: Pick<IntegrationConsent, 'permissions' | 'scopes'> | null | undefined, next: IntegrationConsent): IntegrationConsent {
  const oldPermissions = new Set(previous?.permissions ?? []);
  const oldScopes = new Set(previous?.scopes ?? []);
  const permissions = next.permissions.filter((item) => !oldPermissions.has(item));
  const scopes = next.scopes.filter((item) => !oldScopes.has(item));
  return { permissions, scopes };
}

export function hasIntegrationApproval(required: IntegrationConsent, approval: IntegrationApproval | undefined): boolean {
  if (required.permissions.length === 0 && required.scopes.length === 0) return true;
  if (!approval) return false;
  const permissions = new Set(approval.permissions ?? []);
  const scopes = new Set(approval.scopes ?? []);
  return required.permissions.every((item) => permissions.has(item)) && required.scopes.every((item) => scopes.has(item));
}
