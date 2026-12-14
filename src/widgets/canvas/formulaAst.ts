/**
 * Reading widget formulas into a tree, and writing a tree back as formula text. The tree lets a formula be worked out in two
 * places: the app works out everything it can (data sources, weather, sums of known numbers), and what is left, the parts that
 * change while the app is closed (the time, the battery, music, switches), is written back as a shorter formula for the phone
 * to work out at each redraw (android/.../CanvasFormula.kt reads the same language).
 *
 * The language: numbers, "quoted" or 'quoted' text, bare words (read as text, so df(HH:mm) needs no quotes), #RRGGBB colors,
 * calls like name(a, b), and the operators below. It is never run as code.
 */
import { FormulaError } from './values';

export type Node =
  | { t: 'lit'; v: number | string }
  | { t: 'call'; name: string; args: Node[] }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'neg'; a: Node };

type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string };

/** Longest first, so "<=" is read before "<" and "==" before "=". */
const OPS = ['<=', '>=', '==', '!=', '~=', '&', '|', '<', '>', '=', '+', '-', '*', '/', '%', '(', ')', ','];
export const COMPARISONS = ['<=', '>=', '==', '!=', '~=', '<', '>', '='];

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
    const hex = /^#[0-9A-Fa-f]{3,8}\b/.exec(rest);
    if (hex) { out.push({ t: 'str', v: hex[0] }); i += hex[0].length; continue; }
    const number = /^\d+(\.\d+)?/.exec(rest);
    if (number) { out.push({ t: 'num', v: Number(number[0]) }); i += number[0].length; continue; }
    // Bare words may hold the letters of a date pattern too, so df(EEE d MMM) and df(HH:mm) read as one bare word each.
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

/** Recursive descent. Precedence, low to high: | & comparisons + - * / % unary minus. */
class Parser {
  private i = 0;
  constructor(private toks: Tok[]) {}

  run(): Node {
    if (!this.toks.length) return { t: 'lit', v: '' };
    const n = this.or();
    if (this.i < this.toks.length) throw new FormulaError('unexpected text after the formula');
    return n;
  }

  private isOp(ops: string[], at = this.i): string | null {
    const t = this.toks[at];
    return t && t.t === 'op' && ops.includes(t.v) ? t.v : null;
  }
  private expect(op: string): void {
    if (!this.isOp([op])) throw new FormulaError(`expected "${op}"`);
    this.i += 1;
  }
  private chain(ops: string[], next: () => Node): Node {
    let n = next();
    for (let op = this.isOp(ops); op; op = this.isOp(ops)) { this.i += 1; n = { t: 'bin', op, a: n, b: next() }; }
    return n;
  }

  private or(): Node { return this.chain(['|'], () => this.and()); }
  private and(): Node { return this.chain(['&'], () => this.comparison()); }
  private comparison(): Node { return this.chain(COMPARISONS, () => this.sum()); }
  private sum(): Node { return this.chain(['+', '-'], () => this.product()); }
  private product(): Node { return this.chain(['*', '/', '%'], () => this.unary()); }
  private unary(): Node {
    if (this.isOp(['-'])) { this.i += 1; return { t: 'neg', a: this.unary() }; }
    return this.primary();
  }
  private primary(): Node {
    const t = this.toks[this.i];
    if (!t) throw new FormulaError('the formula ends too early');
    this.i += 1;
    if (t.t === 'num' || t.t === 'str') return { t: 'lit', v: t.v };
    if (t.t === 'op' && t.v === '(') { const n = this.or(); this.expect(')'); return n; }
    if (t.t === 'id') return this.isOp(['(']) ? this.call(t.v) : { t: 'lit', v: t.v };
    throw new FormulaError(`"${t.v}" is out of place`);
  }
  private call(name: string): Node {
    this.expect('(');
    const args: Node[] = [];
    if (!this.isOp([')'])) {
      args.push(this.argument());
      while (this.isOp([','])) { this.i += 1; args.push(this.argument()); }
    }
    this.expect(')');
    return { t: 'call', name: name.toLowerCase(), args };
  }
  /** A date pattern may hold spaces, as in df(EEE d MMM): bare words side by side in one argument are joined with a space. */
  private argument(): Node {
    const words: string[] = [];
    let j = this.i;
    while (this.toks[j]?.t === 'id' && !this.isOp(['('], j + 1)) { words.push((this.toks[j] as { v: string }).v); j += 1; }
    if (words.length > 1 && (j >= this.toks.length || this.isOp([',', ')'], j))) { this.i = j; return { t: 'lit', v: words.join(' ') }; }
    return this.or();
  }
}

export function parse(src: string): Node {
  return new Parser(tokenize(src)).run();
}

const quote = (s: string): string => `"${s.replace(/[\u0001\u0002]/g, '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;

/** The tree as formula text again: every part in brackets and every text quoted, so the phone reads it exactly as meant. */
export function print(n: Node): string {
  switch (n.t) {
    case 'lit': return typeof n.v === 'number' ? (Number.isFinite(n.v) ? String(n.v) : '0') : quote(n.v);
    case 'neg': return `(-${print(n.a)})`;
    case 'bin': return `(${print(n.a)} ${n.op} ${print(n.b)})`;
    case 'call': return `${n.name}(${n.args.map(print).join(', ')})`;
    default: return '""';
  }
}

/** Every function a tree calls, for finding what a design reads. */
export function callsIn(n: Node, out: Set<string> = new Set()): Set<string> {
  if (n.t === 'call') { out.add(n.name); n.args.forEach((a) => callsIn(a, out)); }
  if (n.t === 'bin') { callsIn(n.a, out); callsIn(n.b, out); }
  if (n.t === 'neg') callsIn(n.a, out);
  return out;
}
