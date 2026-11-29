/**
 * The one place a tool is found and called. The AI is not shown the whole catalogue: it asks `findTools` for what it needs and gets a few
 * matches, then `callTool` checks the call before anything runs (the tool exists, is available, the arguments are valid, the permissions
 * and any "ask the person first" are satisfied), runs it with a time limit, and returns a short result or a plain error. A call that has
 * already failed twice the same way is refused, and so is a flood of calls, so a model that loops cannot keep a phone busy.
 */
import { BUILTIN_TOOLS } from './builtin';
import { validateArgs } from './validate';
import type { ToolContext, ToolOutcome, ToolSpec } from './types';
import { userToolSpecs } from './userTools';
import { familyOfPermissions, isOff, refusal as privacyRefusal, startRecord } from '../privacy/audit';

const TIME_LIMIT_MS = 10_000;
const RESULT_CHARS = 6000;
const SAME_FAILURE_LIMIT = 2;
const CALLS_PER_MINUTE = 40;

const stem = (w: string): string => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
const words = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).map(stem);

/** Every tool that can be called now: the built-in ones, then the AI-made ones that are switched on. */
const allSpecs = (): ToolSpec[] => [...BUILTIN_TOOLS, ...userToolSpecs()];
const getSpec = (name: string): ToolSpec | undefined => allSpecs().find((s) => s.name === name);

/** How well a tool matches a request: words in its name count most, then its tags, then its description. */
function score(spec: ToolSpec, query: Set<string>): number {
  const name = new Set(words(spec.name.replace(/_/g, ' ')));
  const tags = new Set(spec.tags?.flatMap(words) ?? []);
  const text = new Set(words(spec.description));
  let total = 0;
  for (const w of query) total += (name.has(w) ? 3 : 0) + (tags.has(w) ? 2 : 0) + (text.has(w) ? 1 : 0);
  return total;
}

/** The tools that best fit a request (at most `limit`), best first. Nothing is returned for a request that matches nothing. */
export function findTools(request: string, limit = 5): ToolSpec[] {
  const query = new Set(words(request));
  return allSpecs().filter((spec) => !spec.available?.() && !isOff(familyOfPermissions(spec.permissions))).map((spec) => ({ spec, s: score(spec, query) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.spec);
}

/** One line a model can read: the name, what it does, and the inputs with their types. */
export function describeTool(spec: ToolSpec): string {
  const inputs = Object.entries(spec.input).map(([k, s]) => `${k} (${s.type === 'array' && s.items ? `list of ${s.items.type}` : s.enum ? s.enum.join('|') : s.type}${s.required ? ', required' : ''})`).join('; ');
  return `${spec.name}: ${spec.description} Inputs: ${inputs || 'none'}. Returns: ${spec.output}${spec.permissions.some((p) => p !== 'compute') ? ` Needs: ${spec.permissions.filter((p) => p !== 'compute').join(', ')}.` : ''}`;
}

const failures = new Map<string, { count: number; at: number }>();
const calls: number[] = [];

/** Refuses a call that has failed the same way twice in the last two minutes, or when calls come faster than a person or a sane model would make them. */
function loopGuard(key: string, now: number): string | null {
  while (calls.length && now - calls[0] > 60_000) calls.shift();
  if (calls.length >= CALLS_PER_MINUTE) return 'Too many tool calls in a minute. Stop and answer with what you have, or ask the person.';
  calls.push(now);
  const seen = failures.get(key);
  return seen && now - seen.at < 120_000 && seen.count >= SAME_FAILURE_LIMIT ? 'This exact call has already failed twice. Do not repeat it: change the inputs or the approach, or tell the person what went wrong.' : null;
}

/** Shortens a result that is too long for a small model: long lists are cut with a note of how many were left out. */
function compact(result: unknown, max = RESULT_CHARS): unknown {
  const text = JSON.stringify(result) ?? '';
  if (text.length <= max) return result;
  if (Array.isArray(result)) { let keep = result.length; while (keep > 1 && JSON.stringify(result.slice(0, keep)).length > max) keep = Math.floor(keep / 2); return { items: result.slice(0, keep), note: `Showing ${keep} of ${result.length} items.` }; }
  return { text: text.slice(0, max), note: 'The result was cut because it is long.' };
}

async function withTimeout<T>(work: Promise<T>, ms: number | null): Promise<T> {
  if (ms === null) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_r, reject) => { timer = setTimeout(() => reject(new TimeoutError(`The tool took longer than ${ms / 1000} seconds.`)), ms); })]); } finally { if (timer) clearTimeout(timer); }
}

/** Asks the person when the call needs a yes, or a permission beyond computing. Returns a reason to refuse, or null. */
async function permitted(spec: ToolSpec, ctx: ToolContext): Promise<string | null> {
  if (spec.ownConfirm) return null;
  const beyond = spec.permissions.filter((p) => p !== 'compute');
  if (!beyond.length && !spec.confirm) return null;
  if (!ctx.confirm) return `"${spec.name}" needs the person's permission${beyond.length ? ` (${beyond.join(', ')})` : ''} and there is no way to ask here.`;
  const ok = await ctx.confirm(`Allow "${spec.name}"?`, `${spec.description}${beyond.length ? `\n\nIt wants to use: ${beyond.join(', ')}.` : ''}`);
  return ok ? null : 'The person said no.';
}

class TimeoutError extends Error {}
const fail = (error: string): ToolOutcome => ({ ok: false, error });

/** Calls a tool by name with arguments (an object, or a JSON string). Never throws. */
export async function callTool(name: string, rawArgs: unknown, ctx: ToolContext = {}): Promise<ToolOutcome> {
  const spec = getSpec(name);
  if (!spec) {
    const near = findTools(name.replace(/_/g, ' '), 3).map((s) => s.name);
    return fail(`There is no tool called "${name}".${near.length ? ` Did you mean: ${near.join(', ')}?` : ' Use find_tools to look for one.'}`);
  }
  const unavailable = spec.available?.();
  if (unavailable) return fail(`"${name}" is not available: ${unavailable}`);
  const family = familyOfPermissions(spec.permissions);
  const note = startRecord(name, family);
  if (isOff(family)) { note('blocked'); return fail(privacyRefusal(family)); }
  const checked = validateArgs(spec.input, rawArgs);
  if (!checked.ok) return fail(`The arguments for "${name}" are not right: ${checked.errors.join('; ')}. It takes: ${describeTool(spec)}`);
  const key = `${name}:${JSON.stringify(checked.value)}`;
  const stop = loopGuard(key, Date.now());
  if (stop) return fail(stop);
  const refusal = await permitted(spec, ctx);
  if (refusal) { note('blocked'); return fail(refusal); }
  try {
    const result = await withTimeout(Promise.resolve(spec.run(checked.value, ctx)), spec.timeoutMs === undefined ? TIME_LIMIT_MS : spec.timeoutMs);
    failures.delete(key);
    note('ok');
    return { ok: true, result: compact(result) };
  } catch (e) {
    // Running out of time says nothing about the call being wrong (the work may even finish), so it does not count toward "failed the same way twice".
    note('failed');
    if (e instanceof TimeoutError) return fail(e.message);
    const seen = failures.get(key);
    failures.set(key, { count: (seen?.count ?? 0) + 1, at: Date.now() });
    return fail(String((e as Error)?.message || e).slice(0, 300));
  }
}

/** Forgets earlier failures and calls (used between tests and when the person starts over). @public Reached by name through require() in tests. */
export function resetToolGuards(): void { failures.clear(); calls.length = 0; }

