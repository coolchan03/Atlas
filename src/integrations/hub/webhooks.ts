/** Inbound webhook signature checks and outbound delivery with retries. Secrets stay in references only. */
import { sha256 } from 'js-sha256';

export interface WebhookFetcherResult {
  ok: boolean;
  status: number;
  text?(): Promise<string>;
}

export type WebhookFetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<WebhookFetcherResult>;

export interface InboundWebhookInput {
  headers: Record<string, string | undefined>;
  body: string;
  secret: string;
  now?: number;
  toleranceMs?: number;
  signatureHeader?: string;
  timestampHeader?: string;
}

export interface WebhookCheckResult {
  ok: boolean;
  reason?: string;
  timestamp?: number;
}

function headerValue(headers: Record<string, string | undefined>, name: string): string {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return typeof value === 'string' ? value.trim() : '';
  }
  return '';
}

export function hmacSha256Hex(secret: string, message: string): string {
  return sha256.hmac(secret, message).toLowerCase();
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff = diff || Number(a.charCodeAt(i) !== b.charCodeAt(i));
  return diff === 0;
}

function parseTimestamp(raw: string): number | null {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value < 10_000_000_000 ? value * 1000 : value;
}

function signatureHex(raw: string): string {
  const value = raw.trim().toLowerCase();
  return value.startsWith('sha256=') ? value.slice(7) : value;
}

/**
 * Checks `X-Atlas-Signature: sha256=<hex>` over `${timestamp}.${body}`. Missing headers, stale timestamps,
 * bad signatures and missing secrets all fail closed. Timestamp accepts seconds or milliseconds.
 */
export function verifyInboundWebhook(input: InboundWebhookInput): WebhookCheckResult {
  const now = input.now ?? Date.now();
  const toleranceMs = input.toleranceMs ?? 5 * 60 * 1000;
  if (!input.secret || typeof input.body !== 'string') return { ok: false, reason: 'A webhook secret and body are required.' };
  if (!Number.isFinite(now) || toleranceMs <= 0) return { ok: false, reason: 'The webhook time window is invalid.' };
  const signature = headerValue(input.headers, input.signatureHeader ?? 'x-atlas-signature');
  const timestampRaw = headerValue(input.headers, input.timestampHeader ?? 'x-atlas-timestamp');
  if (!signature || !signatureHex(signature)) return { ok: false, reason: 'The webhook signature header is missing.' };
  if (!timestampRaw) return { ok: false, reason: 'The webhook timestamp header is missing.' };
  const timestamp = parseTimestamp(timestampRaw);
  if (timestamp === null) return { ok: false, reason: 'The webhook timestamp is invalid.' };
  if (Math.abs(now - timestamp) > toleranceMs) return { ok: false, reason: 'The webhook timestamp is outside the allowed time window.', timestamp };
  const expected = hmacSha256Hex(input.secret, `${timestampRaw}.${input.body}`);
  if (!constantTimeEqual(signatureHex(signature), expected)) return { ok: false, reason: 'The webhook signature is not valid.', timestamp };
  return { ok: true, timestamp };
}

export interface OutboundWebhookInput {
  url: string;
  payload: unknown;
  secret?: string;
  eventId?: string;
  now?: number;
  maxAttempts?: number;
  retryBaseMs?: number;
  /** Injectable wait for retry delays. Defaults to a real timer. */
  wait?: (ms: number) => Promise<void>;
  fetcher?: WebhookFetcher;
  signal?: AbortSignal;
}

export interface OutboundWebhookResult {
  ok: boolean;
  attempts: number;
  status?: number;
  eventId?: string;
  error?: string;
}

const defaultWait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function randomEventId(): string {
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function retryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

interface DeliveryAttempt {
  final: boolean;
  ok: boolean;
  status?: number;
  error?: string;
}

function networkErrorText(error: unknown): string {
  const detail = error instanceof Error ? error.message : 'network error';
  return `Could not reach the webhook receiver: ${detail}`;
}

async function attemptDelivery(fetcher: WebhookFetcher, url: string, request: { headers: Record<string, string>; body: string; signal?: AbortSignal }): Promise<DeliveryAttempt> {
  if (request.signal?.aborted) return { final: true, ok: false, error: 'The webhook delivery was stopped.' };
  try {
    const response = await fetcher(url, { method: 'POST', headers: request.headers, body: request.body, ...(request.signal ? { signal: request.signal } : {}) });
    if (response.ok) return { final: true, ok: true, status: response.status };
    const error = `The receiver answered HTTP ${response.status}.`;
    return { final: !retryableStatus(response.status), ok: false, status: response.status, error };
  } catch (error) {
    return { final: request.signal?.aborted === true, ok: false, error: request.signal?.aborted ? 'The webhook delivery was stopped.' : networkErrorText(error) };
  }
}

interface DeliveryPlan {
  ok: true;
  url: string;
  fetcher: WebhookFetcher;
  maxAttempts: number;
  baseMs: number;
  wait: (ms: number) => Promise<void>;
  eventId: string;
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal;
}

function buildDeliveryPlan(input: OutboundWebhookInput): DeliveryPlan | { ok: false; result: OutboundWebhookResult } {
  const url = input.url.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return { ok: false, result: { ok: false, attempts: 0, error: 'The webhook URL must start with https:// or http://.' } };
  const fetcher = input.fetcher ?? (fetch as unknown as WebhookFetcher);
  if (typeof fetcher !== 'function') return { ok: false, result: { ok: false, attempts: 0, error: 'No webhook sender is available.' } };
  const eventId = input.eventId?.trim() || randomEventId();
  let body: string;
  try { body = JSON.stringify(input.payload ?? null); } catch { return { ok: false, result: { ok: false, attempts: 0, eventId, error: 'The webhook payload is not valid JSON.' } }; }
  if (body.length > 512_000) return { ok: false, result: { ok: false, attempts: 0, eventId, error: 'The webhook payload is too large.' } };
  const timestamp = String(input.now ?? Date.now());
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-atlas-event-id': eventId, 'x-atlas-timestamp': timestamp };
  if (input.secret) {
    const signature = hmacSha256Hex(input.secret, `${timestamp}.${body}`);
    headers['x-atlas-signature'] = `sha256=${signature}`;
  }
  return {
    ok: true, url, fetcher, eventId, headers, body,
    maxAttempts: Math.max(1, Math.min(6, Math.floor(input.maxAttempts ?? 3))),
    baseMs: Math.max(0, Math.min(60_000, input.retryBaseMs ?? 250)),
    wait: input.wait ?? defaultWait,
    ...(input.signal ? { signal: input.signal } : {}),
  };
}

async function runDelivery(plan: DeliveryPlan): Promise<OutboundWebhookResult> {
  let lastStatus: number | undefined;
  let lastError = 'The webhook delivery failed.';
  for (let attempt = 1; attempt <= plan.maxAttempts; attempt += 1) {
    if (plan.signal?.aborted) return { ok: false, attempts: attempt - 1, eventId: plan.eventId, error: 'The webhook delivery was stopped.' };
    const result = await attemptDelivery(plan.fetcher, plan.url, { headers: plan.headers, body: plan.body, ...(plan.signal ? { signal: plan.signal } : {}) });
    lastStatus = result.status ?? lastStatus;
    lastError = result.error ?? lastError;
    if (result.final) {
      const base = { attempts: attempt, ...(result.status !== undefined ? { status: result.status } : {}), eventId: plan.eventId };
      return result.ok ? { ok: true, ...base } : { ok: false, ...base, error: lastError };
    }
    if (attempt < plan.maxAttempts) await plan.wait(plan.baseMs * 2 ** (attempt - 1));
  }
  return { ok: false, attempts: plan.maxAttempts, ...(lastStatus !== undefined ? { status: lastStatus } : {}), eventId: plan.eventId, error: lastError };
}

/** Sends a signed JSON webhook with bounded exponential retries. Retries network errors and 5xx/429/408 responses. */
export async function deliverOutboundWebhook(input: OutboundWebhookInput): Promise<OutboundWebhookResult> {
  const plan = buildDeliveryPlan(input);
  if (!plan.ok) return plan.result;
  return runDelivery(plan);
}
