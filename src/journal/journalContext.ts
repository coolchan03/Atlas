import { countTracked, trackedLines } from './journalCompact';

/** The part of a stored entry the model may read. */
export interface ContextEntry { date: string; summary: string; text: string }

/**
 * Builds the journal note for the system prompt. Pure. Newest days come first, and the note stops at maxChars.
 * It gives the tracked-term counts over the whole journal, then the newest day summaries, then the lines that mention a tracked term.
 * Returns an empty string when there is nothing to say.
 */
export function buildJournalContext(entries: ContextEntry[], tracked: string[], maxChars: number): string {
  if (entries.length === 0 || maxChars <= 0) return '';
  const counts = countTracked(entries.map(e => e.text), tracked);
  const head = ['Journal (the user imported it; use it only when relevant, and never quote it at length).'];
  const countLine = Object.entries(counts).map(([term, n]) => `${term}: ${n} of ${entries.length} days`);
  if (countLine.length) head.push(`Tracked: ${countLine.join('; ')}.`);
  const lines = [...head];
  let size = lines.join('\n').length;
  for (const e of [...entries].reverse()) {
    const signals = trackedLines(e.text, tracked);
    const row = `${e.date || 'undated'}: ${e.summary}${signals.length ? ` [${signals.join(' | ')}]` : ''}`;
    if (size + row.length + 1 > maxChars) break;
    lines.push(row);
    size += row.length + 1;
  }
  return lines.length > head.length ? lines.join('\n') : '';
}
