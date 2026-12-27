/** The values widget formulas work with, everything a formula can read, and how values turn into numbers and text. */

export type { FormulaContext, PhoneNow } from './canvasTypes';

export type Value = number | string;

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
