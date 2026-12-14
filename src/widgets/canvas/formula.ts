/**
 * Widget formulas, in the spirit of KWGT: text between dollar signs is worked out, everything else is shown as written.
 * "$df(HH:mm)$" is the time, "Battery $bi(level)$%" the battery, "$src(nextUp, 1)$" the first line of a data source,
 * "$if(wd(uv, max) >= 11, #7C3AED, #22C55E)$" a color, and "$$" a dollar sign.
 *
 * Work is split in two. The app works out everything that only changes at a refresh (data sources, weather, the calendar, sums of
 * those). What changes while the app is closed (the time, the battery, music, switches, see functionsLive.ts) is left as a short
 * formula inside a live marker, \u0001x:formula\u0002, which the phone works out each time it redraws (CanvasFormula.kt). The
 * language is read by a parser (formulaAst.ts), never by eval, so a formula can only call the functions listed here.
 */
import { NEEDS_FETCH, DATA, DATA_HELP } from './functionsData';
import { LIVE, LIVE_HELP, LIVE_KIND, type LiveKind } from './functionsLive';
import { PURE, PURE_HELP, matches, type Fn } from './functionsPure';
import { callsIn, parse, print, type Node } from './formulaAst';
import type { DataNeeds } from './canvasData';
import { FormulaError, numeric, toNumber, toText, truthy, type FormulaContext, type Value } from './values';
import { webUrlOk, MAX_URLS } from './webData';

export { FormulaError, fmtNumber, toNumber, toText, truthy } from './values';
export type { FormulaContext, Value } from './values';
export { tokenize } from './formulaAst';

/** The series a layer belongs to: sx(index) from 0 and sx(count). Worked out in the app, as each copy is laid out. */
const SERIES: Record<string, Fn> = {
  sx: (args, ctx) => {
    const kind = toText(args[0] ?? 'index').toLowerCase();
    if (kind === 'count') return ctx.series?.count ?? 1;
    if (kind === 'index') return ctx.series?.index ?? 0;
    throw new FormulaError('sx takes index or count');
  },
};

const has = (table: Record<string, Fn>, name: string): boolean => Object.prototype.hasOwnProperty.call(table, name);

export const FUNCTION_HELP = [
  ...LIVE_HELP, ...DATA_HELP, ...PURE_HELP,
  'sx(index|count) inside a series: which copy this is, from 0, and how many there are',
  'Only time, battery, phone state, network, music, notifications and gv() change between refreshes; everything else is read at each refresh',
];

function compare(op: string, a: Value, b: Value): number {
  if (op === '~=') return matches(toText(a), toText(b)) ? 1 : 0;
  const both = numeric(a) && numeric(b);
  const x = both ? toNumber(a) : toText(a).toLowerCase();
  const y = both ? toNumber(b) : toText(b).toLowerCase();
  const table: Record<string, boolean> = { '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y, '=': x === y, '==': x === y, '!=': x !== y };
  return table[op] ? 1 : 0;
}

/** + adds two numbers and joins anything else as text: 2 + 3 is 5, "Now " + 5 is "Now 5". */
function binary(op: string, a: Value, b: Value): Value {
  if (op === '&') return truthy(a) && truthy(b) ? 1 : 0;
  if (op === '|') return truthy(a) || truthy(b) ? 1 : 0;
  if (op === '+') return typeof a === 'number' && typeof b === 'number' ? a + b : toText(a) + toText(b);
  if (!['-', '*', '/', '%'].includes(op)) return compare(op, a, b);
  const x = toNumber(a);
  const y = toNumber(b);
  if ((op === '/' || op === '%') && y === 0) throw new FormulaError('division by zero');
  if (op === '-') return x - y;
  if (op === '*') return x * y;
  return op === '/' ? x / y : x % y;
}

function functionFor(name: string): Fn {
  for (const table of [PURE, LIVE, DATA, SERIES]) if (has(table, name)) return table[name];
  throw new FormulaError(`there is no function named ${name}`);
}

/** The whole value now, live parts included: for the preview and for the phone's view of a design. */
export function evaluateNode(n: Node, ctx: FormulaContext): Value {
  switch (n.t) {
    case 'lit': return n.v;
    case 'neg': return -toNumber(evaluateNode(n.a, ctx));
    case 'bin': return binary(n.op, evaluateNode(n.a, ctx), evaluateNode(n.b, ctx));
    case 'call': {
      if (n.name === 'if') {
        if (n.args.length < 2) throw new FormulaError('if needs 2 values');
        return truthy(evaluateNode(n.args[0], ctx)) ? evaluateNode(n.args[1], ctx) : n.args[2] ? evaluateNode(n.args[2], ctx) : '';
      }
      return functionFor(n.name)(n.args.map((a) => evaluateNode(a, ctx)), ctx);
    }
    default: return '';
  }
}

export const evaluate = (src: string, ctx: FormulaContext): Value => evaluateNode(parse(src), ctx);

type Reduced = { v: Value } | { n: Node };
const nodeOf = (r: Reduced): Node => ('v' in r ? { t: 'lit', v: r.v } : r.n);
const allValues = (rs: Reduced[]): Value[] | null => (rs.every((r) => 'v' in r) ? rs.map((r) => (r as { v: Value }).v) : null);

/**
 * Works out every part that does not change between refreshes, and leaves the rest as a tree for the phone. A data function given a
 * live value (wf(gv(day), max)) cannot be worked out on the phone, so it is worked out once with today's value and `issues` says so.
 */
export function reduce(n: Node, ctx: FormulaContext, issues: string[]): Reduced {
  if (n.t === 'lit') return { v: n.v };
  if (n.t === 'neg') { const a = reduce(n.a, ctx, issues); return 'v' in a ? { v: -toNumber(a.v) } : { n: { t: 'neg', a: a.n } }; }
  if (n.t === 'bin') {
    const a = reduce(n.a, ctx, issues);
    const b = reduce(n.b, ctx, issues);
    return 'v' in a && 'v' in b ? { v: binary(n.op, a.v, b.v) } : { n: { t: 'bin', op: n.op, a: nodeOf(a), b: nodeOf(b) } };
  }
  if (n.name === 'if') {
    if (n.args.length < 2) throw new FormulaError('if needs 2 values');
    const cond = reduce(n.args[0], ctx, issues);
    if ('v' in cond) return truthy(cond.v) ? reduce(n.args[1], ctx, issues) : n.args[2] ? reduce(n.args[2], ctx, issues) : { v: '' };
    const rest = n.args.slice(1).map((a) => nodeOf(reduce(a, ctx, issues)));
    return { n: { t: 'call', name: 'if', args: [cond.n, ...rest] } };
  }
  const args = n.args.map((a) => reduce(a, ctx, issues));
  const values = allValues(args);
  if (has(LIVE, n.name)) return { n: { t: 'call', name: n.name, args: args.map(nodeOf) } };
  if (has(PURE, n.name)) return values ? { v: PURE[n.name](values, ctx) } : { n: { t: 'call', name: n.name, args: args.map(nodeOf) } };
  if (values) return { v: functionFor(n.name)(values, ctx) };
  issues.push(`${n.name}() is read once per refresh, so a value inside it that changes (like the time or a switch) is used as it is now`);
  return { v: evaluateNode(n, ctx) };
}

export const liveMarker = (n: Node): string => `\u0001x:${print(n)}\u0002`;

/** One formula, worked out as far as the app can: a value, or a live marker for the phone. */
export function formulaValue(src: string, ctx: FormulaContext, issues: string[]): Value {
  const r = reduce(parse(src), ctx, issues);
  return 'v' in r ? r.v : liveMarker(r.n);
}

/** Each $...$ in a text, with its inside, and the plain text around them. */
export function segments(text: string): Array<{ plain: string } | { formula: string; raw: string }> {
  const out: Array<{ plain: string } | { formula: string; raw: string }> = [];
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf('$', i);
    if (at < 0) { out.push({ plain: text.slice(i) }); break; }
    if (at > i) out.push({ plain: text.slice(i, at) });
    if (text[at + 1] === '$') { out.push({ plain: '$' }); i = at + 2; continue; }
    const end = text.indexOf('$', at + 1);
    if (end < 0) { out.push({ plain: text.slice(at) }); break; }
    out.push({ formula: text.slice(at + 1, end), raw: text.slice(at, end + 1) });
    i = end + 1;
  }
  return out;
}

/** A text with its $...$ formulas worked out. A formula that fails shows "[error]" in place and its reason goes in `errors`. */
export function expandText(text: string, ctx: FormulaContext): { text: string; errors: string[] } {
  const errors: string[] = [];
  const out = segments(text).map((s) => {
    if ('plain' in s) return s.plain;
    try {
      return toText(formulaValue(s.formula, ctx, errors));
    } catch (e) {
      errors.push(`${s.raw}: ${e instanceof Error ? e.message : String(e)}`);
      return '[error]';
    }
  }).join('');
  return { text: out, errors: Array.from(new Set(errors)) };
}

const MARKER = /\u0001x:([^\u0001\u0002]*)\u0002/g;

/** Works the live markers out the way the phone would, for the preview. */
export function fillLive(text: string, ctx: FormulaContext): string {
  return text.replace(MARKER, (_m, src: string) => {
    try { return toText(evaluate(src, ctx)); } catch { return '[error]'; }
  });
}

export type LiveUse = Record<LiveKind, boolean>;

/** What the live markers in a worked-out text make the phone keep current. */
export function liveUse(text: string): LiveUse {
  const use: LiveUse = { clock: false, battery: false, media: false, notif: false, other: false };
  for (const m of text.matchAll(MARKER)) {
    try { callsIn(parse(m[1])).forEach((name) => { if (LIVE_KIND[name]) use[LIVE_KIND[name]] = true; }); } catch { use.other = true; }
  }
  return use;
}

/** What a design's texts make the app fetch before it works the formulas out: the weather, the place, the calendar, web pages. */
export function dataNeeds(texts: string[]): DataNeeds {
  const needs: DataNeeds = { weather: false, place: false, calendar: false, urls: [] };
  const visit = (n: Node): void => {
    if (n.t === 'call') {
      const kind = NEEDS_FETCH[n.name];
      if (kind === 'weather' || kind === 'place' || kind === 'calendar') needs[kind] = true;
      const url = n.args[0];
      if (kind === 'web' && url?.t === 'lit' && typeof url.v === 'string' && webUrlOk(url.v) && !needs.urls.includes(url.v) && needs.urls.length < MAX_URLS) needs.urls.push(url.v);
      n.args.forEach(visit);
    } else if (n.t === 'bin') { visit(n.a); visit(n.b); } else if (n.t === 'neg') visit(n.a);
  };
  for (const t of texts) for (const s of segments(t)) if ('formula' in s) { try { visit(parse(s.formula)); } catch { /* shown as an error elsewhere */ } }
  return needs;
}

/** Every function name a formula may call, for the help and the parity test with the phone. */
export const FUNCTION_NAMES = { pure: Object.keys(PURE), live: Object.keys(LIVE), data: Object.keys(DATA), series: Object.keys(SERIES) };
