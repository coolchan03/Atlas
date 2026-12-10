import type { Chapter } from './chapters';

/**
 * Chapter summaries whose every claim points to a page. The text is read by page: "(p. N)" markers start each page.
 * A sentence takes the page of the marker before it, and a sentence before any marker has no page, so it is never a claim.
 * A chapter without a known page range yields no summary rather than unanchored claims.
 */
export interface SummaryClaim { text: string; page: number }

const MARKER = /^\(p\. (\d+)\)$/;
const MIN_CLAIM_CHARS = 20;

export function pagedSentences(text: string): SummaryClaim[] {
  const claims: SummaryClaim[] = [];
  let page: number | undefined;
  for (const part of text.split(/(\(p\. \d+\))/)) {
    const marker = MARKER.exec(part);
    if (marker) { page = Number(marker[1]); continue; }
    if (page === undefined) continue;
    for (const sentence of part.split(/(?<=[.!?])\s+/)) {
      const claim = sentence.replace(/\s+/g, ' ').trim();
      if (claim.length >= MIN_CLAIM_CHARS) claims.push({ text: claim, page });
    }
  }
  return claims;
}

export function chapterSummary(text: string, chapter: Chapter, max = 5): SummaryClaim[] {
  const { firstPage, lastPage } = chapter;
  if (firstPage === undefined || lastPage === undefined) return [];
  return pagedSentences(text).filter(c => c.page >= firstPage && c.page <= lastPage).slice(0, max);
}
