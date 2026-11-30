/**
 * Finds the spoken fillers ("um", "uh", "you know") and stuttered repeats in a word-by-word transcript and turns them into time ranges to
 * cut. Pure code over words with times. Ranges are kept inside the gap between the neighbouring words so no real word is clipped.
 */
import type { Range } from './dsp';

export interface TimedWord { start: number; end: number; text: string }
export interface Filler { start: number; end: number; text: string; kind: 'hesitation' | 'phrase' | 'repeat' }

const HESITATIONS: Record<string, string[]> = {
  en: ['um', 'uh', 'er', 'erm', 'ah', 'hmm', 'mm', 'umm', 'uhh', 'uhm', 'eh'],
  es: ['eh', 'em', 'mm', 'ehh', 'umm'], // not 'este': it is also a real word ("this")
  fr: ['euh', 'heu', 'hum', 'bah', 'ben'],
  de: ['äh', 'ähm', 'öh', 'hm', 'ehm'],
  pt: ['hum', 'ahn', 'hã', 'né'], // not 'é': it is also a real word ("is")
  it: ['ehm', 'eh', 'mmm', 'ehh'],
};
const PHRASES: Record<string, string[]> = { en: ['you know', 'i mean', 'sort of', 'kind of'], es: ['o sea', '¿sabes?'], fr: ['tu vois', 'en fait'], de: ['sozusagen', 'quasi'] };

const norm = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
/** Words that are only a hesitation sound, whatever the language list says: a stretched "ummm" or "uhhh". */
const stretched = (w: string): boolean => /^(u+h*m+|u+h+|e+r+m*|a+h+|h+m+|m+)$/.test(w) && w.length <= 8;

export interface FillerOptions { language?: string; phrases: boolean; repeats: boolean }

export function findFillers(words: TimedWord[], o: FillerOptions): Filler[] {
  const lang = (o.language ?? 'en').slice(0, 2).toLowerCase();
  const hesitations = new Set(HESITATIONS[lang] ?? HESITATIONS.en);
  const phrases = (PHRASES[lang] ?? []).map((p) => p.split(' '));
  const found: Filler[] = [];
  const ws = words.map((w) => ({ ...w, key: norm(w.text) }));
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (!w.key) continue;
    if (hesitations.has(w.key) || stretched(w.key)) { found.push({ start: w.start, end: w.end, text: w.text, kind: 'hesitation' }); continue; }
    if (o.phrases) {
      const hit = phrases.find((p) => p.every((x, j) => ws[i + j]?.key === norm(x)));
      if (hit) { const last = ws[i + hit.length - 1]; found.push({ start: w.start, end: last.end, text: hit.join(' '), kind: 'phrase' }); i += hit.length - 1; continue; }
    }
    // A word said twice in a row ("I I think") loses the first.
    if (o.repeats && i + 1 < ws.length && ws[i + 1].key === w.key && w.key.length > 0 && ws[i + 1].start - w.end < 0.6) found.push({ start: w.start, end: w.end, text: w.text, kind: 'repeat' });
  }
  return found;
}

/** The ranges to cut: each filler widened a little into the quiet around it, but never past the middle of the gap to the next word. */
export function fillerRanges(words: TimedWord[], fillers: Filler[], padSec = 0.04): Range[] {
  return fillers.map((f) => {
    const before = words.filter((w) => w.end <= f.start + 1e-6).pop();
    const after = words.find((w) => w.start >= f.end - 1e-6);
    const lo = before ? (before.end + f.start) / 2 : 0;
    const hi = after ? (f.end + after.start) / 2 : f.end + padSec;
    return { start: Math.max(lo, f.start - padSec), end: Math.min(hi, f.end + padSec) };
  }).filter((r) => r.end > r.start);
}

/** Whether the transcript really is word by word (so the times can be trusted for cutting): most entries are a single word. */
export const looksWordLevel = (words: TimedWord[]): boolean => words.length >= 3 && words.filter((w) => w.text.trim().split(/\s+/).length === 1).length / words.length > 0.8;
