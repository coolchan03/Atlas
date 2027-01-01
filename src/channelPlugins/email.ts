/* eslint-disable no-bitwise -- the small base64 decoder works on bits. */
import type {
  ChannelAdapter, ChannelConfig, ChannelHealth, ChannelSendResult, ChannelVerifyResult, EmailChannelConfig,
  InboundMessage, OutboundMessage, ParsedInbound,
} from './types';
import { validateChannelBase } from './policy';
import {
  headerValue, isRecord, normalizeBaseUrl, readJsonBody, redactText, resolveSecretOrError,
  safeRequestError, stringValue, verifyTimestampedHmac,
} from './security';

function asEmail(config: ChannelConfig): EmailChannelConfig {
  if (config.kind !== 'email') throw new Error('Channel type does not match this adapter.');
  return config;
}

function emailBase(config: EmailChannelConfig): string {
  const base = normalizeBaseUrl(config.bridgeUrl, '');
  if (!/^https?:\/\//i.test(base)) throw new Error('Email bridge address must start with https:// or http://.');
  return base;
}

function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return out;
}

/** Decodes UTF-8 bytes with replacement characters for invalid sequences. */
// eslint-disable-next-line complexity -- UTF-8 byte validation needs several branch checks.
function decodeUtf8(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i];
    let code = 0xfffd;
    let take = 1;
    if (first < 0x80) { code = first; take = 1; }
    else if ((first & 0xe0) === 0xc0 && i + 1 < bytes.length && (bytes[i + 1] & 0xc0) === 0x80) {
      code = ((first & 0x1f) << 6) | (bytes[i + 1] & 0x3f); take = 2;
      if (code < 0x80) code = 0xfffd;
    } else if ((first & 0xf0) === 0xe0 && i + 2 < bytes.length && (bytes[i + 1] & 0xc0) === 0x80 && (bytes[i + 2] & 0xc0) === 0x80) {
      code = ((first & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f); take = 3;
      if (code < 0x800 || (code >= 0xd800 && code <= 0xdfff)) code = 0xfffd;
    } else if ((first & 0xf8) === 0xf0 && i + 3 < bytes.length && (bytes[i + 1] & 0xc0) === 0x80 && (bytes[i + 2] & 0xc0) === 0x80 && (bytes[i + 3] & 0xc0) === 0x80) {
      code = ((first & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f); take = 4;
      if (code < 0x10000 || code > 0x10ffff) code = 0xfffd;
    }
    out += String.fromCodePoint(code);
    i += take;
  }
  return out;
}

function decodeQuotedPrintableBytes(text: string): number[] {
  const soft = text.replace(/[=]\r?\n/g, '');
  const out: number[] = [];
  for (let i = 0; i < soft.length; i += 1) {
    const hex = soft.slice(i + 1, i + 3);
    if (soft[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      out.push(parseInt(hex, 16));
      i += 2;
      continue;
    }
    const code = soft.codePointAt(i) ?? 0;
    const ch = String.fromCodePoint(code);
    if (code > 0xffff) i += 1;
    out.push(...utf8Bytes(ch));
  }
  return out;
}

function decodeQuotedPrintable(text: string): string {
  return decodeUtf8(decodeQuotedPrintableBytes(text));
}

function decodeBase64Bytes(text: string): number[] {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = text.replace(/[^A-Za-z0-9+/=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    if (char === '=') break;
    value = (value << 6) | alphabet.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 0xff);
    }
  }
  return bytes;
}

function decodeBase64(text: string): string {
  return decodeUtf8(decodeBase64Bytes(text));
}

function decodeHeaderWords(text: string): string {
  return text.replace(/[=]\?([^?]+)\?([bBqQ])\?([^?]*)\?[=]/g, (_match: string, ...parts: string[]) => {
    const encoding = parts[1];
    const data = parts[2];
    try { return encoding.toLowerCase() === 'b' ? decodeBase64(data) : decodeQuotedPrintable(data.replace(/_/g, ' ')); }
    catch { return data; }
  });
}

function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num))).replace(/\s+\n/g, '\n').replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n').trim();
}

function decodeBody(body: string, encoding: string, contentType: string): string {
  let decoded = body;
  const enc = encoding.toLowerCase();
  if (enc === 'quoted-printable') decoded = decodeQuotedPrintable(body);
  else if (enc === 'base64') decoded = decodeBase64(body);
  if (contentType.toLowerCase().includes('text/html')) return stripHtml(decoded).trim();
  return decoded.trim();
}

function splitHeaders(raw: string): { headers: Record<string, string>; body: string } {
  const normalized = raw.replace(/\r\n/g, '\n');
  const split = normalized.indexOf('\n\n');
  const head = split === -1 ? normalized : normalized.slice(0, split);
  const body = split === -1 ? '' : normalized.slice(split + 2);
  const headers: Record<string, string> = {};
  let current = '';
  for (const line of head.split('\n')) {
    if (/^\s/.test(line) && current) { headers[current] = `${headers[current]} ${line.trim()}`; continue; }
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    current = line.slice(0, colon).trim().toLowerCase();
    headers[current] = line.slice(colon + 1).trim();
  }
  return { headers, body };
}

function pickTextBody(headers: Record<string, string>, body: string): string {
  const contentType = headers['content-type'] ?? 'text/plain';
  const boundaryMatch = /boundary="?([^";]+)"?/i.exec(contentType);
  if (contentType.toLowerCase().startsWith('multipart/') && boundaryMatch) {
    const boundary = `--${boundaryMatch[1]}`;
    const parts = body.split(boundary).slice(1, -1);
    let html = '';
    for (const part of parts) {
      const parsed = splitHeaders(part.replace(/^\n+/, '').replace(/\n+$/, ''));
      const type = parsed.headers['content-type'] ?? 'text/plain';
      const decoded = decodeBody(parsed.body, parsed.headers['content-transfer-encoding'] ?? '', type);
      if (type.toLowerCase().includes('text/plain') && decoded) return decoded;
      if (type.toLowerCase().includes('text/html') && decoded && !html) html = decoded;
    }
    return html;
  }
  return decodeBody(body, headers['content-transfer-encoding'] ?? '', contentType);
}

export interface ParsedEmail {
  fromEmail: string;
  fromName?: string;
  subject: string;
  text: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string;
  date?: number;
}

/** Parses the common RFC822 shapes: plain text, HTML and multipart with quoted-printable or base64. */
export function parseRfc822(raw: string): ParsedEmail {
  const { headers, body } = splitHeaders(raw);
  const fromRaw = decodeHeaderWords(headers.from ?? '');
  const angle = /<([^>]+)>/.exec(fromRaw);
  const fromEmail = (angle ? angle[1] : fromRaw).trim().toLowerCase();
  const nameMatch = /^([^<]+)</.exec(fromRaw);
  const date = headers.date ? Date.parse(headers.date) : NaN;
  const messageId = (headers['message-id'] ?? '').replace(/^<|>$/g, '').trim();
  return {
    fromEmail,
    ...(nameMatch && nameMatch[1].trim() ? { fromName: nameMatch[1].trim().replace(/^"|"$/g, '') } : {}),
    subject: decodeHeaderWords(headers.subject ?? ''),
    text: pickTextBody(headers, body),
    ...(messageId ? { messageId } : {}),
    ...(headers['in-reply-to'] ? { inReplyTo: headers['in-reply-to'].replace(/^<|>$/g, '').trim() } : {}),
    ...(headers.references ? { references: headers.references } : {}),
    ...(Number.isFinite(date) ? { date } : {}),
  };
}

export const emailChannelAdapter: ChannelAdapter = {
  kind: 'email',
  label: 'Email',
  permissions: ['receive', 'send'],

  validateConfig(config) {
    if (config.kind !== 'email') return ['Channel type does not match this adapter.'];
    const errors = validateChannelBase(config);
    if (!/^https?:\/\//i.test(config.bridgeUrl ?? '')) errors.push('Email bridge address must start with https:// or http://.');
    if (!config.inboxAddress?.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(config.inboxAddress.trim())) errors.push('Email inbox address is not valid.');
    return errors;
  },

  async verifyInbound({ config, headers, rawBody, runtime }): Promise<ChannelVerifyResult> {
    if (runtime.verifyEmailAuth) {
      let ok = false;
      try { ok = await runtime.verifyEmailAuth(headers, rawBody, config); } catch { ok = false; }
      return ok ? { ok: true } : { ok: false, reason: 'Email bridge was not verified.' };
    }
    const email = asEmail(config);
    if (email.bridgeSecretRef) {
      let secret = '';
      try { secret = await resolveSecretOrError(runtime, email.bridgeSecretRef, 'Email bridge secret'); }
      catch (error) { return { ok: false, reason: error instanceof Error ? error.message : 'Email bridge secret is missing.' }; }
      const signature = headerValue(headers, 'x-atlas-signature');
      const timestamp = headerValue(headers, 'x-atlas-timestamp');
      if (!signature) return { ok: false, reason: 'Email bridge signature header is missing.' };
      const verified = verifyTimestampedHmac({
        secret, body: rawBody, timestamp, signature, replayScope: `email:${email.id}`, now: runtime.now?.(),
      });
      return verified.ok ? { ok: true } : { ok: false, reason: verified.reason ?? 'Email bridge request was not verified.' };
    }
    if (email.allowUnsignedBridge === true) return { ok: true };
    return { ok: false, reason: 'Email bridge verification is not configured.' };
  },

  parseInbound(config, rawBody): ParsedInbound {
    try {
      const payload = JSON.parse(rawBody) as unknown;
      const raw = typeof payload === 'string' ? payload : isRecord(payload) && typeof payload.raw === 'string' ? payload.raw : rawBody;
      const parsed = parseRfc822(raw);
      if (!parsed.fromEmail || !parsed.text) return { messages: [] };
      asEmail(config);
      const threadId = parsed.references || parsed.inReplyTo || parsed.subject || undefined;
      const message: InboundMessage = {
        channelKind: 'email', channelId: parsed.fromEmail, messageId: parsed.messageId || `email-${parsed.date ?? Date.now()}`,
        senderId: parsed.fromEmail, ...(parsed.fromName ? { senderName: parsed.fromName } : {}),
        text: parsed.text, isDirect: true, isGroup: false, mentionsSelf: true,
        ...(parsed.date ? { timestamp: parsed.date } : {}),
        ...(threadId ? { threadId } : {}),
      };
      return { messages: [message] };
    } catch { return { messages: [] }; }
  },

  async send(config, message: OutboundMessage, runtime): Promise<ChannelSendResult> {
    const email = asEmail(config);
    let token = '';
    try {
      if (email.bridgeTokenRef) token = await resolveSecretOrError(runtime, email.bridgeTokenRef, 'Email bridge token');
      const response = await runtime.fetch(`${emailBase(email)}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          from: email.inboxAddress, to: message.channelId, subject: message.subject ?? 'Atlantis message',
          text: message.text, ...(message.replyToId ? { inReplyTo: message.replyToId } : {}),
        }),
      });
      if (!response.ok) return { ok: false, error: safeRequestError('Email bridge', response.status) };
      const body = await readJsonBody(response);
      return { ok: true, ...(isRecord(body) && stringValue(body.messageId) ? { messageId: stringValue(body.messageId) } : {}) };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : 'Email request failed.', [token]) };
    }
  },

  async health(config, runtime): Promise<ChannelHealth> {
    const errors = this.validateConfig(config);
    if (errors.length) return { state: 'needs-setup', detail: errors[0] };
    const email = asEmail(config);
    if (!runtime.verifyEmailAuth && !email.bridgeSecretRef && email.allowUnsignedBridge !== true) {
      return { state: 'needs-setup', detail: 'Email bridge verification is not configured.' };
    }
    if (email.bridgeTokenRef) {
      try {
        const token = await resolveSecretOrError(runtime, email.bridgeTokenRef, 'Email bridge token');
        if (!token) return { state: 'needs-setup', detail: 'Email bridge token is missing.' };
      } catch (error) {
        return { state: 'needs-setup', detail: redactText(error instanceof Error ? error.message : 'Email setup is incomplete.') };
      }
    }
    return { state: 'ready', detail: 'Email bridge, inbox address and verification are configured.' };
  },
};
