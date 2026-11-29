/**
 * Mini-apps: small single-purpose tools the AI builds for the person (a tip splitter, a workout counter, a recipe scaler) that open as a
 * form with a result, not just a function the AI calls. An app is its inputs, the code that turns them into a result (run in the sandbox,
 * so it can only calculate), a short result template, and tests. An app that fails its own tests is never saved, and the person can run
 * it from the workspace screen without any model loaded.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import { validateArgs } from '../aitools/validate';
import { normalizeInputs, type ToolTest } from '../aitools/inputs';
import type { Schema } from '../aitools/types';
import { runCode } from '../sandbox/run';

export interface AppDef { description: string; input: Record<string, Schema>; code: string; template: string; tests: ToolTest[]; version: number }
export type AppRun = { ok: true; value: unknown; text: string } | { ok: false; error: string };

const MAX_CODE = 20_000;
const MAX_TESTS = 10;

export function readApp(a: Artifact): AppDef | null {
  try { const d = JSON.parse(a.data); return typeof d?.code === 'string' && d.input && typeof d.input === 'object' ? d : null; } catch { return null; }
}

/** Fills {{name}} from the result: an object's fields, or {{result}} for a plain value. Anything missing is left visible, not hidden. */
export function renderTemplate(template: string, value: unknown): string {
  const fields: Record<string, unknown> = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : { result: value };
  const show = (v: unknown): string => (typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (!template.trim()) return typeof value === 'object' ? JSON.stringify(value, null, 1) : String(value);
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => (key in fields ? show(fields[key]) : `{{${key}}}`));
}

/** Runs an app on the given inputs (checked first against its declared inputs). Never throws. */
export function runApp(def: Pick<AppDef, 'input' | 'code' | 'template'>, args: unknown): AppRun {
  const checked = validateArgs(def.input, args);
  if (!checked.ok) return { ok: false, error: checked.errors.join('; ') };
  const r = runCode(def.code, { input: checked.value });
  if (!r.ok) return { ok: false, error: r.kind === 'limit' ? 'The app ran too long.' : `The app's code failed: ${r.error}` };
  return { ok: true, value: r.value, text: renderTemplate(def.template, r.value) };
}

const same = (a: unknown, b: unknown): boolean => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const [ka, kb] = [Object.keys(a), Object.keys(b)]; return ka.length === kb.length && ka.every((k) => same((a as any)[k], (b as any)[k])); }
  return a === b;
};

/** What failed when the app's code runs on its test inputs, one sentence each. */
function failedAppTests(def: Pick<AppDef, 'input' | 'code' | 'template' | 'tests'>): string[] {
  return def.tests.flatMap((t, i) => {
    const r = runApp(def, t.input);
    if (!r.ok) return [`Test ${i + 1}: with ${JSON.stringify(t.input)} it failed: ${r.error}`];
    return same(JSON.parse(JSON.stringify(r.value ?? null)), t.expected) ? [] : [`Test ${i + 1}: with ${JSON.stringify(t.input)} it should give ${JSON.stringify(t.expected)} but gave ${JSON.stringify(r.value)}.`];
  });
}

export interface AppDraft { title: string; description: string; code: string; inputs: unknown; template?: string; tests?: ToolTest[] }

/** Checks and saves an app (as a new one, or as the next version of one with the same title). Nothing is saved when anything is wrong. */
export function saveApp(draft: AppDraft): { ok: true; artifact: Artifact; version: number } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const title = draft.title.trim();
  if (title.length < 3 || title.length > 60) errors.push('The title must be 3 to 60 characters.');
  if (draft.description.trim().length < 10 || draft.description.length > 300) errors.push('The description must say in 10 to 300 characters what the app does.');
  if (!draft.code.trim() || draft.code.length > MAX_CODE) errors.push(`The code must be present and no longer than ${MAX_CODE} characters.`);
  const inputs = normalizeInputs(draft.inputs);
  if ('error' in inputs) errors.push(inputs.error);
  const tests = draft.tests ?? [];
  if (!tests.length) errors.push('Give at least one test: inputs and the result they should give. An app that is not checked is not saved.');
  if (tests.length > MAX_TESTS) errors.push(`Give at most ${MAX_TESTS} tests.`);
  if (errors.length || 'error' in inputs) return { ok: false, errors };
  const def: AppDef = { description: draft.description.trim(), input: inputs.input, code: draft.code, template: draft.template ?? '', tests, version: 1 };
  const failed = failedAppTests(def);
  if (failed.length) return { ok: false, errors: failed };
  const store = useArtifacts.getState();
  const existing = store.find({ kind: 'app', includeDisabled: true }).find((a) => a.title.toLowerCase() === title.toLowerCase());
  if (existing) {
    const next = { ...def, version: (readApp(existing)?.version ?? 0) + 1 };
    return { ok: true, artifact: store.update(existing.id, { data: JSON.stringify(next), note: `version ${next.version - 1}` })!, version: next.version };
  }
  return { ok: true, artifact: store.create({ kind: 'app', title, data: JSON.stringify(def) }), version: 1 };
}
