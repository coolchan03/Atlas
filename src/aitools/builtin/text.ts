/** Text measuring and cleaning by code. Regular expressions go through the same guard as the sandbox (no patterns that can run for ever, no huge texts). */
import { DEFAULT_LIMITS, makeRegExp } from '../../sandbox/safety';

export function countText(text: string): { characters: number; words: number; lines: number; sentences: number } {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return { characters: text.length, words, lines: text ? text.split(/\r?\n/).length : 0, sentences: (text.match(/[^\s.!?][.!?]+(?=\s|$)/g) ?? []).length };
}

/** Every match of a pattern in a text (up to 1,000), or its first capture group when it has one. */
export function extractMatches(args: { text: string; pattern: string; flags?: string }): string[] {
  if (args.text.length > DEFAULT_LIMITS.maxRegexInput) throw new Error(`The text is longer than ${DEFAULT_LIMITS.maxRegexInput} characters: split it first.`);
  let re: RegExp;
  try { re = makeRegExp(args.pattern, `${(args.flags ?? '').replace(/[gy]/g, '')}g`); } catch (e) { throw new Error((e as Error).message); }
  const out: string[] = [];
  for (const m of args.text.matchAll(re)) { out.push(m[1] ?? m[0]); if (out.length >= 1000) break; }
  return out;
}

export const slugify = (text: string): string => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const titleCase = (text: string): string => text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
export const dedupeLines = (text: string): string => [...new Set(text.split(/\r?\n/))].join('\n');
export const sortLines = (text: string): string => text.split(/\r?\n/).sort((a, b) => a.localeCompare(b)).join('\n');
