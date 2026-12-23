/**
 * Tool schema and argument helpers: turn a declared tool's parameters into a nested JSON schema without
 * losing structure, parse model arguments that arrive as JSON text or with usual small-model quirks,
 * and repair only values the schema unambiguously allows. Nothing is guessed: a missing required value
 * or an unclear type stays an error for the caller. Pure.
 */
import type { ToolDefinition } from './types';
import type { ToolSchema } from '../toolCallSchemaCheck';
import { checkToolCallAgainstSchema } from '../toolCallSchemaCheck';
import { PARAM_ALIASES } from './toolArgs';

/** A declared parameter, including nested JSON-schema fields when a spec provides them. */
export interface NestedToolParameter {
  type?: string;
  description?: string;
  required?: boolean;
  enum?: unknown[];
  properties?: Record<string, NestedToolParameter>;
  items?: NestedToolParameter;
  additionalProperties?: boolean;
  anyOf?: NestedToolParameter[];
  oneOf?: NestedToolParameter[];
  minimum?: number;
  maximum?: number;
  default?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Converts one declared parameter to a JSON-schema node, keeping nested properties, items and enums. */
function parameterSchema(param: NestedToolParameter): ToolSchema {
  const out: Record<string, unknown> = {};
  if (param.type) out.type = param.type;
  if (param.description) out.description = param.description;
  if (param.enum) out.enum = param.enum;
  if (param.properties) {
    out.properties = Object.fromEntries(Object.entries(param.properties).map(([key, value]) => [key, parameterSchema(value)]));
    out.required = Object.entries(param.properties).filter(([, value]) => value.required).map(([key]) => key);
  }
  if (param.items) out.items = parameterSchema(param.items);
  if (param.additionalProperties !== undefined) out.additionalProperties = param.additionalProperties;
  if (param.anyOf) out.anyOf = param.anyOf.map(parameterSchema);
  if (param.oneOf) out.oneOf = param.oneOf.map(parameterSchema);
  if (param.minimum !== undefined) out.minimum = param.minimum;
  if (param.maximum !== undefined) out.maximum = param.maximum;
  if (param.default !== undefined) out.default = param.default;
  return out as ToolSchema;
}

/** The JSON schema sent to a model for one tool. Keeps nested structure and types intact. */
export function toolJsonSchema(tool: Pick<ToolDefinition, 'parameters'>): ToolSchema {
  const entries = Object.entries(tool.parameters as Record<string, NestedToolParameter>);
  return {
    type: 'object',
    properties: Object.fromEntries(entries.map(([key, param]) => [key, parameterSchema(param ?? {})])),
    required: entries.filter(([, param]) => param?.required).map(([key]) => key),
    additionalProperties: false,
  };
}

/** OpenAI-style function schema for one tool; use this instead of flattening the parameters. */
export function openAIFunctionSchema(tool: ToolDefinition): { type: 'function'; function: { name: string; description: string; parameters: ToolSchema } } {
  return {
    type: 'function',
    function: { name: tool.name, description: tool.describe?.() ?? tool.description, parameters: toolJsonSchema(tool) },
  };
}

/** Something that looks like a JSON object or array written as text, with curly quotes or unquoted keys repaired. */
function parsePossiblyJsonText(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed || !/^[{["']/.test(trimmed)) return undefined;
  const attempts = [trimmed, trimmed.replace(/[“”]/g, '"'), trimmed.replace(/([{,]\s*)([A-Za-z_]\w*)(\s*):/g, '$1"$2"$3:')];
  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // Try the next, less strict form.
    }
  }
  return undefined;
}

const isNumeric = (value: unknown): boolean => typeof value === 'number' || (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()));
const isBoolean = (value: unknown): boolean => typeof value === 'boolean' || (typeof value === 'string' && /^(true|false)$/i.test(value.trim()));

/** Coerces number, integer or boolean text only when the declared type and the text agree without ambiguity. */
function coerceScalar(value: unknown, type: string | undefined): { value: unknown; changed: boolean } {
  if (!type || typeof value !== 'string') return { value, changed: false };
  if ((type === 'number' || type === 'integer') && isNumeric(value)) {
    const num = Number(value.trim());
    if (type === 'integer' && !Number.isInteger(num)) return { value, changed: false };
    return { value: num, changed: true };
  }
  if (type === 'boolean' && isBoolean(value)) return { value: value.trim().toLowerCase() === 'true', changed: true };
  return { value, changed: false };
}

function repairNested(value: unknown, param: NestedToolParameter | undefined): { value: unknown; changed: boolean } {
  if (!param) return { value, changed: false };
  let current = value;
  let changed = false;
  // A nested object or array written as JSON text is parsed first, then its children are repaired too.
  if (typeof current === 'string' && (param.type === 'object' || param.type === 'array')) {
    const parsed = parsePossiblyJsonText(current);
    if (param.type === 'array' ? Array.isArray(parsed) : isRecord(parsed)) { current = parsed; changed = true; }
  }
  if (isRecord(current) && param.properties) {
    const out: Record<string, unknown> = { ...current };
    for (const [key, child] of Object.entries(param.properties)) {
      if (!(key in out)) continue;
      const fixed = repairNested(out[key], child);
      if (fixed.changed) { out[key] = fixed.value; changed = true; }
    }
    if (changed) current = out;
  } else if (Array.isArray(current) && param.items) {
    const out = current.map((item) => repairNested(item, param.items));
    if (out.some((item) => item.changed)) { current = out.map((item) => item.value); changed = true; }
  } else {
    const scalar = coerceScalar(current, param.type);
    if (scalar.changed) { current = scalar.value; changed = true; }
  }
  return { value: current, changed };
}

export interface RepairedToolArguments {
  args: Record<string, unknown>;
  changed: boolean;
  notes: string[];
  /** Schema problems that remain. A call with errors must not run. */
  errors: string[];
}

/**
 * Parses raw model arguments and repairs only clear, declared mismatches: a JSON-string object for an object
 * parameter, an array written as JSON text, numeric or boolean text for a declared number/boolean parameter, and
 * a declared alias. Nested object and array arguments are kept structured. Unknown keys are kept and reported.
 */
export function repairToolArguments(raw: unknown, tool?: Pick<ToolDefinition, 'parameters'> | null): RepairedToolArguments {
  const notes: string[] = [];
  let args: Record<string, unknown>;
  if (typeof raw === 'string') {
    const parsed = parsePossiblyJsonText(raw);
    if (!isRecord(parsed)) return { args: {}, changed: false, notes: [], errors: ['$: arguments are not a valid JSON object'] };
    args = parsed;
    notes.push('Parsed arguments from JSON text.');
  } else if (isRecord(raw)) {
    args = { ...raw };
  } else {
    return { args: {}, changed: false, notes: [], errors: ['$: arguments must be an object'] };
  }
  if (!tool) return { args, changed: notes.length > 0, notes, errors: checkToolCallAgainstSchema(args, { type: 'object' }).ok ? [] : ['$: arguments must be an object'] };
  const params = tool.parameters as Record<string, NestedToolParameter>;
  let changed = notes.length > 0;
  const out: Record<string, unknown> = { ...args };
  for (const [key, param] of Object.entries(params)) {
    if (out[key] === undefined || out[key] === null || out[key] === '') {
      const alias = (PARAM_ALIASES[key] ?? []).find((alt) => out[alt] !== undefined && out[alt] !== null && out[alt] !== '');
      if (alias) {
        out[key] = out[alias];
        notes.push(`Mapped "${alias}" to "${key}".`);
        if (!(alias in params)) delete out[alias];
        changed = true;
      }
    }
    if (out[key] === undefined) continue;
    const fixed = repairNested(out[key], param);
    if (fixed.changed) { out[key] = fixed.value; notes.push(`Repaired type of "${key}" for declared ${param.type ?? 'nested'} parameter.`); changed = true; }
  }
  for (const key of Object.keys(out)) {
    if (!(key in params)) notes.push(`Kept unknown argument "${key}"; it is not in the tool schema.`);
  }
  const check = checkToolCallAgainstSchema(out, toolJsonSchema(tool));
  return { args: out, changed, notes, errors: check.ok ? [] : check.errors };
}

/** Validates arguments against a tool's nested schema; null when valid or when the tool is unknown. */
export function argumentProblem(args: unknown, tool?: Pick<ToolDefinition, 'parameters'> | null): string | null {
  if (!tool) return null;
  const check = checkToolCallAgainstSchema(args, toolJsonSchema(tool));
  return check.ok ? null : check.errors.join('; ');
}
