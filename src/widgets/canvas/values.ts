/** The values widget formulas work with, everything a formula can read, and how values turn into numbers and text. */
import type { CanvasData } from './canvasData';

export type Value = number | string;

/** What the phone reads at each redraw, and the app keeps a copy of for the preview (see AtlasCanvasLive.kt). */
export interface PhoneNow {
  sys?: { dark?: number; ringer?: string; bright?: number; alarm?: number; wpcolor?: string };
  mem?: { free: number; total: number };
  net?: { wifi?: number; type?: string; ssid?: string; wsig?: number; csig?: number; air?: number; bt?: number };
  media?: { title?: string; artist?: string; album?: string; app?: string; state?: string; pos?: number; len?: number; color?: string };
  notif?: { count: number; items: Array<{ app: string; pkg: string; title: string; text: string }> };
}

/** Everything a formula can read, gathered once per refresh so working a formula out never waits. */
export interface FormulaContext {
  now: Date;
  battery: { level: number; charging: boolean; temp?: number; volt?: number; source?: string };
  storage: { freeGb: number; totalGb: number };
  /** Lines of each data source, or why it may not be read. */
  sources: Record<string, string[] | { blocked: string }>;
  phone?: PhoneNow;
  /** The design's global values (switches, lists, text), as the widget has them now. */
  globals?: Record<string, string>;
  /** Inside a series: which copy this is, from 0, and how many there are. */
  series?: { index: number; count: number };
  /** Weather, sun and moon, calendar and web pages, read before the formulas are worked out. */
  data?: CanvasData;
}

export class FormulaError extends Error {}

export function fmtNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 100) / 100);
}

export function toNumber(v: Value): number {
  if (typeof v === 'number') return v;
  if (v.trim() === '') return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new FormulaError(`"${v}" is not a number`);
  return n;
}

export const toText = (v: Value): string => (typeof v === 'number' ? fmtNumber(v) : v);

export function truthy(v: Value): boolean {
  return typeof v === 'number' ? v !== 0 : v !== '' && v !== '0' && v.toLowerCase() !== 'false';
}

export const numeric = (v: Value): boolean => typeof v === 'number' || (v.trim() !== '' && Number.isFinite(Number(v)));

/** up, low, or cap (the first letter of each word). */
export function changeCase(s: string, mode: string): string {
  if (mode === 'up') return s.toUpperCase();
  if (mode === 'low') return s.toLowerCase();
  return s.replace(/(^|\s)(\S)/g, (_m, a: string, c: string) => a + c.toUpperCase());
}
