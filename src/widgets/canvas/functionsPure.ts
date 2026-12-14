/**
 * Formula functions that only work with the values they are given: sums, text and colors. The phone has the same ones
 * (CanvasFormula.kt), so any of them can wrap a value that changes while the app is closed, like up(df(EEEE)) or
 * if(bi(level) < 20, #EF4444, #34D399). A test checks that each name here is also on the phone.
 */
import { colorEdit, hsv, rgb } from './colorMath';
import { FormulaError, changeCase, fmtNumber, toNumber, toText, truthy, type FormulaContext, type Value } from './values';

export type Fn = (args: Value[], ctx: FormulaContext) => Value;

export const text = (v: Value | undefined): string => (v === undefined ? '' : toText(v));
export const need = (args: Value[], n: number, name: string): void => {
  if (args.length < n) throw new FormulaError(`${name} needs ${n} value${n === 1 ? '' : 's'}`);
};
const roundTo = (x: number, places: number): number => {
  const f = 10 ** Math.max(0, Math.min(6, Math.round(places)));
  return Math.floor(x * f + 0.5) / f;
};
const deg = (n: number): number => (n * Math.PI) / 180;

const MATH: Record<string, (a: number[]) => number> = {
  round: (a) => roundTo(a[0], a[1] ?? 0),
  floor: (a) => Math.floor(a[0]),
  ceil: (a) => Math.ceil(a[0]),
  abs: (a) => Math.abs(a[0]),
  sqrt: (a) => (a[0] < 0 ? 0 : Math.sqrt(a[0])),
  pow: (a) => a[0] ** (a[1] ?? 1),
  min: (a) => Math.min(...a),
  max: (a) => Math.max(...a),
  log: (a) => (a[0] > 0 ? Math.log10(a[0]) : 0),
  ln: (a) => (a[0] > 0 ? Math.log(a[0]) : 0),
  sin: (a) => roundTo(Math.sin(deg(a[0])), 6),
  cos: (a) => roundTo(Math.cos(deg(a[0])), 6),
  tan: (a) => roundTo(Math.tan(deg(a[0])), 6),
};

const math = (name: string): Fn => (args) => { need(args, 1, name); return MATH[name](args.map(toNumber)); };

/** Seconds as m:ss, or h:mm:ss from an hour up. */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

function regex(pattern: string): RegExp {
  if (pattern.length > 200) throw new FormulaError('a pattern may be up to 200 characters');
  try { return new RegExp(pattern, 'gi'); } catch { throw new FormulaError(`"${pattern}" is not a valid pattern`); }
}

/** Contains, by a pattern, ignoring case: the ~= operator. */
export const matches = (a: string, pattern: string): boolean => regex(pattern).test(a);

function cutText(s: string, n: number): string {
  const k = Math.max(1, Math.round(n));
  return s.length > k ? `${s.slice(0, k - 1)}…` : s;
}

const TEXT: Record<string, (s: string, a: Value[]) => Value> = {
  up: (s) => changeCase(s, 'up'),
  low: (s) => changeCase(s, 'low'),
  cap: (s) => changeCase(s, 'cap'),
  len: (s) => s.length,
  trim: (s) => s.trim(),
  rev: (s) => Array.from(s).reverse().join(''),
  ell: (s, a) => cutText(s, toNumber(a[0] ?? 10)),
  cut: (s, a) => {
    const start = Math.round(toNumber(a[0] ?? 0));
    const from = start < 0 ? Math.max(0, s.length + start) : start;
    return a[1] === undefined ? s.slice(from) : s.slice(from, from + Math.max(0, Math.round(toNumber(a[1]))));
  },
  reg: (s, a) => s.replace(regex(text(a[0])), text(a[1])),
  split: (s, a) => s.split(text(a[0]) || ',')[Math.round(toNumber(a[1] ?? 0))] ?? '',
  count: (s, a) => (text(a[0]) ? s.split(text(a[0])).length - 1 : 0),
  utf: (s) => {
    const n = parseInt(s, 16);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  },
};

export const PURE: Record<string, Fn> = {
  if: (args) => { need(args, 2, 'if'); return truthy(args[0]) ? args[1] : (args[2] ?? ''); },
  round: math('round'), floor: math('floor'), ceil: math('ceil'), abs: math('abs'), sqrt: math('sqrt'), pow: math('pow'),
  min: math('min'), max: math('max'),
  num: (args) => { need(args, 1, 'num'); return toNumber(args[0]); },
  /** fix(x, places): a number with a fixed count of decimals, as text. */
  fix: (args) => { need(args, 1, 'fix'); return toNumber(args[0]).toFixed(Math.max(0, Math.min(6, Math.round(toNumber(args[1] ?? 0))))); },
  up: (args) => changeCase(text(args[0]), 'up'),
  low: (args) => changeCase(text(args[0]), 'low'),
  cap: (args) => changeCase(text(args[0]), 'cap'),
  len: (args) => text(args[0]).length,
  trim: (args) => text(args[0]).trim(),
  cut: (args) => { need(args, 2, 'cut'); return cutText(text(args[0]), toNumber(args[1])); },
  nl: () => '\n',
  str: (args) => (args[0] === undefined ? '' : typeof args[0] === 'number' ? fmtNumber(args[0]) : args[0]),
  dur: (args) => { need(args, 1, 'dur'); return duration(toNumber(args[0])); },
  mu: (args) => {
    need(args, 2, 'mu');
    const name = text(args[0]).toLowerCase();
    if (!MATH[name]) throw new FormulaError(`mu takes ${Object.keys(MATH).join(', ')}`);
    return MATH[name](args.slice(1).map(toNumber));
  },
  tc: (args) => {
    need(args, 2, 'tc');
    const mode = text(args[0]).toLowerCase();
    if (!TEXT[mode]) throw new FormulaError(`tc takes ${Object.keys(TEXT).join(', ')}`);
    return TEXT[mode](text(args[1]), args.slice(2));
  },
  ce: (args) => { need(args, 2, 'ce'); return colorEdit(text(args[0]), text(args[1]).toLowerCase(), { amount: toNumber(args[2] ?? 0), other: args[3] === undefined ? undefined : text(args[3]) }); },
  rgb: (args) => { need(args, 3, 'rgb'); return rgb([toNumber(args[0]), toNumber(args[1]), toNumber(args[2]), args[3] === undefined ? 100 : toNumber(args[3])]); },
  hsv: (args) => { need(args, 3, 'hsv'); return hsv([toNumber(args[0]), toNumber(args[1]), toNumber(args[2]), args[3] === undefined ? 100 : toNumber(args[3])]); },
  /** KWGT's color maker: cm(alpha 0-100, red, green, blue). */
  cm: (args) => { need(args, 4, 'cm'); return rgb([toNumber(args[1]), toNumber(args[2]), toNumber(args[3]), toNumber(args[0])]); },
};

export const PURE_HELP = [
  'if(condition, then, else); comparisons < > <= >= = (or ==) != and ~= (contains, by a pattern, any case); & and | (and, or)',
  'round(x, places) floor ceil abs sqrt pow min max num fix(x, places); + - * / %; mu(log|ln|sin|cos|tan|..., x)',
  'up(text) low(text) cap(text) len(text) trim(text) cut(text, n) nl() for a new line; dur(seconds) as m:ss',
  'tc(mode, text, ...): up low cap len trim rev ell(n) cut(start, count) reg(pattern, replacement) split(separator, n from 0) count(search) utf(hex)',
  'colors: rgb(r, g, b, alpha 0-100) hsv(hue, sat, value, alpha) cm(alpha, r, g, b); ce(color, alpha|lum|sat|hue|invert|contrast, amount) and ce(color, mix, amount 0-100, other color)',
];
