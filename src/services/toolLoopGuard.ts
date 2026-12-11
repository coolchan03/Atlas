/**
 * Stops a tool loop that keeps making the same call. A model that calls the same tool with the same arguments again and again
 * is stuck; each round costs time, and on a paid provider money. Pure: the loop feeds it each round's calls.
 */

/** Rounds in a row with the same calls before the loop is stopped. */
export const REPEAT_LIMIT = 3;

export type LoopVerdict = { ok: true } | { ok: false; reason: string };

/** Object keys sorted at every level, so {a,b} and {b,a} are the same call. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    const record = value as Record<string, unknown>;
    const pairs = keys.map((k) => { const key = JSON.stringify(k); return `${key}:${stableJson(record[k])}`; });
    return `{${pairs.join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export interface RoundCall { name: string; arguments: unknown }

export function createLoopGuard(limit: number = REPEAT_LIMIT) {
  const repeatLimit = Math.max(2, Math.floor(limit));
  let last: string | null = null;
  let repeats = 0;
  return {
    /** Call once per round with that round's tool calls. */
    check(calls: RoundCall[]): LoopVerdict {
      if (calls.length === 0) { last = null; repeats = 0; return { ok: true }; }
      const signature = calls.map((c) => `${c.name}:${stableJson(c.arguments)}`).sort().join('|');
      repeats = signature === last ? repeats + 1 : 1;
      last = signature;
      if (repeats < repeatLimit) return { ok: true };
      const names = [...new Set(calls.map((c) => c.name))].join(', ');
      return { ok: false, reason: `The same tool call (${names}) was repeated ${repeats} rounds in a row with the same input. Stopped so it does not loop. Try a different approach or ask the person.` };
    },
  };
}
