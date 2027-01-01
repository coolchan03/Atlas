/* eslint-disable no-bitwise -- timing-safe compare and Web Crypto signature decoding work on character/byte values. */
import { sha256 } from 'js-sha256';
import type { ChannelKind, HeaderMap } from './types';

/** Timing-safe string compare for signatures and tokens. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function hmacHex(secret: string, body: string): string {
  return sha256.hmac(secret, body).toLowerCase();
}

export const WEBHOOK_MAX_AGE_MS = 5 * 60 * 1000;
export const WEBHOOK_FUTURE_SKEW_MS = 60 * 1000;
const MAX_REPLAY_ENTRIES = 2000;
const seenWebhookRequests = new Map<string, number>();

/** Test helper only; clears the bounded in-memory replay cache. */
export function resetWebhookReplayCache(): void {
  seenWebhookRequests.clear();
}

/** Checks that a webhook timestamp is numeric and inside the allowed clock skew. Seconds and milliseconds are accepted. */
export function checkTimestampFreshness(input: {
  timestamp: string;
  now: number;
  maxAgeMs?: number;
  futureSkewMs?: number;
}): { ok: boolean; ms?: number; reason?: string } {
  if (!input.timestamp.trim()) return { ok: false, reason: 'Request timestamp is missing.' };
  const raw = Number(input.timestamp);
  if (!Number.isFinite(raw) || raw <= 0) return { ok: false, reason: 'Request timestamp is not valid.' };
  const ms = raw < 1e11 ? raw * 1000 : raw;
  const age = input.now - ms;
  if (age > (input.maxAgeMs ?? WEBHOOK_MAX_AGE_MS)) return { ok: false, reason: 'Request is too old.' };
  if (age < -(input.futureSkewMs ?? WEBHOOK_FUTURE_SKEW_MS)) return { ok: false, reason: 'Request timestamp is in the future.' };
  return { ok: true, ms };
}

/** Records a verified webhook request once; a repeat inside the replay window is rejected. */
export function registerWebhookReplay(input: {
  scope: string;
  timestamp: string;
  signature: string;
  body: string;
  now: number;
  ttlMs?: number;
}): boolean {
  for (const [key, expiresAt] of seenWebhookRequests) {
    if (expiresAt <= input.now) seenWebhookRequests.delete(key);
  }
  const key = sha256(`${input.scope}\n${input.timestamp}\n${input.signature}\n${input.body}`);
  if (seenWebhookRequests.has(key)) return false;
  seenWebhookRequests.set(key, input.now + Math.max(input.ttlMs ?? WEBHOOK_MAX_AGE_MS, 1000));
  while (seenWebhookRequests.size > MAX_REPLAY_ENTRIES) {
    const oldest = seenWebhookRequests.keys().next().value;
    if (oldest === undefined) break;
    seenWebhookRequests.delete(oldest);
  }
  return true;
}

/** Verifies an HMAC over `timestamp.body`, enforces freshness and rejects replayed requests. */
export function verifyTimestampedHmac(input: {
  secret: string;
  body: string;
  timestamp: string;
  signature: string;
  replayScope: string;
  now?: number;
  toleranceMs?: number;
}): { ok: boolean; reason?: string } {
  if (!input.secret) return { ok: false, reason: 'Webhook secret is not configured.' };
  const now = input.now ?? Date.now();
  const freshness = checkTimestampFreshness({ timestamp: input.timestamp, now, maxAgeMs: input.toleranceMs ?? WEBHOOK_MAX_AGE_MS });
  if (!freshness.ok) return { ok: false, reason: freshness.reason };
  const signed = `${input.timestamp}.${input.body}`;
  const expected = `sha256=${hmacHex(input.secret, signed)}`;
  if (!safeEqual(input.signature.trim().toLowerCase(), expected)) {
    return { ok: false, reason: 'Webhook signature does not match.' };
  }
  const fresh = registerWebhookReplay({
    scope: input.replayScope, timestamp: input.timestamp, signature: input.signature, body: input.body,
    now, ttlMs: input.toleranceMs ?? WEBHOOK_MAX_AGE_MS,
  });
  if (!fresh) return { ok: false, reason: 'Webhook request was already processed.' };
  return { ok: true };
}

/** Returns one header value as a trimmed string, or an empty string. */
export function headerValue(headers: HeaderMap, name: string): string {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  if (!key) return '';
  const value = headers[key];
  if (Array.isArray(value)) return String(value[0] ?? '').trim();
  return String(value ?? '').trim();
}

/** Replace known secrets before any error text leaves an adapter or reaches a log. */
export function redactText(text: string, secrets: readonly (string | null | undefined)[] = []): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret || secret.length < 3) continue;
    out = out.split(secret).join('[secret]');
  }
  return out.replace(/\b(sk|hf|ghp|gho|xox[abp]|xapp)-[A-Za-z0-9_-]{8,}\b/g, '[secret]')
    .replace(/\b(bearer|token|secret|authorization)\b\s*[:=]?\s*\S+/gi, '$1 [secret]');
}

/** A safe network error. Never includes a token or raw authorization header. */
export function safeRequestError(provider: string, status: number): string {
  return `${provider} answered with HTTP ${status}.`;
}

export async function resolveSecretOrError(
  runtime: { getSecret: (ref: string) => Promise<string | null> },
  ref: string | undefined,
  label: string,
): Promise<string> {
  if (!ref) throw new Error(`${label} is not configured.`);
  const value = await runtime.getSecret(ref).catch(() => null);
  if (!value) throw new Error(`${label} is missing from secure storage.`);
  return value;
}

export async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function normalizeBaseUrl(raw: string, fallback: string): string {
  return (raw || fallback).trim().replace(/\/+$/, '');
}

function bytesFromBase64(text: string): Uint8Array | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = text.replace(/\s+/g, '');
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) return null;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1]);
    if (a < 0 || b < 0) return null;
    const padC = clean[i + 2] === '=';
    const padD = clean[i + 3] === '=';
    if (padC && !padD) return null;
    const c = padC ? 0 : alphabet.indexOf(clean[i + 2]);
    const d = padD ? 0 : alphabet.indexOf(clean[i + 3]);
    if (c < 0 || d < 0) return null;
    out.push(((a << 2) | (b >> 4)) & 0xff);
    if (!padC) out.push((((b & 15) << 4) | (c >> 2)) & 0xff);
    if (!padD) out.push((((c & 3) << 6) | d) & 0xff);
  }
  return Uint8Array.from(out);
}

function utf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}

/** Default Discord interaction signature check using Web Crypto Ed25519 when the platform provides it. */
// eslint-disable-next-line max-params -- Ed25519 verification takes the public key, signature, timestamp and raw body
export async function verifyDiscordSignatureDefault(publicKey: string, signature: string, timestamp: string, body: string): Promise<boolean> {
  const subtle = (globalThis as any)?.crypto?.subtle;
  if (!subtle || typeof subtle.importKey !== 'function' || typeof subtle.verify !== 'function' || !publicKey || !signature) return false;
  try {
    const raw = bytesFromBase64(publicKey);
    const sig = bytesFromBase64(signature);
    if (!raw || !sig || raw.length !== 32 || sig.length !== 64) return false;
    const key = await subtle.importKey('raw', raw, { name: 'Ed25519' }, false, ['verify']);
    const data = utf8Bytes(`${timestamp}${body}`);
    return await subtle.verify('Ed25519', key, sig, data) === true;
  } catch {
    return false;
  }
}


export function channelDisplayName(kind: ChannelKind): string {
  if (kind === 'whatsapp') return 'WhatsApp';
  if (kind === 'teams') return 'Microsoft Teams';
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}
