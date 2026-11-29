/**
 * Tools the AI writes for itself. A tool is a name, a description, the inputs it takes, JavaScript that reads `input` and returns a value,
 * and test cases. It is saved only when its tests pass (or, with none given, it says so), so a tool that does not work never reaches the
 * list the AI searches. The code only ever runs in the sandbox with a copy of its input: it cannot read files, reach the network or touch
 * the app. Tools live in the common artifact store, so each keeps a history of versions, can be switched off, renamed or deleted, and shows
 * up under recent items. A later request for the same job finds the saved tool instead of writing the code again.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import { runCode } from '../sandbox/run';
import { BUILTIN_TOOLS } from './builtin';
import type { Schema, ToolSpec } from './types';

/** Names the AI cannot give a tool: the four it uses to find and make tools. */
const RESERVED = new Set(['find_tools', 'use_tool', 'run_code', 'create_tool']);
const NAME = /^[a-z][a-z0-9_]{2,39}$/;
const TYPES = new Set<Schema['type']>(['number', 'integer', 'string', 'boolean', 'array', 'object', 'any']);
const MAX_CODE = 20_000;
const MAX_TESTS = 10;

export interface ToolTest { input: Record<string, unknown>; expected: unknown }
export interface UserToolDef { name: string; description: string; code: string; input: Record<string, Schema>; tests: ToolTest[]; version: number; tested: boolean }
interface UserTool { artifact: Artifact; def: UserToolDef }

export function readDef(a: Artifact): UserToolDef | null {
  try { const d = JSON.parse(a.data); return typeof d?.name === 'string' && typeof d?.code === 'string' ? d : null; } catch { return null; }
}

function userTools(includeDisabled = false): UserTool[] {
  return useArtifacts.getState().find({ kind: 'tool', includeDisabled }).flatMap((artifact) => { const def = readDef(artifact); return def ? [{ artifact, def }] : []; });
}

/** Runs a tool's code and returns its value and what it printed, or throws a message that says what went wrong. */
function runDef(def: Pick<UserToolDef, 'code'>, input: unknown, files?: Record<string, string>): { value: unknown; logs: string[] } {
  const r = runCode(def.code, { input, files });
  if (!r.ok) throw new Error(`${r.kind === 'syntax' ? 'The tool\'s code has a mistake' : r.kind === 'limit' ? 'The tool ran too long or used too much' : 'The tool\'s code failed'}: ${r.error}`);
  return { value: r.value, logs: r.logs };
}

/** What a caller gets: the value, with anything the tool printed alongside it. */
export function executeDef(def: Pick<UserToolDef, 'code'>, input: unknown, files?: Record<string, string>): unknown {
  const { value, logs } = runDef(def, input, files);
  return logs.length ? { result: value, printed: logs.slice(0, 20) } : value;
}

/** Two results are the same when they match exactly, allowing the tiny differences that decimal arithmetic leaves. */
function sameResult(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameResult(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const [ka, kb] = [Object.keys(a), Object.keys(b)];
    return ka.length === kb.length && ka.every((k) => sameResult((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return a === b;
}

/** Runs every test case; returns what failed, each in a sentence the AI can act on. */
function failedTests(def: Pick<UserToolDef, 'code' | 'tests'>): string[] {
  const out: string[] = [];
  def.tests.forEach((t, i) => {
    try {
      const got = runDef(def, t.input).value; // a tool that prints while it works is still judged on what it returns
      if (!sameResult(JSON.parse(JSON.stringify(got ?? null)), t.expected)) out.push(`Test ${i + 1}: with ${JSON.stringify(t.input)} it should give ${JSON.stringify(t.expected)} but gave ${JSON.stringify(got)}.`);
    } catch (e) { out.push(`Test ${i + 1}: with ${JSON.stringify(t.input)} it failed: ${(e as Error).message}`); }
  });
  return out;
}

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

export type SaveResult = { ok: true; artifact: Artifact; version: number; created: boolean; tested: boolean } | { ok: false; errors: string[] };

export interface Draft { name: string; description: string; code: string; input: Record<string, Schema>; tests?: ToolTest[] }

/** Checks a draft, runs its tests, and saves it (as a new tool, or as the next version of one with the same name). Nothing is saved when anything fails. */
export function saveUserTool(draft: Draft): SaveResult {
  const errors: string[] = [];
  const existing = userTools(true).find((t) => t.def.name === draft.name);
  if (!NAME.test(draft.name)) errors.push('The name must be 3 to 40 characters: lowercase letters, digits and underscores, starting with a letter (for example mortgage_payment).');
  if (RESERVED.has(draft.name) || BUILTIN_TOOLS.some((t) => t.name === draft.name)) errors.push(`"${draft.name}" is the name of a tool that already comes with Atlas. Choose another.`);
  if (draft.description.trim().length < 10 || draft.description.length > 300) errors.push('The description must say in 10 to 300 characters what the tool does.');
  if (!draft.code.trim() || draft.code.length > MAX_CODE) errors.push(`The code must be present and no longer than ${MAX_CODE} characters.`);
  if ((draft.tests?.length ?? 0) > MAX_TESTS) errors.push(`Give at most ${MAX_TESTS} test cases.`);
  if (errors.length) return { ok: false, errors };
  const tests = draft.tests ?? [];
  const failed = failedTests({ code: draft.code, tests });
  if (failed.length) return { ok: false, errors: failed };
  if (!tests.length) {
    // With no tests, at least make sure the code parses and runs on an empty input.
    const probe = runCode(draft.code, { input: {} });
    if (!probe.ok && probe.kind === 'syntax') return { ok: false, errors: [`The code has a mistake: ${probe.error}`] };
  }
  const def: UserToolDef = { name: draft.name, description: draft.description.trim(), code: draft.code, input: draft.input, tests, version: (existing?.def.version ?? 0) + 1, tested: tests.length > 0 };
  const store = useArtifacts.getState();
  const artifact = existing ? store.update(existing.artifact.id, { data: JSON.stringify(def), title: def.name, note: `version ${existing.def.version}` })! : store.create({ kind: 'tool', title: def.name, data: JSON.stringify(def) });
  return { ok: true, artifact, version: def.version, created: !existing, tested: def.tested };
}

/** What the person can do from the tools screen: switch off, rename, delete, and go back to an earlier version. */
export const setToolEnabled = (id: string, on: boolean): void => useArtifacts.getState().setDisabled(id, !on);
export const removeTool = (id: string): void => useArtifacts.getState().remove(id);

export function renameTool(id: string, name: string): string | null {
  const t = userTools(true).find((x) => x.artifact.id === id);
  if (!t) return 'That tool is gone.';
  if (!NAME.test(name)) return 'Use 3 to 40 lowercase letters, digits and underscores, starting with a letter.';
  if (RESERVED.has(name) || BUILTIN_TOOLS.some((b) => b.name === name) || userTools(true).some((x) => x.def.name === name && x.artifact.id !== id)) return `"${name}" is already a tool name.`;
  useArtifacts.getState().update(id, { data: JSON.stringify({ ...t.def, name }), title: name });
  return null;
}

/** Saves new code for a tool (its tests must still pass). Returns what is wrong, or null. */
export function editToolCode(id: string, code: string): string | null {
  const t = userTools(true).find((x) => x.artifact.id === id);
  if (!t) return 'That tool is gone.';
  const failed = failedTests({ code, tests: t.def.tests });
  if (failed.length) return failed.join(' ');
  useArtifacts.getState().update(id, { data: JSON.stringify({ ...t.def, code, version: t.def.version + 1 }), note: `version ${t.def.version}` });
  return null;
}

/** The tools that are switched on, as the specs the registry searches and calls. */
export function userToolSpecs(): ToolSpec[] {
  return userTools(false).map(({ artifact, def }) => ({
    name: def.name, description: def.description, tags: ['custom', 'made by the AI'], input: def.input, output: 'Whatever the tool returns.', permissions: ['compute'],
    run: (args, ctx) => { useArtifacts.getState().open(artifact.id); return executeDef(def, args, ctx.files); },
  }));
}
