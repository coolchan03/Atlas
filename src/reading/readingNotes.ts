/**
 * Reading queue notes with page numbers. A model reads each page of a PDF and proposes notes as {page, quote, note}. This keeps only
 * the notes whose quote is really on that page, so a note cannot cite a page it did not come from. The page text comes from
 * splitPages, which reads the "(p. N)" markers of the page reader. Quotes are compared ignoring case, straight or curly quotes,
 * and spacing. Quotes shorter than 12 characters are refused as too weak to find a passage. Pure.
 */
import { splitPages } from '../topics/termIndex';

export interface NoteCandidate { page: number; quote: string; note: string }

export interface VerifiedNote extends NoteCandidate {}

const MIN_QUOTE = 12;

/** Case, quote marks and runs of spaces are ignored, so a quote matches the page as printed. */
export function looseText(s: string): string {
  return s.toLowerCase().replace(/[‘’“”]/g, "'").replace(/["]/g, "'").replace(/\s+/g, ' ').trim();
}

export function verifyNotes(pagedText: string, candidates: NoteCandidate[]): { kept: VerifiedNote[]; dropped: NoteCandidate[] } {
  const pages = new Map(splitPages(pagedText).map((p) => [p.page, looseText(p.text)]));
  const kept: VerifiedNote[] = [];
  const dropped: NoteCandidate[] = [];
  for (const c of candidates) {
    const quote = looseText(c.quote);
    const onPage = pages.get(c.page);
    const ok = quote.length >= MIN_QUOTE && c.note.trim().length > 0 && !!onPage && onPage.includes(quote);
    (ok ? kept : dropped).push(c);
  }
  return { kept, dropped };
}
