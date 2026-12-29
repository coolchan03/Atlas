/** Reading what the person typed. Every problem is a plain sentence that says which line to fix. */
import { compileCalc, readNumber } from '../workflows/calc';
import type { Values } from './types';

export const MAX_LINES = 5000;

export function lines(values: Values, id: string, min = 1): string[] {
  const out = (values[id] ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (out.length < min) throw new Error(`Enter at least ${min} line${min === 1 ? '' : 's'} for ${id}.`);
  if (out.length > MAX_LINES) throw new Error(`${id} has more than ${MAX_LINES} lines.`);
  return out;
}

/** Lines split at "|". */
export const rows = (values: Values, id: string, min = 1): string[][] => lines(values, id, min).map((l) => l.split('|').map((c) => c.trim()));

export function num(text: string | undefined, what: string, range: { min?: number; max?: number } = {}): number {
  const n = readNumber(text ?? '');
  if (n === null) throw new Error(`${what} must be a number (got "${(text ?? '').trim() || 'nothing'}").`);
  if (range.min !== undefined && n < range.min) throw new Error(`${what} must be at least ${range.min}.`);
  if (range.max !== undefined && n > range.max) throw new Error(`${what} must be at most ${range.max}.`);
  return n;
}

export const optionalNum = (text: string | undefined, what: string, fallback: number): number => ((text ?? '').trim() ? num(text, what) : fallback);

/** A list of numbers separated by commas, spaces or new lines. */
export function series(values: Values, id: string, min = 2): number[] {
  const parts = (values[id] ?? '').split(/[\s,;]+/).filter(Boolean);
  if (parts.length < min) throw new Error(`Enter at least ${min} numbers for ${id}.`);
  if (parts.length > 50000) throw new Error(`${id} has too many numbers.`);
  return parts.map((p, i) => num(p, `Number ${i + 1} of ${id}`));
}

/** A formula such as {units} * ({price} - {cost}); names are matched without regard to case. */
export function formula(source: string | undefined): { names: string[]; evaluate: (vars: Record<string, number>) => number } {
  if (!(source ?? '').trim()) throw new Error('Enter a formula, with names in braces such as {units} * {price}.');
  const calc = compileCalc(source!.trim());
  if (!calc.ok) throw new Error(`The formula is not valid: ${calc.error}`);
  return calc;
}

/** Four decimals at most, with no trailing zeros. */
export const show = (n: number): string => (Number.isFinite(n) ? String(Number(n.toFixed(4))) : 'not defined');
export const pct = (share: number): string => `${show(Number((share * 100).toFixed(2)))}%`;
