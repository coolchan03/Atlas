/**
 * Formula functions that read data fetched once per refresh: data sources, storage, the weather and forecast, sun and moon, the
 * calendar and web pages. They are worked out in the app; the phone only shows the answer until the next refresh.
 */
import { isBlocked, type Blocked } from './canvasData';
import { formatDate } from './dateFormat';
import { need, text, type Fn } from './functionsPure';
import { moon, sunTimes } from './skyMath';
import { FormulaError, toNumber, type FormulaContext, type Value } from './values';
import { weatherDay, weatherHour, weatherNow, weatherToday, type WeatherSnapshot } from './weatherData';
import { webValue } from './webData';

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

/** The value, or what the person must allow first, so the widget says why it is empty instead of failing. */
function ready<T>(v: T | Blocked | undefined, what: string): T | string {
  if (v === undefined) return `${what} is not read yet`;
  return isBlocked(v) ? `Blocked: ${v.blocked}` : v;
}

function weather(ctx: FormulaContext, read: (w: WeatherSnapshot) => Value): Value {
  const w = ready(ctx.data?.weather, 'the weather');
  return typeof w === 'string' ? w : read(w);
}

function sky(args: Value[], ctx: FormulaContext): Value {
  const kind = text(args[0]).toLowerCase() || 'sunrise';
  if (kind === 'moon' || kind === 'moonill' || kind === 'moonage') {
    const m = moon(ctx.now);
    return kind === 'moon' ? m.phase : kind === 'moonill' ? m.lit : m.age;
  }
  const place = ready(ctx.data?.place, 'the location');
  if (typeof place === 'string') return place;
  return sun(kind, args, { ctx, place });
}

function sun(kind: string, args: Value[], { ctx, place }: { ctx: FormulaContext; place: { lat: number; lon: number } }): Value {
  const today = sunTimes(ctx.now, place.lat, place.lon);
  const tomorrow = sunTimes(new Date(ctx.now.getTime() + 864e5), place.lat, place.lon);
  const at = (ms: number | null): Value => (ms === null ? '' : formatDate(new Date(ms), text(args[1]) || 'HH:mm'));
  switch (kind) {
    case 'sunrise': return at(today.rise);
    case 'sunset': return at(today.set);
    case 'nextrise': return at(today.rise !== null && today.rise > ctx.now.getTime() ? today.rise : tomorrow.rise);
    case 'nextset': return at(today.set !== null && today.set > ctx.now.getTime() ? today.set : tomorrow.set);
    case 'risems': return today.rise ?? 0;
    case 'setms': return today.set ?? 0;
    case 'isday': return today.rise !== null && today.set !== null && ctx.now.getTime() >= today.rise && ctx.now.getTime() < today.set ? 1 : 0;
    default: throw new FormulaError('ai takes sunrise, sunset, nextrise, nextset, risems, setms, isday, moon, moonill or moonage');
  }
}

function calendar(args: Value[], ctx: FormulaContext): Value {
  const events = ready(ctx.data?.calendar, 'the calendar');
  if (typeof events === 'string') return events;
  const kind = text(args[0]).toLowerCase() || 'title';
  if (kind === 'count') {
    const days = args[1] === undefined ? 1 : Math.max(1, toNumber(args[1]));
    const end = new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate()).getTime() + days * 864e5;
    return events.filter((e) => e.start < end).length;
  }
  const e = events[Math.round(toNumber(args[1] ?? 0))];
  if (!e) return '';
  const pattern = text(args[2]) || (e.allDay ? 'EEE d MMM' : 'HH:mm');
  switch (kind) {
    case 'title': return e.title;
    case 'start': return formatDate(new Date(e.start), pattern);
    case 'end': return formatDate(new Date(e.end), pattern);
    case 'startms': return e.start;
    case 'endms': return e.end;
    case 'loc': return e.location;
    case 'cal': return e.calendar;
    case 'color': return e.color;
    case 'allday': return e.allDay ? 1 : 0;
    default: throw new FormulaError('ci takes title, start, end, startms, endms, loc, cal, color, allday or count');
  }
}

function web(args: Value[], ctx: FormulaContext): Value {
  need(args, 1, 'wg');
  const url = text(args[0]);
  const page = ctx.data?.web?.[url];
  if (!page) return 'Web page not read yet';
  if ('error' in page) return `Blocked: ${page.error}`;
  return webValue(page.body, text(args[1]).toLowerCase(), [args[2], args[3]]);
}

export const DATA: Record<string, Fn> = {
  /** src(id) is every line of a data source on its own line; src(id, n) is line n, counting from 1. */
  src: (args, ctx) => {
    need(args, 1, 'src');
    const lines = sourceLines(text(args[0]), ctx);
    if (args.length < 2) return lines.join('\n');
    return lines[Math.round(toNumber(args[1])) - 1] ?? '';
  },
  cnt: (args, ctx) => { need(args, 1, 'cnt'); return sourceLines(text(args[0]), ctx).length; },
  days: (args, ctx) => { need(args, 1, 'days'); return daysUntil(text(args[0]), ctx.now); },
  /** sd(free), sd(total) in GB with one decimal, sd(used) as a percent. */
  sd: (args, ctx) => {
    const kind = text(args[0]) || 'free';
    const { freeGb, totalGb } = ctx.storage;
    if (kind === 'free') return Math.round(freeGb * 10) / 10;
    if (kind === 'total') return Math.round(totalGb * 10) / 10;
    if (kind === 'used') return totalGb > 0 ? Math.round(((totalGb - freeGb) / totalGb) * 100) : 0;
    throw new FormulaError('sd takes free, total or used');
  },
  /** tu(rand, low, high): a whole random number, new at each refresh. */
  tu: (args) => {
    if (text(args[0]).toLowerCase() !== 'rand') throw new FormulaError('tu takes rand, low, high');
    const lo = Math.round(toNumber(args[1] ?? 0));
    const hi = Math.round(toNumber(args[2] ?? 100));
    return lo + Math.floor(Math.random() * (Math.max(lo, hi) - lo + 1));
  },
  ai: (args, ctx) => sky(args, ctx),
  ci: (args, ctx) => calendar(args, ctx),
  wi: (args, ctx) => weather(ctx, (w) => weatherNow(w, text(args[0]).toLowerCase() || 'temp')),
  wf: (args, ctx) => weather(ctx, (w) => weatherDay(w, { n: toNumber(args[0] ?? 0), field: text(args[1]).toLowerCase() || 'max', pattern: text(args[2]) })),
  wh: (args, ctx) => weather(ctx, (w) => weatherHour(w, { now: ctx.now, n: toNumber(args[0] ?? 0), field: text(args[1]).toLowerCase() || 'temp', pattern: text(args[2]) })),
  wd: (args, ctx) => { need(args, 2, 'wd'); return weather(ctx, (w) => weatherToday(w, { now: ctx.now, field: text(args[0]).toLowerCase(), what: text(args[1]).toLowerCase(), pattern: text(args[2]) })); },
  wg: (args, ctx) => web(args, ctx),
};

/** Functions in DATA that need something fetched before formulas are worked out. */
export const NEEDS_FETCH: Record<string, 'weather' | 'place' | 'calendar' | 'web'> = { wi: 'weather', wf: 'weather', wh: 'weather', wd: 'weather', ai: 'place', ci: 'calendar', wg: 'web' };

export const DATA_HELP = [
  'src(source) all lines of a data source, src(source, n) line n from 1; cnt(source) how many lines; days("2027-01-31") days until a date',
  'sd(free|total|used) storage in GB, used as a percent; tu(rand, low, high) a random whole number',
  'wi(temp|flik|hum|cond|code|icon|wspeed|wdir|press|clouds|precip|uv) weather now, in your units; needs location',
  'wf(day, max|min|cond|code|icon|uv|rain|wspeed|sunrise|sunset|date, pattern) forecast, day 0 is today',
  'wh(hours ahead, temp|flik|uv|rain|cond|code|icon|wspeed|hum|time, pattern) hourly forecast, 0 is this hour',
  'wd(temp|flik|uv|rain|wspeed|hum, list|max|min|maxtime|mintime|avg|now|hour) today hour by hour; list gives 24 values for a chart',
  'ai(sunrise|sunset|nextrise|nextset|isday|moon|moonill|moonage, pattern) sun and moon; risems and setms as epoch ms',
  'ci(title|start|end|loc|cal|color|allday, n, pattern) calendar event n from 0, ci(count, days) how many; needs calendar',
  'wg("https://...", text|json|rss|xml|raw, ...) a web page: text with a regex, json with a path like items.0.name, rss with item and title|link|desc|date, xml with a tag; needs web pages allowed',
];
