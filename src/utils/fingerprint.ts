/* eslint-disable no-bitwise -- FNV-1a is defined on 32-bit integers */
/**
 * A short fingerprint of a text: 32-bit FNV-1a in hex. Equal texts always give equal values, and a changed text almost always
 * changes the value. It is for spotting change, not for security. Pure.
 */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
