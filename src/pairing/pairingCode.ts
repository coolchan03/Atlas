/**
 * Pairing codes. Two things live here:
 * - codeForLink: the eight-character code both phones show for an invitation. The app uses it in the pairing screens.
 * - createPairing and checkPairing: a typed code with a five-minute expiry and a lockout after five wrong tries. The app does
 *   not use them yet. The invitation's own ten-minute expiry is enforced natively (AtlasNearbySyncModule).
 * The alphabet leaves out 0, O, 1, I and L so a code read aloud or copied by hand is not confused. Pure.
 */

export const PAIRING_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const PAIRING_LENGTH = 8;
export const PAIRING_TTL_MS = 5 * 60 * 1000;
export const PAIRING_MAX_FAILURES = 5;

export interface PendingPairing { code: string; expiresAt: number; failures: number }
export type PairingVerdict = { ok: true } | { ok: false; reason: 'expired' | 'locked' | 'mismatch' };

/** Upper-case, with spaces and dashes removed, so "abcd-2345" and "ABCD 2345" are the same code. */
export const normalizeCode = (input: string): string => input.replace(/[\s-]/g, '').toUpperCase();

/** The code as shown to the person: two groups of four, joined by a dash. */
export const formatCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

/** A new code. `random` must return numbers in [0, 1); pass a cryptographic source in the app. */
export function createPairing(random: () => number, now: number): PendingPairing {
  let code = '';
  for (let i = 0; i < PAIRING_LENGTH; i += 1) {
    const r = random();
    if (!(r >= 0 && r < 1)) throw new Error('random source must return a number in [0, 1)');
    code += PAIRING_ALPHABET[Math.floor(r * PAIRING_ALPHABET.length)];
  }
  return { code, expiresAt: now + PAIRING_TTL_MS, failures: 0 };
}

/** Compares two strings without stopping at the first difference. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let same = true;
  for (let i = 0; i < a.length; i += 1) if (a.charCodeAt(i) !== b.charCodeAt(i)) same = false;
  return same;
}

/**
 * Checks what the person typed. Returns the verdict and the pending pairing to keep: a wrong code adds a failure, and once
 * the limit is reached the pairing is locked. A correct code inside the time limit passes.
 */
export function checkPairing(
  pending: PendingPairing,
  typed: string,
  now: number,
): { verdict: PairingVerdict; pending: PendingPairing } {
  if (pending.failures >= PAIRING_MAX_FAILURES) return { verdict: { ok: false, reason: 'locked' }, pending };
  if (now >= pending.expiresAt) return { verdict: { ok: false, reason: 'expired' }, pending };
  if (sameText(normalizeCode(typed), pending.code)) return { verdict: { ok: true }, pending };
  return { verdict: { ok: false, reason: 'mismatch' }, pending: { ...pending, failures: pending.failures + 1 } };
}

/** Hash of the invitation link, mapped onto the code alphabet. Both phones compute it from the link they hold: equal codes mean the same link. */
/* eslint-disable no-bitwise -- a 32-bit hash is bitwise by design */
export function codeForLink(link: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < link.length; i += 1) {
    h ^= link.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let code = '';
  for (let i = 0; i < PAIRING_LENGTH; i += 1) {
    code += PAIRING_ALPHABET[h % PAIRING_ALPHABET.length];
    h = (Math.floor(h / PAIRING_ALPHABET.length) ^ Math.imul(h, 0x9e3779b1)) >>> 0;
  }
  return code;
}
/* eslint-enable no-bitwise */
