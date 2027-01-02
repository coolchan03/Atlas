import { evaluatePolicy } from '../admin/policy';
import { redactText } from '../channelPlugins/security';
import { ConnectorError, type ConnectorActionContext } from './types';

export type QueryValue = string | number | boolean | undefined | null;

/** Builds a query string without sending undefined or empty values. */
export function withQuery(url: string, query: Record<string, QueryValue>): string {
  const parts = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && String(value).length > 0)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  if (!parts.length) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${parts.join('&')}`;
}

export interface FetchJsonOptions {
  method?: string;
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

/** JSON request with safe plain errors. Tokens never appear in thrown messages. */
// eslint-disable-next-line max-params -- keeping provider, URL and options separate keeps every call site readable
export async function fetchJson<T>(context: ConnectorActionContext, provider: string, url: string, options: FetchJsonOptions = {}): Promise<T> {
  if (context.adminPolicy) {
    const decision = evaluatePolicy(context.adminPolicy, {
      kind: 'connector', id: provider.trim().toLowerCase(), requiresNetwork: true,
    });
    if (!decision.allowed) throw new ConnectorError(provider, decision.reason);
  }
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };
  let response: Response;
  try {
    response = await context.fetch(url, {
      method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (error) {
    const message = redactText(error instanceof Error ? error.message : String(error), [options.token, context.accessToken]);
    const detail = message ? `: ${message}` : '.';
    throw new ConnectorError(provider, `${provider} could not be reached${detail}`);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const safe = redactText(text, [options.token, context.accessToken]).replace(/\s+/g, ' ').trim().slice(0, 180);
    const detail = safe ? `: ${safe}` : '.';
    throw new ConnectorError(provider, `${provider} answered HTTP ${response.status}${detail}`, response.status);
  }
  if (response.status === 204) return {} as T;
  const text = await response.text().catch(() => '');
  if (!text) return {} as T;
  try { return JSON.parse(text) as T; } catch { throw new ConnectorError(provider, `${provider} returned a reply that was not JSON.`, response.status); }
}

export function requireText(input: unknown, field: string, provider: string): string {
  const record = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const value = record[field];
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new ConnectorError(provider, `Enter ${field.replace(/_/g, ' ')} first.`);
  return text;
}

export function optionalText(input: unknown, field: string): string | undefined {
  const record = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const value = record[field];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function optionalNumber(input: unknown, field: string): number | undefined {
  const record = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const value = Number(record[field]);
  return Number.isFinite(value) ? value : undefined;
}

export function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
