/**
 * Standing rules for the agent's GitHub writes, decided before any call is made. Pure: no network.
 * Uploads have a size cap, overwriting a file needs the person's confirmation, and deleting a file is never allowed.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type WriteRequest =
  | { kind: 'create'; bytes: number }
  | { kind: 'overwrite'; bytes: number; confirmed: boolean }
  | { kind: 'delete' };

export type StandingVerdict = { ok: true } | { ok: false; reason: 'too-large' | 'needs-confirmation' | 'delete-not-allowed' };

/** The UTF-8 size of a text, in bytes. Counts code points, so a multi-byte character is not undercounted. */
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
}

export function checkGithubWrite(req: WriteRequest): StandingVerdict {
  if (req.kind === 'delete') return { ok: false, reason: 'delete-not-allowed' };
  if (!Number.isFinite(req.bytes) || req.bytes < 0 || req.bytes > MAX_UPLOAD_BYTES) return { ok: false, reason: 'too-large' };
  if (req.kind === 'overwrite' && !req.confirmed) return { ok: false, reason: 'needs-confirmation' };
  return { ok: true };
}
