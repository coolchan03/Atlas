/**
 * Stale index check: when a book file changes, the terms that point to a changed page must be looked at again. This finds the pages
 * whose text differs between the old and new read (a page present on only one side counts as changed), and the index entries that
 * cite any of them. Pure: the caller rebuilds the index for the flagged terms. Uses the page text the term index is built from.
 */
import { fingerprint } from '../utils/fingerprint';
import type { PageText, TermEntry } from './termIndex';

/** Pages whose text differs between two reads of a book, or that exist in only one of them. Sorted. */
export function changedPages(before: PageText[], after: PageText[]): number[] {
  const old = new Map(before.map((p) => [p.page, fingerprint(p.text)]));
  const now = new Map(after.map((p) => [p.page, fingerprint(p.text)]));
  const pages = new Set<number>([...old.keys(), ...now.keys()]);
  return [...pages].filter((page) => old.get(page) !== now.get(page)).sort((a, b) => a - b);
}

/** Index entries that cite at least one changed page. Entries are returned as given, in their order. */
export function staleTerms(entries: TermEntry[], changed: number[]): TermEntry[] {
  const hit = new Set(changed);
  return entries.filter((e) => e.pages.some((p) => hit.has(p)));
}
