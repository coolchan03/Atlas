/**
 * Keeps secrets out of text the model or a log will see. Two rules: any known secret value is replaced, and common key
 * shapes are replaced even when Atlas does not know them. Each tool may only receive the secret names on its own allowlist,
 * and an unknown tool receives none. Pure: no storage, no keychain.
 */

export const REDACTED = '[redacted]';
const MIN_SECRET_LENGTH = 6;
const KEY_SHAPES: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bghp_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
];

/** The text with each known secret and each key-shaped string replaced. Short values are skipped so common words are not masked. */
export function redactSecrets(text: string, secrets: string[]): string {
  let out = text;
  const known = secrets.filter((s) => s.length >= MIN_SECRET_LENGTH).sort((a, b) => b.length - a.length);
  for (const s of known) out = out.split(s).join(REDACTED);
  for (const shape of KEY_SHAPES) out = out.replace(shape, REDACTED);
  return out;
}

/** The secret names a tool may receive: only those requested and listed for that tool. Unknown tools get none. */
export function allowedSecretsFor(
  tool: string,
  requested: string[],
  allowlist: Record<string, string[]>,
): { allowed: string[]; denied: string[] } {
  const listed = Object.prototype.hasOwnProperty.call(allowlist, tool) ? allowlist[tool] : [];
  const allowed = requested.filter((name) => listed.includes(name));
  return { allowed, denied: requested.filter((name) => !allowed.includes(name)) };
}
