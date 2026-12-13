/** Turns one long answer about the person (a summary from another assistant, a bio, a CV) into short facts the assistant can pick from per message. */

export const FACT_CHARS = 500;
export const MAX_PROFILE_CHARS = 60_000;

const clean = (line: string): string => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim();

/** Splits at paragraphs and list lines first, then at sentences, and packs neighbours together up to FACT_CHARS. */
export function splitProfileText(text: string): string[] {
  const pieces: string[] = [];
  for (const block of text.slice(0, MAX_PROFILE_CHARS).split(/\n+/)) {
    const line = clean(block);
    if (!line) continue;
    if (line.length <= FACT_CHARS) { pieces.push(line); continue; }
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      let rest = sentence;
      while (rest.length > FACT_CHARS) {
        const cut = rest.lastIndexOf(' ', FACT_CHARS);
        const at = cut > FACT_CHARS / 2 ? cut : FACT_CHARS;
        pieces.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      if (rest) pieces.push(rest);
    }
  }
  const facts: string[] = [];
  for (const piece of pieces) {
    const last = facts[facts.length - 1];
    // Headings and short lines stay with what follows them so a fact reads on its own.
    if (last && (last.length < 60 || piece.length < 40) && last.length + piece.length + 1 <= FACT_CHARS) facts[facts.length - 1] = `${last} ${piece}`;
    else facts.push(piece);
  }
  const seen = new Set<string>();
  return facts.filter((f) => { const k = f.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}
