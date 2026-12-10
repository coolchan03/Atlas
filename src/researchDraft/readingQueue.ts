/**
 * Reading queue: PDFs or plain text waiting to be read for a project, and the
 * notes made from highlights. Each note keeps the page it came from and checks
 * that its quote actually appears on that page.
 * Pure logic. Text extraction and storage belong to the caller.
 */

export interface ReadingItem {
  id: string;
  projectId: string;
  title: string;
  kind: 'pdf' | 'text';
  status: 'queued' | 'read';
}

export interface ReadingPage {
  /** 1-based page number as printed in the PDF. */
  page: number;
  text: string;
}

export interface Highlight {
  /** Page the quote was taken from. Null for plain text with no pages. */
  page: number | null;
  quote: string;
  comment?: string;
}

export interface ReadingNote {
  id: string;
  projectId: string;
  itemId: string;
  title: string;
  page: number | null;
  quote: string;
  comment: string;
  /** False when the quote is not on the stated page, so the page needs checking. */
  quoteFound: boolean;
}

/** Adds an item to the end of the queue. An item with the same id is not added twice. */
export function enqueueReading(queue: ReadingItem[], item: ReadingItem): ReadingItem[] {
  if (queue.some((q) => q.id === item.id)) return queue;
  return [...queue, { ...item, status: 'queued' }];
}

export function nextQueued(queue: ReadingItem[]): ReadingItem | undefined {
  return queue.find((q) => q.status === 'queued');
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

export function notesFromHighlights(
  item: ReadingItem,
  pages: ReadingPage[],
  highlights: Highlight[],
): ReadingNote[] {
  return highlights
    .filter((h) => h.quote.trim().length > 0)
    .map((h, index) => {
      const pageText = h.page === null ? undefined : pages.find((p) => p.page === h.page)?.text;
      const quoteFound =
        h.page === null
          ? true
          : pageText !== undefined && squash(pageText).includes(squash(h.quote));
      return {
        id: `${item.id}:${index}`,
        projectId: item.projectId,
        itemId: item.id,
        title: item.title,
        page: h.page,
        quote: h.quote.trim(),
        comment: h.comment?.trim() ?? '',
        quoteFound,
      };
    });
}
