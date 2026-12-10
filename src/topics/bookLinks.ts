/**
 * Links between a learner's books: a term that two or more books define, mark or list, and a chapter whose title is the same subject in
 * two or more books, each with the pages it is on in every book. Terms and titles are matched ignoring case and punctuation. Pure, so it
 * is tested without a device.
 */
import type { TermEntry } from './termIndex';

export interface LinkChapter { title: string; firstPage?: number; lastPage?: number }
export interface LinkSource { doc: string; terms: TermEntry[]; chapters?: LinkChapter[] }
export interface BookLink { kind: 'term' | 'chapter'; label: string; books: Array<{ doc: string; pages: number[] }> }

const keyOf = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const range = (first?: number, last?: number): number[] => (first === undefined ? [] : Array.from({ length: (last ?? first) - first + 1 }, (_, i) => first + i));

/** Every book that shares one term or chapter, in the order the books were given. */
export function linkBooks(sources: LinkSource[]): BookLink[] {
  const groups = new Map<string, BookLink>();
  const add = (item: { kind: BookLink['kind']; label: string; doc: string; pages: number[] }): void => {
    const key = `${item.kind}:${keyOf(item.label)}`;
    if (!keyOf(item.label)) return;
    const link = groups.get(key) ?? { kind: item.kind, label: item.label, books: [] };
    const book = link.books.find((b) => b.doc === item.doc);
    if (book) book.pages = [...new Set([...book.pages, ...item.pages])].sort((a, b) => a - b);
    else link.books.push({ doc: item.doc, pages: item.pages });
    groups.set(key, link);
  };
  for (const source of sources) {
    for (const t of source.terms) add({ kind: 'term', label: t.term, doc: source.doc, pages: t.pages });
    for (const c of source.chapters ?? []) add({ kind: 'chapter', label: c.title, doc: source.doc, pages: range(c.firstPage, c.lastPage) });
  }
  return [...groups.values()].filter((l) => l.books.length >= 2);
}

/** The other books (by name) that define, mark or list the same term as `doc` does, given every book's term index. */
export function alsoIn(doc: string, term: string, entries: Array<TermEntry & { doc: string }>): string[] {
  const sources: LinkSource[] = [...new Set(entries.map((e) => e.doc))].map((d) => ({ doc: d, terms: entries.filter((e) => e.doc === d) }));
  return linkBooks(sources).find((l) => l.kind === 'term' && keyOf(l.label) === keyOf(term))?.books.map((b) => b.doc).filter((d) => d !== doc) ?? [];
}
