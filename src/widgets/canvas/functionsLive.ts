/**
 * Formula functions whose values change while the app is closed: the time, the battery, the phone's state, the network, what is
 * playing, notifications and the design's own switches. The phone works these out each time it redraws (CanvasFormula.kt and
 * AtlasCanvasLive.kt); the versions here give the same answers for the designer's preview, from a snapshot of the phone.
 */
import { formatDate } from './dateFormat';
import { duration, need, text, type Fn } from './functionsPure';
import { FormulaError, toNumber, type FormulaContext, type Value } from './values';

/** What a live function makes the phone keep current: a clock needs a redraw each minute, music on each change of track. */
export type LiveKind = 'clock' | 'battery' | 'media' | 'notif' | 'other';
export const LIVE_KIND: Record<string, LiveKind> = { df: 'clock', tf: 'clock', bi: 'battery', si: 'other', rm: 'other', nc: 'other', mi: 'media', ni: 'notif', gv: 'other' };

/** A moment given as epoch milliseconds, YYYY-MM-DD, YYYY-MM-DD HH:mm or HH:mm (today, or tomorrow once it has passed). */
export function moment(v: Value, now: Date): number {
  if (typeof v === 'number' || /^\d{9,}$/.test(v.trim())) return toNumber(v);
  const s = v.trim();
  const full = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(s);
  if (full) return new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4] ?? 0), Number(full[5] ?? 0)).getTime();
  const clock = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (clock) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(clock[1]), Number(clock[2])).getTime();
    return t < now.getTime() ? t + 864e5 : t;
  }
  throw new FormulaError(`"${s}" is not a time like 2027-01-31, 2027-01-31 18:30 or 18:30`);
}

/** How long until (or since) a moment: in whole days, hours, minutes or seconds, as 2d 3h (auto) or as 3:05 (hm). */
export function timeUntil(target: number, now: number, unit: string): Value {
  const ms = target - now;
  const abs = Math.abs(ms);
  const sign = ms < 0 ? -1 : 1;
  switch (unit) {
    case 'd': return sign * Math.floor(abs / 864e5);
    case 'h': return sign * Math.floor(abs / 36e5);
    case 'm': return sign * Math.floor(abs / 6e4);
    case 's': return sign * Math.floor(abs / 1e3);
    case 'hm': return (ms < 0 ? '-' : '') + duration(Math.floor(abs / 6e4) * 60).replace(/:\d\d$/, '').replace(/^(\d+)$/, '0:$1');
    case 'auto': case '': {
      const d = Math.floor(abs / 864e5);
      const h = Math.floor((abs % 864e5) / 36e5);
      const m = Math.floor((abs % 36e5) / 6e4);
      const parts = d > 0 ? [`${d}d`, h ? `${h}h` : ''] : h > 0 ? [`${h}h`, m ? `${m}m` : ''] : [`${m}m`];
      return parts.filter(Boolean).join(' ') + (ms < 0 ? ' ago' : '');
    }
    default: throw new FormulaError('tf takes d, h, m, s, hm or auto');
  }
}

function pick<T extends object>(obj: T | undefined, key: string, [name, ...keys]: string[]): Value {
  if (!keys.includes(key)) throw new FormulaError(`${name} takes ${keys.join(', ')}`);
  const v = (obj as Record<string, unknown> | undefined)?.[key];
  return typeof v === 'number' || typeof v === 'string' ? v : '';
}

function battery(kind: string, ctx: FormulaContext): Value {
  const b = ctx.battery;
  switch (kind || 'level') {
    case 'level': return Math.round(b.level);
    case 'charging': return b.charging ? 'Charging' : '';
    case 'plugged': return b.charging ? 1 : 0;
    case 'status': return b.charging ? (b.level >= 100 ? 'Full' : 'Charging') : 'Discharging';
    case 'temp': return b.temp ?? 0;
    case 'volt': return b.volt ?? 0;
    case 'source': return b.source ?? (b.charging ? 'ac' : '');
    default: throw new FormulaError('bi takes level, charging, plugged, status, temp, volt or source');
  }
}

function system(args: Value[], ctx: FormulaContext): Value {
  const kind = text(args[0]) || 'dark';
  const s = ctx.phone?.sys ?? {};
  if (kind === 'alarm') return s.alarm ? formatDate(new Date(s.alarm), text(args[1]) || 'EEE HH:mm') : '';
  if (kind === 'alarmmin') return s.alarm ? Math.max(0, Math.floor((s.alarm - ctx.now.getTime()) / 6e4)) : -1;
  return pick(s, kind, ['si', 'dark', 'ringer', 'bright', 'wpcolor']);
}

function memory(kind: string, ctx: FormulaContext): Value {
  const m = ctx.phone?.mem;
  const gb = (n: number): number => Math.round(n / 1e8) / 10;
  if (!m) return 0;
  if (kind === 'mfree' || !kind) return gb(m.free);
  if (kind === 'mtotal') return gb(m.total);
  if (kind === 'mused') return m.total > 0 ? Math.round(((m.total - m.free) / m.total) * 100) : 0;
  throw new FormulaError('rm takes mfree, mtotal or mused');
}

function media(kind: string, ctx: FormulaContext): Value {
  const m = ctx.phone?.media;
  if (kind === 'pct') return m?.len ? Math.round(((m.pos ?? 0) / m.len) * 100) : 0;
  if (kind === 'postext' || kind === 'lentext') return duration((kind === 'postext' ? m?.pos : m?.len) ?? 0);
  return pick(m, kind || 'title', ['mi', 'title', 'artist', 'album', 'app', 'state', 'pos', 'len', 'color']);
}

function notifications(args: Value[], ctx: FormulaContext): Value {
  const n = ctx.phone?.notif ?? { count: 0, items: [] };
  const kind = text(args[0]) || 'count';
  if (kind === 'count') {
    const pkg = text(args[1]);
    return pkg ? n.items.filter((i) => i.pkg === pkg).length : n.count;
  }
  if (!['title', 'text', 'app', 'pkg'].includes(kind)) throw new FormulaError('ni takes count, title, text, app or pkg');
  const item = n.items[Math.round(toNumber(args[1] ?? 0))];
  return item ? item[kind as 'title'] : '';
}

export const LIVE: Record<string, Fn> = {
  /** df(pattern) now; df(pattern, moment) another time, as epoch ms or YYYY-MM-DD HH:mm. */
  df: (args, ctx) => formatDate(args[1] === undefined || args[1] === '' ? ctx.now : new Date(moment(args[1], ctx.now)), text(args[0]) || 'HH:mm'),
  tf: (args, ctx) => { need(args, 1, 'tf'); return timeUntil(moment(args[0], ctx.now), ctx.now.getTime(), text(args[1]).toLowerCase() || 'auto'); },
  bi: (args, ctx) => battery(text(args[0]).toLowerCase(), ctx),
  si: (args, ctx) => system(args, ctx),
  rm: (args, ctx) => memory(text(args[0]).toLowerCase(), ctx),
  nc: (args, ctx) => pick(ctx.phone?.net, text(args[0]) || 'wifi', ['nc', 'wifi', 'type', 'ssid', 'wsig', 'csig', 'air', 'bt']),
  mi: (args, ctx) => media(text(args[0]).toLowerCase(), ctx),
  ni: (args, ctx) => notifications(args, ctx),
  gv: (args, ctx) => { need(args, 1, 'gv'); return ctx.globals?.[text(args[0])] ?? ''; },
};

export const LIVE_HELP = [
  'df(pattern) the date and time, kept current; patterns like HH:mm, h:mm a, EEE d MMM, quote one with commas: df("EEE, d MMM"); df(pattern, 2027-01-31 18:30) another time',
  'tf(moment, d|h|m|s|hm|auto) time until a moment (2027-01-31, 2027-01-31 18:30 or 18:30), negative or "ago" once passed',
  'bi(level|charging|plugged|status|temp|volt|source) battery; temp in degrees C, volt in volts',
  'si(dark|ringer|bright|wpcolor) phone state: dark mode 1 or 0, ringer normal|vibrate|silent, brightness 0-255; si(alarm, pattern) next alarm, si(alarmmin) minutes to it',
  'rm(mfree|mtotal|mused) memory in GB, used as a percent',
  'nc(wifi|type|ssid|wsig|csig|air|bt) network: wifi and air and bt 1 or 0, type wifi|mobile|none, signals 0-4; ssid needs location',
  'mi(title|artist|album|app|state|pos|len|pct|postext|lentext|color) what is playing; state playing|paused|stopped; needs notification access',
  'ni(count) notifications, ni(count, package) for one app, ni(title|text|app|pkg, n) the nth from 0; needs notification access',
  'gv(name) a global value of this design (a switch is 1 or 0); taps toggle:name and set:name=value change it',
];
