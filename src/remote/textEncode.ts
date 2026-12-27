/* eslint-disable no-bitwise -- base64 and UTF-8 encoding are bit operations */
/**
 * Small text helpers for the remote and sandbox backends. They work on the phone and on the Windows app without Node
 * globals: UTF-8 bytes, base64 text, and a cap on how much of a long output is kept.
 */

/** UTF-8 bytes of a string, with surrogate pairs handled. */
export function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(++i);
      if (low >= 0xdc00 && low <= 0xdfff) code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
      else out.push(0xef, 0xbf, 0xbd);
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 of the UTF-8 bytes of a string. */
export function base64Utf8(text: string): string {
  const bytes = utf8Bytes(text);
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    parts.push(
      ALPHABET[a >> 2],
      ALPHABET[((a & 3) << 4) | (b >> 4)],
      i + 1 < bytes.length ? ALPHABET[((b & 15) << 2) | (c >> 6)] : '=',
      i + 2 < bytes.length ? ALPHABET[c & 63] : '=',
    );
  }
  return parts.join('');
}

/** The start of a long text, with a note when the rest was left out. */
export function capOutput(text: string, limit = 8000): string {
  return text.length > limit ? `${text.slice(0, limit)}\n[output cut at ${limit} characters]` : text;
}
