/** The inputs a tool or mini-app declares, as the AI writes them, turned into the schemas the validator uses. */
import type { Schema } from './types';

const TYPES = new Set<Schema['type']>(['number', 'integer', 'string', 'boolean', 'array', 'object', 'any']);

export interface ToolTest { input: Record<string, unknown>; expected: unknown }

/** The inputs as the AI wrote them (a map of name to type or to a full description, or a list of such), as the schemas the validator uses. */
export function normalizeInputs(raw: unknown): { input: Record<string, Schema> } | { error: string } {
  let value = raw;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return { error: 'inputs must be a JSON object such as {"principal": "number", "years": "number"}.' }; } }
  if (value === undefined || value === null) return { input: {} };
  const entries: Array<[string, unknown]> = Array.isArray(value)
    ? value.map((v) => [String((v as { name?: unknown })?.name ?? ''), v])
    : typeof value === 'object' ? Object.entries(value as object) : [];
  if (entries.length > 12) return { error: 'A tool can take at most 12 inputs.' };
  const input: Record<string, Schema> = {};
  for (const [name, spec] of entries) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return { error: `"${name}" is not a usable input name (letters, digits and underscores).` };
    const full = typeof spec === 'string' ? { type: spec.replace('?', '') as Schema['type'], required: !spec.endsWith('?') } : { required: false, ...(spec as object) } as Schema;
    if (!TYPES.has(full.type)) return { error: `Input "${name}" has an unknown type "${String(full.type)}". Use number, integer, string, boolean, array, object or any.` };
    input[name] = { type: full.type, description: full.description, required: full.required };
  }
  return { input };
}
