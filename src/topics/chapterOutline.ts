/**
 * A slide-ready outline for each chapter of a textbook: one section slide per chapter, built from the chapter data findChapters already
 * produced (number, title, subject, lead, page range). Text only, so the same outline can feed the PPTX or PDF export later. Pure.
 */
import type { PresentationSlide } from '../services/presentationTemplates';
import type { Chapter } from './chapters';

export interface ChapterOutlineEntry { chapter: number; slide: PresentationSlide }

/** The first sentence of the chapter's opening lines, trimmed to a single short line for a slide. */
const firstSentence = (lead: string | undefined): string => {
  const text = (lead ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const end = text.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? text.slice(0, end + 1) : text;
  return sentence.length > 140 ? `${sentence.slice(0, 137).trimEnd()}...` : sentence;
};

/** The page range as text, when the chapter's pages are known. */
const pagesOf = (c: Chapter): string => {
  if (c.firstPage === undefined) return '';
  return c.lastPage !== undefined && c.lastPage !== c.firstPage ? `Pages ${c.firstPage} to ${c.lastPage}` : `Page ${c.firstPage}`;
};

export function chapterOutline(chapters: Chapter[]): ChapterOutlineEntry[] {
  return chapters.map((c) => {
    const bullets = [firstSentence(c.lead), pagesOf(c)].filter((line) => line.length > 0);
    return {
      chapter: c.number,
      slide: {
        layout: 'section',
        title: c.title ? `Chapter ${c.number}: ${c.title}` : `Chapter ${c.number}`,
        subtitle: c.subject ?? '',
        bullets,
      },
    };
  });
}
