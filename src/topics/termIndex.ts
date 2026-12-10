/**
 * The terms a textbook defines, marks in bold or italics, or lists in a glossary, each with the pages it appears on. A page is kept only
 * when the term is on it. The text is read by page ("(p. N)" markers, as the page reader gives it), so every term points at real pages.
 * Pure, so it is tested without a device.
 */

export type TermKind = 'defined' | 'marked' | 'glossary';
export interface TermEntry { term: string; kind: TermKind; pages: number[] }
export interface PageText { page: number; text: string }

/** A book with more terms than this keeps the first ones it finds: a glossary is listed first, and the rest are rare. */
const MAX_TERMS = 300;
const GLOSSARY_LINES = 60;
const NAME = '[A-Za-z][A-Za-z\\- ]{2,39}';

/** The text of each page of a page-read text (a page split over several chunks is joined). */
export function splitPages(text: string): PageText[] {
  const marks = [...text.matchAll(/\(p\. (\d+)\)/g)];
  const byPage = new Map<number, string>();
  marks.forEach((m, i) => {
    const page = Number(m[1]);
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? text.length) : text.length;
    byPage.set(page, `${byPage.get(page) ?? ''} ${text.slice(start, end)}`);
  });
  return [...byPage].map(([page, t]) => ({ page, text: t }));
}

const clean = (t: string): string => t.replace(/\s+/g, ' ').trim();

/** Glossary lines are "Term: meaning", "Term - meaning" or "Term – meaning", after a line that says "Glossary" or "Key terms". */
function glossaryTerms(lines: string[]): string[] {
  const out: string[] = [];
  lines.forEach((line, i) => {
    if (!/^\s*(?:glossary|key terms?)\s*$/i.test(line)) return;
    for (const next of lines.slice(i + 1, i + 1 + GLOSSARY_LINES)) {
      const m = new RegExp(`^\\s*(${NAME}?)\\s*(?::|–|—| - )\\s+\\S`).exec(next);
      if (m) out.push(clean(m[1]));
    }
  });
  return out;
}

/** Every term the text defines, marks or lists, in that order, without repeats (case is ignored). */
export function extractTerms(text: string): Array<{ term: string; kind: TermKind }> {
  const defined = [...text.matchAll(new RegExp(`["“](${NAME})["”]\\s+(?:means|is defined as|refers to)\\b`, 'g'))].map((m) => ({ term: clean(m[1]), kind: 'defined' as const }));
  const marked = [...text.matchAll(/\*\*([^*\n]{3,40})\*\*|\*([^*\n]{3,40})\*/g)].map((m) => ({ term: clean(m[1] ?? m[2]), kind: 'marked' as const }));
  const glossary = glossaryTerms(text.replace(/\r/g, '').split('\n')).map((term) => ({ term, kind: 'glossary' as const }));
  const seen = new Set<string>();
  const out: Array<{ term: string; kind: TermKind }> = [];
  for (const t of [...defined, ...marked, ...glossary]) {
    const key = t.term.toLowerCase();
    if (t.term.length < 3 || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.slice(0, MAX_TERMS);
}

const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The pages a term appears on, as whole words and ignoring case. */
export function termPages(pages: PageText[], term: string): number[] {
  const re = new RegExp(`\\b${escapeRe(term)}\\b`, 'i');
  return pages.filter((p) => re.test(p.text)).map((p) => p.page).sort((a, b) => a - b);
}

/** The index of one book: each term that is on at least one page, with those pages. */
export function buildTermIndex(text: string): TermEntry[] {
  const pages = splitPages(text);
  const out: TermEntry[] = [];
  for (const { term, kind } of extractTerms(text)) {
    const found = termPages(pages, term);
    if (found.length) out.push({ term, kind, pages: found });
  }
  return out;
}

/** The defined terms (with their book and pages) that a question's text mentions, as whole words and ignoring case. */
export function definedTermsIn(text: string, entries: Array<TermEntry & { doc: string }>): Array<TermEntry & { doc: string }> {
  return entries.filter((e) => e.kind === 'defined' && new RegExp(`\\b${escapeRe(e.term)}\\b`, 'i').test(text));
}
