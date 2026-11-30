/**
 * Checks and repairs the arguments of a tool call before anything runs. Small models often send a number as text ("5"), a list as a JSON
 * string, or a thousands separator ("300,000"): those are repaired when the meaning is clear; anything else is reported in plain words
 * the model can act on. Extra properties are ignored; missing required ones, wrong types, values outside min and max, and values not in
 * an enum are errors.
 */
import type { Schema } from './types';

type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const THOUSANDS = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;

function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const t = v.trim().replace(/^\$/, '');
  if (!t) return undefined;
  const n = Number(THOUSANDS.test(t) ? t.replace(/,/g, '') : t);
  return Number.isFinite(n) ? n : undefined;
}

function fromJson(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return v; }
}

type Simple = (schema: Schema, raw: unknown) => { value: unknown } | { error: string };
const bad = (error: string) => ({ error });

const numeric = (whole: boolean): Simple => (schema, raw) => {
  const n = asNumber(raw);
  if (n === undefined) return bad('must be a number');
  if (whole && !Number.isInteger(n)) return bad('must be a whole number');
  if (schema.min !== undefined && n < schema.min) return bad(`must be at least ${schema.min}`);
  if (schema.max !== undefined && n > schema.max) return bad(`must be at most ${schema.max}`);
  return schema.enum && !schema.enum.includes(n) ? bad(`must be one of ${schema.enum.join(', ')}`) : { value: n };
};

const SIMPLE: Partial<Record<Schema['type'], Simple>> = {
  any: (_s, raw) => ({ value: raw }),
  boolean: (_s, raw) => (typeof raw === 'boolean' ? { value: raw } : raw === 'true' || raw === 'false' ? { value: raw === 'true' } : bad('must be true or false')),
  number: numeric(false),
  integer: numeric(true),
  string: (schema, raw) => {
    if (typeof raw !== 'string' && typeof raw !== 'number') return bad('must be text');
    const text = String(raw);
    if (schema.maxLength !== undefined && text.length > schema.maxLength) return bad(`must be at most ${schema.maxLength} characters`);
    return schema.enum && !schema.enum.includes(text) ? bad(`must be one of ${schema.enum.join(', ')}`) : { value: text };
  },
};

/** Checks a value against its schema, collecting what is wrong (with the name of the argument) instead of stopping at the first problem. */
class Validator {
  readonly errors: string[] = [];

  value(name: string, schema: Schema, raw: unknown): unknown {
    const simple = SIMPLE[schema.type];
    if (simple) {
      const r = simple(schema, raw);
      if ('error' in r) { this.errors.push(`${name}: ${r.error}`); return undefined; }
      return r.value;
    }
    return schema.type === 'array' ? this.array(name, schema, raw) : this.object(name, schema, raw);
  }

  private array(name: string, schema: Schema, raw: unknown): unknown {
    const list = fromJson(raw);
    if (!Array.isArray(list)) { this.errors.push(`${name}: must be a list`); return undefined; }
    return schema.items ? list.map((item, i) => this.value(`${name}[${i}]`, schema.items!, item)) : list;
  }

  private object(name: string, schema: Schema, raw: unknown): unknown {
    const obj = fromJson(raw);
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) { this.errors.push(`${name}: must be an object`); return undefined; }
    return schema.properties ? this.fields(schema.properties, obj, `${name}.`) : obj;
  }

  fields(props: Record<string, Schema>, raw: unknown, prefix = ''): Record<string, unknown> {
    const source = (raw ?? {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(props)) {
      const v = source[key];
      if (v === undefined || v === null || v === '') {
        if (schema.required) this.errors.push(`${prefix}${key}: is required (${schema.description ?? schema.type})`);
        continue;
      }
      out[key] = this.value(`${prefix}${key}`, schema, v);
    }
    return out;
  }
}

/** The arguments as the tool expects them, or the list of what is wrong. `raw` may be an object or a JSON string. */
export function validateArgs(input: Record<string, Schema>, raw: unknown): Result<Record<string, any>> {
  const parsed = fromJson(raw);
  if (parsed !== undefined && parsed !== null && (typeof parsed !== 'object' || Array.isArray(parsed))) return { ok: false, errors: ['The arguments must be an object of named values.'] };
  const v = new Validator();
  const value = v.fields(input, parsed);
  return v.errors.length ? { ok: false, errors: v.errors } : { ok: true, value };
}
