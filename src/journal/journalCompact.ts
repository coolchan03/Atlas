/**
 * Compacts journal entries for the model. Pure: no storage or model calls.
 * Each entry keeps its first sentences (up to a fixed length) and the lines that mention a tracked term,
 * so the model sees the gist and the signals it was asked to follow, not the whole diary.
 */

const SUMMARY_CHARS = 280;
const SENTENCE_END = /(?<=[.!?])\s+/;

/** The first sentences of the text, cut at a sentence end when possible and at SUMMARY_CHARS otherwise. */
export function summarizeEntry(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= SUMMARY_CHARS) return flat;
  let out = '';
  for (const sentence of flat.split(SENTENCE_END)) {
    if (out && `${out} ${sentence}`.length > SUMMARY_CHARS) break;
    out = out ? `${out} ${sentence}` : sentence;
  }
  return out.length > SUMMARY_CHARS ? `${out.slice(0, SUMMARY_CHARS - 1)}…` : out;
}

/** Counts how many entries mention each tracked term, case-insensitively. Terms with no mentions are left out. */
export function countTracked(texts: string[], terms: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const term of terms) {
    const needle = term.trim().toLowerCase();
    if (!needle) continue;
    const n = texts.filter(t => t.toLowerCase().includes(needle)).length;
    if (n > 0) counts[term] = n;
  }
  return counts;
}

/** The lines of a text that mention a tracked term, capped so one long entry cannot dominate. */
export function trackedLines(text: string, terms: string[], maxLines = 2): string[] {
  const needles = terms.map(t => t.trim().toLowerCase()).filter(Boolean);
  return text.split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && needles.some(n => l.toLowerCase().includes(n)))
    .slice(0, maxLines)
    .map(l => (l.length > SUMMARY_CHARS ? `${l.slice(0, SUMMARY_CHARS - 1)}…` : l));
}
