/** Keeps raw credentials out of swarm logs, events, errors and checkpoints. */

const SECRET_KEY = /(password|passphrase|secret|token|api[-_]?key|authorization|cookie|credential|private[-_]?key)$/i;
const SECRET_TEXT = /\b(bearer\s+[A-Za-z0-9._~+/=-]{6,}|sk-[A-Za-z0-9_-]{8,}|hf_[A-Za-z0-9]{8,}|gh[pousr]_[A-Za-z0-9]{8,}|xox[baprs]-[A-Za-z0-9-]{8,})\b/gi;
const ASSIGNMENT = /\b(password|passphrase|token|secret|api[_-]?key|authorization)\b\s*[:=]\s*[^\s,;]+/gi;
const MAX_TEXT = 4000;

/** Text safe enough for a log line or an error string. Secrets are replaced, not truncated away. */
export function scrubSwarmText(input: unknown): string {
  const text = String(input ?? '');
  const clean = text.replace(SECRET_TEXT, '[redacted]').replace(ASSIGNMENT, '$1=[redacted]');
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT)}...` : clean;
}

/** A JSON-safe copy with secret-shaped keys and values replaced. Cycles become a marker. */
export function scrubSwarmValue(input: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return scrubSwarmText(input);
  if (typeof input === 'number' || typeof input === 'boolean') return input;
  if (typeof input === 'bigint') return input.toString();
  if (typeof input === 'function' || typeof input === 'symbol') return '[omitted]';
  if (depth > 10) return '[depth limit]';
  if (typeof input !== 'object') return String(input);
  if (input instanceof Date) return input.toISOString();
  if (seen.has(input)) return '[cycle]';
  seen.add(input);
  if (Array.isArray(input)) return input.map((item) => scrubSwarmValue(item, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    out[key] = SECRET_KEY.test(key) ? '[redacted]' : scrubSwarmValue(value, depth + 1, seen);
  }
  return out;
}

/** A readable message from an unknown thrown value, without raw secrets. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return scrubSwarmText(error.message || error.name);
  return scrubSwarmText(error);
}
