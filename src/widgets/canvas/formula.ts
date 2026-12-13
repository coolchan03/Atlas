/**
 * Widget formulas, in the spirit of KWGT: text between dollar signs is worked out, everything else is shown as written.
 * "$df(HH:mm)$" is the time, "Battery $bi(level)$%" the battery, "$src(nextUp, 1)$" the first line of a data source and
 * "$round(sd(free))$ GB free" does sums. "$$" shows a dollar sign.
 *
 * The time and the battery change while the app is closed, so they come out as live markers that the phone fills in each time it
 * redraws (see liveMarker). Everything else is worked out here, once per refresh. The language is evaluated by this small parser,
 * never by eval, so a formula can only call the functions listed in FUNCTIONS.
 */
import { formatDate } from './dateFormat';
import { FUNCTIONS } from './formulaFunctions';
import { FormulaError, numeric, snapOf, toNumber, toText, truthy, type FormulaContext, type Value } from './values';

export { FormulaError, fmtNumber, toNumber, toText, truthy } from './values';
export type { FormulaContext, Value } from './values';

/** What a formula used that the phone must keep current: a clock means a redraw each minute. */
export interface LiveUse { clock: boolean; battery: boolean }

type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string };

const OPS = ['<=', '>=', '==', '!=', '&', '|', '<', '>', '+', '-', '*', '/', '%', '(', ')', ','];

function readString(src: string, start: number): { value: string; end: number } {
  const quote = src[start];
  let value = '';
  let i = start + 1;
  while (i < src.length && src[i] !== quote) {
    if (src[i] === '\\' && i + 1 < src.length) { value += src[i + 1] === 'n' ? '\n' : src[i + 1]; i += 2; continue; }
    value += src[i];
    i += 1;
  }
  if (i >= src.length) throw new FormulaError('a quote is not closed');
  return { value, end: i + 1 };
}

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const space = /^\s+/.exec(rest);
    if (space) { i += space[0].length; continue; }
    const number = /^\d+(\.\d+)?/.exec(rest);
    if (number) { out.push({ t: 'num', v: Number(number[0]) }); i += number[0].length; continue; }
    // Identifiers may hold the letters of a date pattern too, so df(EEE d MMM) and df(HH:mm) read as one bare word.
    const word = /^[A-Za-z_][A-Za-z0-9_.:']*/.exec(rest);
    if (word) { out.push({ t: 'id', v: word[0] }); i += word[0].length; continue; }
    if (src[i] === '"' || src[i] === "'") { const s = readString(src, i); out.push({ t: 'str', v: s.value }); i = s.end; continue; }
    const op = OPS.find((o) => rest.startsWith(o));
    if (!op) throw new FormulaError(`"${src[i]}" is not understood`);
    out.push({ t: 'op', v: op });
    i += op.length;
  }
  return out;
}

function compare(op: string, a: Value, b: Value): number {
  const both = numeric(a) && numeric(b);
  const x = both ? toNumber(a) : String(snapOf(a));
  const y = both ? toNumber(b) : String(snapOf(b));
  const table: Record<string, boolean> = { '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y, '==': x === y, '!=': x !== y };
  return table[op] ? 1 : 0;
}

function arith(op: string, a: Value, b: Value): Value {
  if (op === '+') return numeric(a) && numeric(b) && !(typeof a === 'string' || typeof b === 'string') ? toNumber(a) + toNumber(b) : toText(a) + toText(b);
  const x = toNumber(a);
  const y = toNumber(b);
  if ((op === '/' || op === '%') && y === 0) throw new FormulaError('division by zero');
  if (op === '-') return x - y;
  if (op === '*') return x * y;
  return op === '/' ? x / y : x % y;
}

/** A recursive-descent parser that works the value out as it reads. Precedence, low to high: | & comparisons + - * / % unary. */
class Parser {
  private i = 0;
  constructor(private toks: Tok[], private ctx: FormulaContext) {}

  run(): Value {
    if (!this.toks.length) return '';
    const v = this.or();
    if (this.i < this.toks.length) throw new FormulaError('unexpected text after the formula');
    return v;
  }

  private peek(): Tok | undefined { return this.toks[this.i]; }
  private isOp(...ops: string[]): string | null {
    const t = this.peek();
    return t && t.t === 'op' && ops.includes(t.v) ? t.v : null;
  }
  private expect(op: string): void {
    if (!this.isOp(op)) throw new FormulaError(`expected "${op}"`);
    this.i += 1;
  }

  private or(): Value {
    let v = this.and();
    while (this.isOp('|')) { this.i += 1; const r = this.and(); v = truthy(v) || truthy(r) ? 1 : 0; }
    return v;
  }
  private and(): Value {
    let v = this.comparison();
    while (this.isOp('&')) { this.i += 1; const r = this.comparison(); v = truthy(v) && truthy(r) ? 1 : 0; }
    return v;
  }
  private comparison(): Value {
    let v = this.sum();
    for (let op = this.isOp('<=', '>=', '==', '!=', '<', '>'); op; op = this.isOp('<=', '>=', '==', '!=', '<', '>')) {
      this.i += 1;
      v = compare(op, v, this.sum());
    }
    return v;
  }
  private sum(): Value {
    let v = this.product();
    for (let op = this.isOp('+', '-'); op; op = this.isOp('+', '-')) { this.i += 1; v = arith(op, v, this.product()); }
    return v;
  }
  private product(): Value {
    let v = this.unary();
    for (let op = this.isOp('*', '/', '%'); op; op = this.isOp('*', '/', '%')) { this.i += 1; v = arith(op, v, this.unary()); }
    return v;
  }
  private unary(): Value {
    if (this.isOp('-')) { this.i += 1; return -toNumber(this.unary()); }
    return this.primary();
  }
  private primary(): Value {
    const t = this.peek();
    if (!t) throw new FormulaError('the formula ends too early');
    this.i += 1;
    if (t.t === 'num' || t.t === 'str') return t.v;
    if (t.t === 'op' && t.v === '(') { const v = this.or(); this.expect(')'); return v; }
    if (t.t === 'id') return this.isOp('(') ? this.call(t.v) : t.v;
    throw new FormulaError(`"${t.v}" is out of place`);
  }
  private call(name: string): Value {
    this.expect('(');
    const args: Value[] = [];
    if (!this.isOp(')')) {
      args.push(this.argument());
      while (this.isOp(',')) { this.i += 1; args.push(this.argument()); }
    }
    this.expect(')');
    const key = name.toLowerCase();
    const fn = Object.prototype.hasOwnProperty.call(FUNCTIONS, key) ? FUNCTIONS[key] : undefined;
    if (!fn) throw new FormulaError(`there is no function named ${name}`);
    return fn(args, this.ctx);
  }
  /** A date pattern may hold spaces, as in df(EEE d MMM): adjacent bare words in one argument are joined with a space. */
  private argument(): Value {
    const words: string[] = [];
    let j = this.i;
    while (this.toks[j]?.t === 'id' && !this.opAt(j + 1, '(')) { words.push((this.toks[j] as { v: string }).v); j += 1; }
    if (words.length > 1 && (j >= this.toks.length || this.opAt(j, ',') || this.opAt(j, ')'))) { this.i = j; return words.join(' '); }
    return this.or();
  }
  private opAt(j: number, op: string): boolean {
    const t = this.toks[j];
    return !!t && t.t === 'op' && t.v === op;
  }
}

export function evaluate(src: string, ctx: FormulaContext): Value {
  return new Parser(tokenize(src), ctx).run();
}

/** A text with $...$ formulas worked out. A formula that fails shows "[error]" in place and its reason goes in `errors`. */
export function expandText(text: string, ctx: FormulaContext): { text: string; errors: string[] } {
  const errors: string[] = [];
  let out = '';
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf('$', i);
    if (at < 0) { out += text.slice(i); break; }
    out += text.slice(i, at);
    if (text[at + 1] === '$') { out += '$'; i = at + 2; continue; }
    const end = text.indexOf('$', at + 1);
    if (end < 0) { out += text.slice(at); break; }
    try {
      out += toText(evaluate(text.slice(at + 1, end), ctx));
    } catch (e) {
      errors.push(`${text.slice(at, end + 1)}: ${e instanceof Error ? e.message : String(e)}`);
      out += '[error]';
    }
    i = end + 1;
  }
  return { text: out, errors };
}

const MARKER = /\u0001([a-z]+):([^\u0001\u0002|]*)((?:\|[a-z]+)*)\u0002/g;

/** Fills in the live markers the way the phone would, for the preview: the time from `now` and the battery from the context. */
export function fillLive(text: string, ctx: Pick<FormulaContext, 'now' | 'battery'>): string {
  return text.replace(MARKER, (...groups: string[]) => {
    const [, kind, arg, mods] = groups;
    let v = '';
    if (kind === 'df') v = formatDate(ctx.now, arg);
    else if (kind === 'bi') v = arg === 'charging' ? (ctx.battery.charging ? 'Charging' : '') : String(Math.round(ctx.battery.level));
    for (const mod of mods.split('|').filter(Boolean)) v = mod === 'up' ? v.toUpperCase() : mod === 'low' ? v.toLowerCase() : v.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
    return v;
  });
}

/** Which live markers a worked-out text holds. */
export function liveUse(text: string): LiveUse {
  return { clock: text.includes('\u0001df:'), battery: text.includes('\u0001bi:') };
}
