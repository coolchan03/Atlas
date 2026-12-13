/**
 * Turns a long answer about the person into a short list of facts with the on-device model, so the profile is summarised and not
 * just cut at every sentence. The model reads the text in pieces (a phone model has a small window) and writes one fact per line;
 * the lines are cleaned, checked against the original and de-duplicated. When the model is busy or writes nothing usable, the
 * caller falls back to splitProfileText.
 */
import { FACT_CHARS, MAX_PROFILE_CHARS, splitProfileText } from './profileImport';

export const PIECE_CHARS = 3500;
const MAX_FACT_WORDS = 40;

/** The text cut into pieces at paragraph breaks, each no longer than PIECE_CHARS. */
export function profilePieces(text: string): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const para of text.slice(0, MAX_PROFILE_CHARS).split(/\n{1,}/)) {
    const line = para.trim();
    if (!line) continue;
    if (current && current.length + line.length + 1 > PIECE_CHARS) { pieces.push(current); current = ''; }
    // One very long paragraph is cut at sentence ends so no piece goes past the window.
    if (line.length > PIECE_CHARS) { for (const s of splitProfileText(line)) { if (current && current.length + s.length + 1 > PIECE_CHARS) { pieces.push(current); current = ''; } current = current ? `${current} ${s}` : s; } continue; }
    current = current ? `${current}\n${line}` : line;
  }
  if (current) pieces.push(current);
  return pieces;
}

export function summaryPrompt(piece: string): string {
  return [
    'Below is text a person wrote or pasted about themselves. Write the lasting facts about them as a list.',
    'Rules: one fact per line, each under 30 words, no numbering. Keep names, dates, numbers, places and exact wording of preferences.',
    'Leave out repeats, advice and anything that is not a fact about the person. Write only the list.',
    '',
    piece,
  ].join('\n');
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Lines of a model reply that look like facts: not empty, not chatter, and not longer than a fact should be. */
export function parseSummary(reply: string): string[] {
  return reply.split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 8 && l.length <= FACT_CHARS && l.split(' ').length <= MAX_FACT_WORDS)
    .filter((l) => !/^(here (is|are)|sure|okay|certainly|the following|facts?:?$)/i.test(l));
}

/** Facts the model wrote that share no content with the source, which means it made them up. */
export function supportedBy(source: string, fact: string): boolean {
  const have = new Set(norm(source).split(' '));
  const words = norm(fact).split(' ').filter((w) => w.length > 3);
  if (words.length === 0) return true;
  const hits = words.filter((w) => have.has(w)).length;
  return hits / words.length >= 0.5;
}

export type Complete = (prompt: string) => Promise<string>;

/** The summarised facts, or null when the model gave nothing usable (the caller then splits the text instead). */
export async function summariseProfile(text: string, complete: Complete, onProgress?: (done: number, total: number) => void): Promise<string[] | null> {
  const pieces = profilePieces(text);
  const facts: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < pieces.length; i++) {
    onProgress?.(i, pieces.length);
    const reply = await complete(summaryPrompt(pieces[i]));
    for (const fact of parseSummary(reply)) {
      const key = norm(fact);
      if (!key || seen.has(key) || !supportedBy(pieces[i], fact)) continue;
      seen.add(key); facts.push(fact);
    }
  }
  onProgress?.(pieces.length, pieces.length);
  return facts.length ? facts : null;
}
