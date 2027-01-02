/* eslint-disable no-bitwise -- base64 and UTF-8 encoding work on bytes. */
/** Small UTF-8 and base64 helpers so connector code works without Buffer or btoa. */
export function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.codePointAt(i) ?? 0;
    if (code > 0xffff) i += 1;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return out;
}

const STANDARD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64FromBytes(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] & 0xff;
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] & 0xff : 0;
    const c = hasC ? bytes[i + 2] & 0xff : 0;
    out += STANDARD[a >> 2] + STANDARD[((a & 3) << 4) | (b >> 4)];
    out += hasB ? STANDARD[((b & 15) << 2) | (c >> 6)] : '=';
    out += hasC ? STANDARD[c & 63] : '=';
  }
  return out;
}

export function base64Encode(text: string): string {
  return base64FromBytes(utf8Bytes(text));
}

export function base64UrlEncode(text: string): string {
  return base64Encode(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/(=)+$/, '');
}

/** Decodes standard or URL-safe base64 into UTF-8 text. Invalid input returns an empty string. */
export function base64Decode(text: string): string {
  const clean = text.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    if (char === '=') break;
    const index = STANDARD.indexOf(char);
    if (index < 0) return '';
    value = (value << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 0xff);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++];
    if (first < 0x80) out += String.fromCharCode(first);
    else if (first < 0xe0 && i < bytes.length) out += String.fromCharCode(((first & 0x1f) << 6) | (bytes[i++] & 0x3f));
    else if (first < 0xf0 && i + 1 < bytes.length) out += String.fromCharCode(((first & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    else if (i + 2 < bytes.length) {
      const code = ((first & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      out += String.fromCodePoint(code);
    }
  }
  return out;
}
