/** Registry with approval, policy checks, health and usage audit for all integration kinds, plus safe persistence. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_ADMIN_POLICY, evaluatePolicy } from '../../admin/policy';
import type { AdminPolicy, PolicyRequest } from '../../admin/types';
import { logIgnored } from '../../utils/logIgnored';
import {
  INTEGRATION_KINDS, type IntegrationApproval, type IntegrationConsent, type IntegrationInput,
  type IntegrationKind, type IntegrationKindSummary, type IntegrationRecord, type IntegrationResult, type IntegrationStatus,
  type IntegrationSummary, type IntegrationUsageEvent,
} from './types';
import {
  INTEGRATION_SCOPE, diffIntegrationConsent, hasIntegrationApproval, validateIntegrationConfig, validateIntegrationInput,
} from './validation';

const MAX_ERROR = 500;
const MAX_DETAIL = 300;
const MAX_RESTORED = 500;
const STATUSES: readonly IntegrationStatus[] = ['connected', 'disconnected', 'error', 'disabled', 'pending'];
export const INTEGRATION_HUB_STORAGE_KEY = 'atlas.integration.hub.v1';

/** Storage adapter for the hub. Values are JSON text, so corrupt or old data never crashes the app. */
export interface IntegrationHubStorage {
  load(): Promise<string | null>;
  save(serialized: string): Promise<void>;
}

export class AsyncStorageIntegrationHubStorage implements IntegrationHubStorage {
  async load(): Promise<string | null> { return AsyncStorage.getItem(INTEGRATION_HUB_STORAGE_KEY); }
  async save(serialized: string): Promise<void> { await AsyncStorage.setItem(INTEGRATION_HUB_STORAGE_KEY, serialized); }
}

export class MemoryIntegrationHubStorage implements IntegrationHubStorage {
  state: string | null = null;
  async load(): Promise<string | null> { return this.state; }
  async save(serialized: string): Promise<void> { this.state = serialized; }
}

function redactText(value: string): string {
  return value
    .replace(/\b(token|api[_-]?key|authorization|password|pin|secret)\b\s*[:=]\s*(?:(?:bearer|basic)\s+)?\S+/gi, '$1 [redacted]')
    .replace(/\b(bearer|basic)\s+\S+/gi, '$1 [redacted]')
    .replace(/\b(sk|hf|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{8,}\b/g, '[redacted]');
}

function safeDetail(value: unknown, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  const cleaned = redactText(String(value)).replace(/\s+/g, ' ').trim().slice(0, max);
  return cleaned || undefined;
}

function cloneRecord(record: IntegrationRecord): IntegrationRecord {
  return JSON.parse(JSON.stringify(record)) as IntegrationRecord;
}

function cloneJson(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

function emptyKindSummary(): IntegrationKindSummary {
  return { total: 0, enabled: 0, connected: 0, error: 0, needsApproval: 0 };
}

function finiteTime(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function parseUsage(raw: unknown): IntegrationUsageEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: IntegrationUsageEvent[] = [];
  for (const item of raw.slice(-200)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const event = item as Record<string, unknown>;
    const at = finiteTime(event.at);
    if (at === undefined || typeof event.ok !== 'boolean') continue;
    const action = redactText(String(event.action ?? '')).trim().slice(0, 80) || 'call';
    out.push({
      at, action, ok: event.ok,
      ...(event.detail !== undefined ? { detail: safeDetail(event.detail, MAX_DETAIL) } : {}),
      ...(typeof event.durationMs === 'number' && Number.isFinite(event.durationMs) && event.durationMs >= 0 ? { durationMs: Math.round(event.durationMs) } : {}),
    });
  }
  return out;
}

function parseRecord(raw: unknown): IntegrationRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  const validated = validateIntegrationInput(source);
  if (!validated.ok) return null;
  const value = validated.value;
  if (!value.id) return null;
  const createdAt = finiteTime(source.createdAt);
  const updatedAt = finiteTime(source.updatedAt);
  if (createdAt === undefined || updatedAt === undefined) return null;
  const rawStatus = typeof source.status === 'string' && STATUSES.includes(source.status as IntegrationStatus) ? source.status as IntegrationStatus : null;
  if (!rawStatus) return null;
  const approvedAt = finiteTime(source.approvedAt);
  const lastCheckedAt = finiteTime(source.lastCheckedAt);
  const lastSuccessAt = finiteTime(source.lastSuccessAt);
  const errorDetail = safeDetail(source.lastError, MAX_ERROR);
  const enabled = value.enabled;
  const status = enabled ? (rawStatus === 'disabled' ? 'disconnected' : rawStatus) : 'disabled';
  return {
    id: value.id, kind: value.kind, name: value.name, config: cloneJson(value.config),
    ...(value.version ? { version: value.version } : {}), ...(value.source ? { source: value.source } : {}),
    enabled, status, permissions: [...value.permissions], scopes: [...value.scopes],
    ...(approvedAt !== undefined ? { approvedAt } : {}), createdAt, updatedAt,
    ...(lastCheckedAt !== undefined ? { lastCheckedAt } : {}), ...(lastSuccessAt !== undefined ? { lastSuccessAt } : {}),
    ...(errorDetail ? { lastError: errorDetail } : {}), usage: parseUsage(source.usage),
  };
}

/** Parses saved hub data. Invalid rows are dropped and corrupt JSON loads as empty. */
export function parseIntegrationHubSerialized(raw: string | null | undefined): IntegrationRecord[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown }).records)
    ? (parsed as { records: unknown[] }).records : [];
  const out: IntegrationRecord[] = [];
  const ids = new Set<string>();
  for (const item of list.slice(0, MAX_RESTORED)) {
    const record = parseRecord(item);
    if (!record || ids.has(record.id)) continue;
    ids.add(record.id);
    out.push(record);
  }
  return out;
}

export function serializeIntegrationHub(records: readonly IntegrationRecord[]): string {
  return JSON.stringify({ version: 1, records });
}

export class IntegrationHub {
  private readonly records = new Map<string, IntegrationRecord>();
  private readonly now: () => number;
  private readonly maxUsage: number;
  private readonly storage?: IntegrationHubStorage;
  private readonly policy: AdminPolicy;
  private readonly getPolicy?: () => AdminPolicy | null | undefined;
  private sequence = 0;

  constructor(options: { now?: () => number; maxUsage?: number; storage?: IntegrationHubStorage; policy?: AdminPolicy; getPolicy?: () => AdminPolicy | null | undefined } = {}) {
    this.now = options.now ?? Date.now;
    this.maxUsage = Math.max(5, Math.min(200, options.maxUsage ?? 50));
    this.storage = options.storage;
    this.policy = options.policy ?? EMPTY_ADMIN_POLICY;
    this.getPolicy = options.getPolicy;
  }

  /** Loads saved records. Corrupt data loads as an empty hub instead of throwing. */
  async load(): Promise<IntegrationRecord[]> {
    if (!this.storage) return this.listIntegrations();
    let raw: string | null = null;
    try { raw = await this.storage.load(); } catch (error) { logIgnored('integrations/hub/registry.ts load')(error); raw = null; }
    const restored = parseIntegrationHubSerialized(raw);
    this.records.clear();
    for (const record of restored) {
      this.records.set(record.id, record);
      const match = /-([0-9]+)$/.exec(record.id);
      if (match) this.sequence = Math.max(this.sequence, Number(match[1]));
    }
    return this.listIntegrations();
  }

  /** Saves the current records through the configured storage adapter. */
  async save(): Promise<void> {
    if (!this.storage) return;
    await this.storage.save(serializeIntegrationHub([...this.records.values()]));
  }

  private checkPolicy(record: { kind: IntegrationKind; id: string; config: Record<string, unknown> }, options: { externalSend?: boolean; approved?: boolean } = {}): { allowed: true } | { allowed: false; reason: string } {
    const policy = this.getPolicy ? this.getPolicy() : this.policy;
    if (!policy) return { allowed: true };
    const kindRequest = record.kind === 'openapi' ? 'connector' : record.kind === 'channel' || record.kind === 'email' ? 'channel' : 'tool';
    const direction = typeof record.config.direction === 'string' ? record.config.direction : 'inbound';
    const requiresNetwork = record.kind === 'a2a' || record.kind === 'openapi' || record.kind === 'channel' || record.kind === 'email'
      || (record.kind === 'mcp' && typeof record.config.url === 'string')
      || (record.kind === 'webhook' && (direction === 'outbound' || direction === 'both'));
    const request: PolicyRequest = kindRequest === 'connector'
      ? { kind: 'connector', id: record.id, requiresNetwork }
      : kindRequest === 'channel'
        ? { kind: 'channel', id: record.id, requiresNetwork, externalSend: options.externalSend === true, approved: options.approved === true }
        : { kind: 'tool', id: record.id, requiresNetwork, externalSend: options.externalSend === true, approved: options.approved === true };
    const decision = evaluatePolicy(policy, request);
    return decision.allowed ? { allowed: true } : { allowed: false, reason: decision.reason };
  }

  private nextId(kind: IntegrationKind): string {
    this.sequence += 1;
    let id = `${kind}-${this.sequence}`;
    while (this.records.has(id)) { this.sequence += 1; id = `${kind}-${this.sequence}`; }
    return id;
  }

  addIntegration(input: IntegrationInput, options: { approval?: IntegrationApproval } = {}): IntegrationResult {
    const validated = validateIntegrationInput(input);
    if (!validated.ok) return { ok: false, code: 'invalid', reason: validated.errors[0] ?? 'The integration is not valid.', errors: validated.errors };
    const value = validated.value;
    const id = value.id ?? this.nextId(value.kind);
    if (this.records.has(id)) return { ok: false, code: 'duplicate', reason: `An integration with id ${id} already exists.` };
    const policy = this.checkPolicy({ kind: value.kind, id, config: value.config });
    if (!policy.allowed) return { ok: false, code: 'policy-denied', reason: policy.reason };
    const consent: IntegrationConsent = { permissions: value.permissions, scopes: value.scopes };
    if (!hasIntegrationApproval(consent, options.approval)) {
      return { ok: false, code: 'consent-required', reason: 'Approve the requested permissions and scopes before adding this integration.', consent };
    }
    const timestamp = this.now();
    const record: IntegrationRecord = {
      id, kind: value.kind, name: value.name, config: cloneJson(value.config),
      ...(value.version ? { version: value.version } : {}), ...(value.source ? { source: value.source } : {}),
      enabled: value.enabled, status: value.enabled ? 'disconnected' : 'disabled',
      permissions: [...value.permissions], scopes: [...value.scopes], approvedAt: timestamp,
      createdAt: timestamp, updatedAt: timestamp, usage: [],
    };
    this.records.set(id, record);
    return { ok: true, integration: cloneRecord(record) };
  }

  getIntegration(id: string): IntegrationRecord | undefined {
    const record = this.records.get(id);
    return record ? cloneRecord(record) : undefined;
  }

  listIntegrations(filters: { kind?: IntegrationKind; enabled?: boolean } = {}): IntegrationRecord[] {
    return [...this.records.values()]
      .filter((record) => (!filters.kind || record.kind === filters.kind) && (filters.enabled === undefined || record.enabled === filters.enabled))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .map(cloneRecord);
  }

  removeIntegration(id: string): { ok: true } | { ok: false; code: 'not-found'; reason: string } {
    if (!this.records.delete(id)) return { ok: false, code: 'not-found', reason: `Integration ${id} was not found.` };
    return { ok: true };
  }

  setEnabled(id: string, enabled: boolean, options: { approved?: boolean } = {}): IntegrationResult {
    const record = this.records.get(id);
    if (!record) return { ok: false, code: 'not-found', reason: `Integration ${id} was not found.` };
    if (enabled && record.approvedAt === undefined) return { ok: false, code: 'consent-required', reason: 'Approve this integration before enabling it.' };
    if (enabled) {
      const policy = this.checkPolicy(record, {
        externalSend: record.kind === 'channel' || record.kind === 'email',
        approved: options.approved === true,
      });
      if (!policy.allowed) return { ok: false, code: 'policy-denied', reason: policy.reason };
    }
    record.enabled = enabled;
    record.status = enabled ? 'disconnected' : 'disabled';
    record.updatedAt = this.now();
    if (!enabled) delete record.lastError;
    return { ok: true, integration: cloneRecord(record) };
  }

  updateIntegration(id: string, patch: { name?: string; config?: Record<string, unknown>; version?: string }): IntegrationResult {
    const record = this.records.get(id);
    if (!record) return { ok: false, code: 'not-found', reason: `Integration ${id} was not found.` };
    const nextName = patch.name === undefined ? record.name : patch.name.trim().slice(0, 80);
    if (!nextName) return { ok: false, code: 'invalid', reason: 'name is required.' };
    let config = record.config;
    if (patch.config !== undefined) {
      try { config = validateIntegrationConfig(record.kind, patch.config); }
      catch (error) { return { ok: false, code: 'invalid', reason: error instanceof Error ? error.message : String(error) }; }
    }
    const policy = this.checkPolicy({ kind: record.kind, id: record.id, config });
    if (!policy.allowed) return { ok: false, code: 'policy-denied', reason: policy.reason };
    record.name = nextName;
    record.config = cloneJson(config);
    if (patch.version !== undefined) record.version = patch.version.trim().slice(0, 40);
    record.status = record.enabled ? 'disconnected' : 'disabled';
    delete record.lastError;
    record.updatedAt = this.now();
    return { ok: true, integration: cloneRecord(record) };
  }

  updatePermissions(id: string, permissions: string[], options: { scopes?: string[]; approval?: IntegrationApproval } = {}): IntegrationResult {
    const record = this.records.get(id);
    if (!record) return { ok: false, code: 'not-found', reason: `Integration ${id} was not found.` };
    const cleanPermissions = Array.from(new Set((Array.isArray(permissions) ? permissions : []).map((item) => item.trim()).filter(Boolean)));
    const cleanScopes = Array.from(new Set((Array.isArray(options.scopes) ? options.scopes : []).map((item) => item.trim()).filter(Boolean)));
    const bad = [...cleanPermissions, ...cleanScopes].find((item) => !INTEGRATION_SCOPE.test(item));
    if (bad) return { ok: false, code: 'invalid', reason: `Invalid permission or scope: ${bad.slice(0, 40)}` };
    const consent = diffIntegrationConsent({ permissions: record.permissions, scopes: record.scopes }, { permissions: cleanPermissions, scopes: cleanScopes });
    if (!hasIntegrationApproval(consent, options.approval)) {
      return { ok: false, code: 'consent-required', reason: 'Approve the new permissions and scopes before changing access.', consent };
    }
    record.permissions = cleanPermissions;
    record.scopes = cleanScopes;
    record.approvedAt = this.now();
    record.updatedAt = this.now();
    return { ok: true, integration: cloneRecord(record) };
  }

  recordHealth(id: string, ok: boolean, detail?: string): IntegrationRecord | undefined {
    const record = this.records.get(id);
    if (!record) return undefined;
    const timestamp = this.now();
    record.lastCheckedAt = timestamp;
    record.updatedAt = timestamp;
    if (ok) {
      record.status = record.enabled ? 'connected' : 'disabled';
      record.lastSuccessAt = timestamp;
      delete record.lastError;
    } else {
      record.status = record.enabled ? 'error' : 'disabled';
      record.lastError = safeDetail(detail, MAX_ERROR) ?? 'The integration check failed.';
    }
    return cloneRecord(record);
  }

  recordUsage(id: string, event: { action: string; ok: boolean; detail?: string; durationMs?: number }): boolean {
    const record = this.records.get(id);
    if (!record) return false;
    const action = redactText(String(event.action ?? '')).trim().slice(0, 80) || 'call';
    const entry: IntegrationUsageEvent = {
      at: this.now(), action, ok: event.ok === true,
      ...(event.detail !== undefined ? { detail: safeDetail(event.detail, MAX_DETAIL) } : {}),
      ...(typeof event.durationMs === 'number' && Number.isFinite(event.durationMs) && event.durationMs >= 0 ? { durationMs: Math.round(event.durationMs) } : {}),
    };
    record.usage = [...record.usage, entry].slice(-this.maxUsage);
    return true;
  }

  getUsage(id: string): IntegrationUsageEvent[] {
    return [...(this.records.get(id)?.usage ?? [])].map((event) => ({ ...event }));
  }

  summary(): IntegrationSummary {
    return summarizeIntegrationRecords([...this.records.values()]);
  }
}

export function integrationStatusLabel(status: IntegrationStatus): string {
  if (status === 'connected') return 'Connected';
  if (status === 'error') return 'Error';
  if (status === 'disabled') return 'Disabled';
  if (status === 'pending') return 'Needs approval';
  return 'Not checked yet';
}

export function summarizeIntegrationRecords(records: readonly IntegrationRecord[]): IntegrationSummary {
  const byKind = Object.fromEntries(INTEGRATION_KINDS.map((kind) => [kind, emptyKindSummary()])) as Record<IntegrationKind, IntegrationKindSummary>;
  let enabled = 0;
  for (const record of records) {
    const row = byKind[record.kind];
    row.total += 1;
    if (record.enabled) { row.enabled += 1; enabled += 1; }
    if (record.status === 'connected') row.connected += 1;
    if (record.status === 'error') row.error += 1;
    if (record.approvedAt === undefined) row.needsApproval += 1;
  }
  return { total: records.length, enabled, byKind };
}
