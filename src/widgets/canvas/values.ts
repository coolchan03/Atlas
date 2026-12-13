/** The values widget formulas work with, and how they turn into numbers and text. Shared by the parser and its functions. */

/** A value the phone fills in when it redraws (the time, the battery), with what it is now for sums and the preview. */
export interface Live { live: string; snap: number | string }
export type Value = number | string | Live;

/** Everything a formula can read, gathered once per refresh so working a formula out never waits. */
export interface FormulaContext {
  now: Date;
  battery: { level: number; charging: boolean };
  storage: { freeGb: number; totalGb: number };
  /** Lines of each data source, or why it may not be read. */
  sources: Record<string, string[] | { blocked: string }>;
}

export class FormulaError extends Error {}

export const isLive = (v: Value): v is Live => typeof v === 'object';
export const snapOf = (v: Value): number | string => (isLive(v) ? v.snap : v);

export function fmtNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 100) / 100);
}

export function toNumber(v: Value): number {
  const s = snapOf(v);
  if (typeof s === 'number') return s;
  if (s.trim() === '') return 0;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new FormulaError(`"${s}" is not a number`);
  return n;
}

export function toText(v: Value): string {
  if (isLive(v)) return v.live;
  return typeof v === 'number' ? fmtNumber(v) : v;
}

export function truthy(v: Value): boolean {
  const s = snapOf(v);
  return typeof s === 'number' ? s !== 0 : s !== '' && s !== '0' && s.toLowerCase() !== 'false';
}

export const numeric = (v: Value): boolean => {
  const s = snapOf(v);
  return typeof s === 'number' || (s.trim() !== '' && Number.isFinite(Number(s)));
};

/** The marker the phone replaces when it draws: \u0001kind:argument|modifier\u0002. */
export function liveMarker(kind: 'df' | 'bi', arg: string, mods: string[] = []): string {
  const clean = arg.replace(/[\u0001\u0002|]/g, '');
  return `\u0001${kind}:${clean}${mods.map((m) => `|${m}`).join('')}\u0002`;
}

const MARKER_SPLIT = /(\u0001[^\u0002]*\u0002)/;

/** Changes the letter case of text, written parts now and live parts when the phone draws them. */
export function withCase(v: Value, mode: 'up' | 'low' | 'cap'): Value {
  const change = (s: string): string => (mode === 'up' ? s.toUpperCase() : mode === 'low' ? s.toLowerCase() : s.replace(/\b\p{L}/gu, (c) => c.toUpperCase()));
  const mark = (m: string): string => `${m.slice(0, -1)}|${mode}\u0002`;
  if (isLive(v)) return { live: mark(v.live), snap: change(String(v.snap)) };
  return toText(v).split(MARKER_SPLIT).map((part) => (part.startsWith('\u0001') ? mark(part) : change(part))).join('');
}
