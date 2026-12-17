/**
 * The text inside a file's bytes, whatever encoding Windows, Excel or an older program saved it in. Pure, so it is tested without
 * a device. A text file used to be read as UTF-8 only, so a CSV that Excel saved as "Unicode text" (UTF-16) came through as
 * letters with gaps between them, and one saved in the old Windows code page (Windows-1252) lost every accented letter and
 * curly quote. The order of checks: a byte order mark says the encoding outright; then UTF-16 without a mark (every other byte
 * zero); then strict UTF-8; and only when the bytes are not valid UTF-8, Windows-1252, the code page Windows uses for Western
 * languages.
 */

/* eslint-disable no-bitwise -- decoding text bytes is bit arithmetic by design */

export type TextEncodingName = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

export interface DecodedText { text: string; encoding: TextEncodingName }

// Windows-1252 differs from Latin-1 only in 0x80-0x9F. Five of those bytes are unassigned; they are kept as the C1 control.
const CP1252_HIGH = [
  0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x8d, 0x017d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x9d, 0x017e, 0x0178,
];

/** Bytes from base64 (what the file system returns for a byte read). */
export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Strings are built in slices: String.fromCharCode with millions of arguments overflows the stack. */
function codesToString(codes: ArrayLike<number>, length: number): string {
  let s = '';
  const step = 8192;
  for (let i = 0; i < length; i += step) {
    s += String.fromCharCode.apply(null, Array.prototype.slice.call(codes, i, Math.min(length, i + step)) as number[]);
  }
  return s;
}

/**
 * Decodes UTF-8, or returns null when the bytes are not valid UTF-8. With [partial] (the bytes were cut from a longer file) an
 * incomplete character at the very end is dropped instead of counting as invalid.
 */
export function decodeUtf8Strict(bytes: Uint8Array, start = 0, partial = false): string | null {
  const units = new Uint16Array(bytes.length - start);
  let n = 0;
  let i = start;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) { units[n++] = b; i++; continue; }
    let need: number; let cp: number; let min: number;
    if (b >= 0xc2 && b <= 0xdf) { need = 1; cp = b & 0x1f; min = 0x80; }
    else if (b >= 0xe0 && b <= 0xef) { need = 2; cp = b & 0x0f; min = 0x800; }
    else if (b >= 0xf0 && b <= 0xf4) { need = 3; cp = b & 0x07; min = 0x10000; }
    else return null;
    if (i + need >= bytes.length) {
      // The file ends partway through this character: invalid in a whole file, the cut edge of a partial read.
      if (!partial) return null;
      for (let k = i + 1; k < bytes.length; k++) if ((bytes[k] & 0xc0) !== 0x80) return null;
      break;
    }
    for (let k = 1; k <= need; k++) {
      const c = bytes[i + k];
      if ((c & 0xc0) !== 0x80) return null;
      cp = (cp << 6) | (c & 0x3f);
    }
    if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
    if (cp >= 0x10000) {
      const v = cp - 0x10000;
      units[n++] = 0xd800 + (v >> 10);
      units[n++] = 0xdc00 + (v & 0x3ff);
    } else units[n++] = cp;
    i += need + 1;
  }
  return codesToString(units, n);
}

function decodeUtf16(bytes: Uint8Array, start: number, littleEndian: boolean): string {
  const count = Math.floor((bytes.length - start) / 2);
  const units = new Uint16Array(count);
  for (let k = 0; k < count; k++) {
    const a = bytes[start + 2 * k]; const b = bytes[start + 2 * k + 1];
    units[k] = littleEndian ? a | (b << 8) : (a << 8) | b;
  }
  // A cut file can end on the first half of a surrogate pair; it is dropped rather than shown as a broken character.
  const last = count > 0 ? units[count - 1] : 0;
  return codesToString(units, last >= 0xd800 && last <= 0xdbff ? count - 1 : count);
}

export function decodeWindows1252(bytes: Uint8Array, start = 0): string {
  const units = new Uint16Array(bytes.length - start);
  for (let k = start; k < bytes.length; k++) {
    const b = bytes[k];
    units[k - start] = b >= 0x80 && b <= 0x9f ? CP1252_HIGH[b - 0x80] : b;
  }
  return codesToString(units, bytes.length - start);
}

/** UTF-16 without a byte order mark: in ordinary text nearly every other byte is zero. */
function unmarkedUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const sample = Math.min(bytes.length, 4096) & ~1;
  if (sample < 4) return null;
  let evenZero = 0; let oddZero = 0;
  for (let k = 0; k < sample; k += 2) { if (bytes[k] === 0) evenZero++; if (bytes[k + 1] === 0) oddZero++; }
  const pairs = sample / 2;
  if (oddZero > pairs * 0.4 && evenZero < pairs * 0.05) return 'utf-16le';
  if (evenZero > pairs * 0.4 && oddZero < pairs * 0.05) return 'utf-16be';
  return null;
}

/**
 * The text in [bytes]. Set [partial] when the bytes are only the start of a longer file, so a character cut at the end is
 * dropped instead of turning the whole read into Windows-1252.
 */
export function decodeTextBytes(bytes: Uint8Array, partial = false): DecodedText {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: decodeUtf8Strict(bytes, 3, partial) ?? decodeWindows1252(bytes, 3), encoding: 'utf-8' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return { text: decodeUtf16(bytes, 2, true), encoding: 'utf-16le' };
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return { text: decodeUtf16(bytes, 2, false), encoding: 'utf-16be' };
  const unmarked = unmarkedUtf16(bytes);
  if (unmarked) return { text: decodeUtf16(bytes, 0, unmarked === 'utf-16le'), encoding: unmarked };
  const utf8 = decodeUtf8Strict(bytes, 0, partial);
  if (utf8 !== null) return { text: utf8, encoding: 'utf-8' };
  return { text: decodeWindows1252(bytes), encoding: 'windows-1252' };
}
