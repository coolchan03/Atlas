/**
 * Checks a parsed tool call against the tool's JSON schema. This is the pure check behind grammar-constrained tool calls: a call
 * that fails here is rejected before it runs, and the caller can retry. It covers the subset the tool schemas use: type, required,
 * properties, additionalProperties (false), enum, items and nested objects. Pure, so it is tested without a device.
 */

export interface ToolSchema {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  properties?: Record<string, ToolSchema>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: unknown[];
  items?: ToolSchema;
}

export type SchemaCheck = { ok: true } | { ok: false; errors: string[] };

const typeOf = (v: unknown): string => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
};

const matchesType = (actual: string, expected: string): boolean =>
  actual === expected || (expected === 'number' && actual === 'integer');

/** Collects every problem at `path` (and below it) for one value against one schema. */
function walk(value: unknown, schema: ToolSchema, path: string): string[] {
  const errors: string[] = [];
  if (schema.enum && !schema.enum.some((e) => e === value)) errors.push(`${path}: not one of the allowed values`);
  if (schema.type && !matchesType(typeOf(value), schema.type)) {
    errors.push(`${path}: expected ${schema.type}, got ${typeOf(value)}`);
    return errors;
  }
  if (schema.type === 'object' || (!schema.type && schema.properties && typeOf(value) === 'object')) {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in obj)) errors.push(`${path}.${key}: required`);
    }
    for (const [key, child] of Object.entries(obj)) {
      const childSchema = schema.properties?.[key];
      if (childSchema) errors.push(...walk(child, childSchema, `${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: not allowed`);
    }
  }
  if (schema.type === 'array' && schema.items && Array.isArray(value)) {
    value.forEach((item, i) => errors.push(...walk(item, schema.items as ToolSchema, `${path}[${i}]`)));
  }
  return errors;
}

/** Validates a tool call's arguments object against the tool's parameter schema. Returns every problem found, not just the first. */
export function checkToolCallAgainstSchema(args: unknown, schema: ToolSchema): SchemaCheck {
  const errors = walk(args, schema, '$');
  return errors.length ? { ok: false, errors } : { ok: true };
}

/** Parses the raw tool call text, then checks it. A text that is not JSON fails with one error. */
export function checkToolCallText(raw: string, schema: ToolSchema): SchemaCheck {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, errors: ['$: not valid JSON'] }; }
  return checkToolCallAgainstSchema(parsed, schema);
}
