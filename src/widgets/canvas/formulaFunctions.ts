/**
 * The functions a widget formula can call. Names follow KWGT where it has one (df for dates, bi for battery, mu-style sums as
 * plain functions). Each takes worked-out values and returns one; none reaches outside the context it is given.
 */
import { formatDate } from './dateFormat';
import { FormulaError, fmtNumber, isLive, liveMarker, snapOf, toNumber, toText, truthy, withCase, type FormulaContext, type Value } from './values';

type Fn = (args: Value[], ctx: FormulaContext) => Value;

const text = (v: Value | undefined): string => (v === undefined ? '' : String(snapOf(v)));
const need = (args: Value[], n: number, name: string): void => {
  if (args.length < n) throw new FormulaError(`${name} needs ${n} value${n === 1 ? '' : 's'}`);
};

function sourceLines(id: string, ctx: FormulaContext): string[] {
  const got = Object.prototype.hasOwnProperty.call(ctx.sources, id) ? ctx.sources[id] : undefined;
  if (!got) throw new FormulaError(`there is no data source named ${id} (known: ${Object.keys(ctx.sources).join(', ')})`);
  return Array.isArray(got) ? got : [`Blocked: ${got.blocked}`];
}

/** Days from today to a date written as YYYY-MM-DD: negative once it has passed. */
function daysUntil(date: string, now: Date): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!m) throw new FormulaError(`"${date}" is not a date like 2027-01-31`);
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

const math1 = (f: (n: number) => number): Fn => (args) => { need(args, 1, 'this function'); return f(toNumber(args[0])); };

export const FUNCTIONS: Record<string, Fn> = {
  /** df(pattern): the date or time, redrawn by the phone. Patterns are Java's: HH:mm, h:mm a, EEE d MMM, yyyy-MM-dd. */
  df: (args, ctx) => {
    const pattern = text(args[0]) || 'HH:mm';
    return { live: liveMarker('df', pattern), snap: formatDate(ctx.now, pattern) };
  },
  /** bi(level) is the battery percent; bi(charging) is "Charging" or empty. Both are redrawn by the phone. */
  bi: (args, ctx) => {
    const kind = text(args[0]) || 'level';
    if (kind === 'charging') return { live: liveMarker('bi', 'charging'), snap: ctx.battery.charging ? 'Charging' : '' };
    if (kind !== 'level') throw new FormulaError('bi takes level or charging');
    return { live: liveMarker('bi', 'level'), snap: Math.round(ctx.battery.level) };
  },
  /** sd(free), sd(total) in GB with one decimal, sd(used) as a percent. */
  sd: (args, ctx) => {
    const kind = text(args[0]) || 'free';
    const { freeGb, totalGb } = ctx.storage;
    if (kind === 'free') return Math.round(freeGb * 10) / 10;
    if (kind === 'total') return Math.round(totalGb * 10) / 10;
    if (kind === 'used') return totalGb > 0 ? Math.round(((totalGb - freeGb) / totalGb) * 100) : 0;
    throw new FormulaError('sd takes free, total or used');
  },
  /** src(id) is every line of a data source on its own line; src(id, n) is line n, counting from 1. */
  src: (args, ctx) => {
    need(args, 1, 'src');
    const lines = sourceLines(text(args[0]), ctx);
    if (args.length < 2) return lines.join('\n');
    return lines[Math.round(toNumber(args[1])) - 1] ?? '';
  },
  cnt: (args, ctx) => { need(args, 1, 'cnt'); return sourceLines(text(args[0]), ctx).length; },
  days: (args, ctx) => { need(args, 1, 'days'); return daysUntil(text(args[0]), ctx.now); },
  if: (args) => { need(args, 2, 'if'); return truthy(args[0]) ? args[1] : (args[2] ?? ''); },
  round: (args) => {
    need(args, 1, 'round');
    const places = args[1] === undefined ? 0 : Math.max(0, Math.min(6, Math.round(toNumber(args[1]))));
    const f = 10 ** places;
    return Math.round(toNumber(args[0]) * f) / f;
  },
  floor: math1(Math.floor),
  ceil: math1(Math.ceil),
  abs: math1(Math.abs),
  sqrt: math1((n) => (n < 0 ? 0 : Math.sqrt(n))),
  pow: (args) => { need(args, 2, 'pow'); return toNumber(args[0]) ** toNumber(args[1]); },
  min: (args) => { need(args, 1, 'min'); return Math.min(...args.map(toNumber)); },
  max: (args) => { need(args, 1, 'max'); return Math.max(...args.map(toNumber)); },
  num: (args) => { need(args, 1, 'num'); return toNumber(args[0]); },
  /** fix(x, places): a number with a fixed count of decimals, as text. */
  fix: (args) => { need(args, 1, 'fix'); return toNumber(args[0]).toFixed(Math.max(0, Math.min(6, Math.round(toNumber(args[1] ?? 0))))); },
  up: (args) => withCase(args[0] ?? '', 'up'),
  low: (args) => withCase(args[0] ?? '', 'low'),
  cap: (args) => withCase(args[0] ?? '', 'cap'),
  len: (args) => text(args[0]).length,
  trim: (args) => (args[0] !== undefined && isLive(args[0]) ? args[0] : toText(args[0] ?? '').trim()),
  /** cut(text, n): the first n characters, with an ellipsis when it was longer. */
  cut: (args) => {
    need(args, 2, 'cut');
    const s = text(args[0]);
    const n = Math.max(1, Math.round(toNumber(args[1])));
    return s.length > n ? `${s.slice(0, n - 1)}…` : s;
  },
  nl: () => '\n',
  str: (args) => (args[0] === undefined ? '' : typeof args[0] === 'number' ? fmtNumber(args[0]) : args[0]),
};

/** One line per function, for the model's tool description and the designer's help. */
export const FUNCTION_HELP = [
  'df(pattern) date and time, kept current by the phone; patterns like HH:mm, h:mm a, EEE d MMM; quote a pattern with commas: df("EEE, d MMM")',
  'bi(level) battery percent, bi(charging) "Charging" or empty; kept current by the phone',
  'sd(free|total|used) storage in GB, used as a percent',
  'src(source) all lines of a data source, src(source, n) line n from 1; cnt(source) how many lines',
  'days("2027-01-31") days until a date',
  'if(condition, then, else); comparisons < > <= >= == !=; & and |',
  'round(x, places) floor ceil abs sqrt pow min max num fix(x, places); + - * / %',
  'up(text) low(text) cap(text) len(text) trim(text) cut(text, n) nl() for a new line',
];
