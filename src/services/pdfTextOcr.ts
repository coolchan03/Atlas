/**
 * Bounded scanned-PDF reading: native page batches, on-device OCR for sparse or scanned pages, a next-page cursor
 * and cancellation. Kept apart from DocumentService so the service file stays small and the batch loop is easy to test.
 */
import RNFS from 'react-native-fs';
import { logIgnored } from '../utils/logIgnored';
import { pdfExtractPages, pdfPageCount, pdfRenderPage } from './pdfExtractor';
import { readPictureText } from './textReader';
import { piecesToText } from '../accounting/bankStatements/ocrLayout';

/** Error used when a document read is stopped on request. */
export function cancelledError(): Error {
  const error = new Error('Reading was cancelled.');
  error.name = 'AbortError';
  return error;
}

export function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw cancelledError();
}

const OCR_PAGE_BATCH = 4;
const PDF_SPARSE_PAGE_CHARS = 60;
const PDF_SECTION_SEPARATOR = '\n\n';
const EMPTY_PDF_PAGE_NOTE = '[No selectable text or readable on-device OCR text on this page]';

export interface PdfPageBatchOptions {
  /** Largest text returned for this batch. */
  maxChars: number;
  /** Pages fetched from the native reader in one call (bounded, default 4). */
  batchSize?: number;
  /** Most pages to read in this call. */
  maxPages?: number;
  /** Keep a placeholder section for pages with no readable text. */
  includeEmpty?: boolean;
  signal?: AbortSignal;
}

export interface PdfPageBatchResult {
  text: string;
  /** Number of pages advanced from startPage. */
  pagesRead: number;
  /** Zero-based index of the next page to read, or null when every page was covered. */
  nextPage: number | null;
  totalPages: number;
  usedOcr: boolean;
  truncated: boolean;
}

interface OcrPageOptions {
  selectableText: string;
  signal?: AbortSignal;
}

/** Read a scanned PDF page with the device OCR after selectable text extraction comes up empty. */
export async function pdfPageTextWithOcr(path: string, index: number, options: OcrPageOptions): Promise<{ text: string; source: 'selectable text' | 'on-device OCR' }> {
  const { selectableText, signal } = options;
  throwIfCancelled(signal);
  if (selectableText.replace(/\s/g, '').length >= PDF_SPARSE_PAGE_CHARS) return { text: selectableText, source: 'selectable text' };
  let image: string | undefined;
  try {
    image = await pdfRenderPage(path, index, 2000);
    throwIfCancelled(signal);
    const pieces = await readPictureText(image);
    throwIfCancelled(signal);
    const ocrText = piecesToText(pieces ?? []);
    return ocrText.replace(/\s/g, '').length >= 20
      ? { text: ocrText, source: 'on-device OCR' }
      : { text: selectableText, source: 'selectable text' };
  } catch (error) {
    if (signal?.aborted) throw cancelledError();
    logIgnored('documentService PDF OCR')(error);
    return { text: selectableText, source: 'selectable text' };
  } finally {
    if (image) await RNFS.unlink(image.replace(/^file:\/\//, '')).catch(() => undefined);
  }
}

interface PdfReadState {
  sections: string[];
  chars: number;
  usedOcr: boolean;
  truncated: boolean;
  nextPage: number | null;
  stop: boolean;
}

interface PdfBatchRead {
  path: string;
  cursor: number;
  count: number;
  nativeTexts: string[];
  maxChars: number;
  includeEmpty: boolean;
  signal: AbortSignal | undefined;
  state: PdfReadState;
}

function pdfPageSection(pageIndex: number, text: string, source: 'selectable text' | 'on-device OCR'): string {
  const body = text.trim() ? text : EMPTY_PDF_PAGE_NOTE;
  return `### Page ${pageIndex + 1}${source === 'on-device OCR' ? ' (on-device OCR)' : ''}\n${body}`;
}

/** Adds one native batch's pages to the output until the budget is reached, then records where to continue. */
async function readPdfBatchInto(input: PdfBatchRead): Promise<void> {
  const { path, cursor, count, nativeTexts, maxChars, includeEmpty, signal, state } = input;
  for (let offset = 0; offset < count; offset += 1) {
    if (state.chars >= maxChars) { state.stop = true; return; }
    const pageIndex = cursor + offset;
    const page = await pdfPageTextWithOcr(path, pageIndex, { selectableText: nativeTexts[offset] ?? '', signal });
    if (page.source === 'on-device OCR') state.usedOcr = true;
    if (!page.text.trim() && !includeEmpty) {
      state.nextPage = pageIndex + 1;
      continue;
    }
    const section = pdfPageSection(pageIndex, page.text, page.source);
    const separator = state.sections.length ? PDF_SECTION_SEPARATOR.length : 0;
    if (state.chars + separator + section.length > maxChars) {
      if (!state.sections.length) {
        state.sections.push(section.slice(0, maxChars));
        state.chars = maxChars;
        state.nextPage = pageIndex + 1;
      } else {
        state.nextPage = pageIndex;
      }
      state.truncated = true;
      state.stop = true;
      return;
    }
    state.sections.push(section);
    state.chars += separator + section.length;
    state.nextPage = pageIndex + 1;
  }
}

/**
 * Reads a bounded page batch from startPage, using on-device OCR for sparse or scanned pages, and returns the
 * next-page cursor. It stops once the output budget is reached, so a long scanned PDF never scans every page for one
 * attachment preview. A cancellation signal stops cleanly between pages.
 */
export async function extractPdfPagesWithOcr(path: string, startPage: number, options: PdfPageBatchOptions): Promise<PdfPageBatchResult> {
  const signal = options.signal;
  throwIfCancelled(signal);
  const totalPages = await pdfPageCount(path);
  if (!Number.isFinite(totalPages) || totalPages <= 0) {
    return { text: '', pagesRead: 0, nextPage: null, totalPages: Math.max(0, Math.floor(totalPages) || 0), usedOcr: false, truncated: false };
  }
  const first = Math.max(0, Math.floor(startPage) || 0);
  if (first >= totalPages) return { text: '', pagesRead: 0, nextPage: null, totalPages, usedOcr: false, truncated: false };
  const batchSize = Math.max(1, Math.min(8, Math.floor(options.batchSize ?? OCR_PAGE_BATCH)));
  const pageLimit = first + (options.maxPages === undefined ? totalPages - first : Math.max(1, Math.floor(options.maxPages)));
  const maxChars = Math.max(1, Math.floor(options.maxChars));
  const state: PdfReadState = { sections: [], chars: 0, usedOcr: false, truncated: false, nextPage: first, stop: false };
  let cursor = first;
  while (cursor < totalPages && cursor < pageLimit && !state.stop) {
    throwIfCancelled(signal);
    if (state.chars >= maxChars) break;
    const count = Math.min(batchSize, totalPages - cursor, pageLimit - cursor);
    const nativeTexts = await pdfExtractPages(path, cursor, count);
    throwIfCancelled(signal);
    await readPdfBatchInto({
      path, cursor, count, nativeTexts, maxChars, includeEmpty: options.includeEmpty === true, signal, state,
    });
    if (state.stop) break;
    cursor += count;
    state.nextPage = cursor;
  }
  const nextPage = state.nextPage !== null && state.nextPage >= totalPages ? null : state.nextPage;
  return {
    text: state.sections.join(PDF_SECTION_SEPARATOR),
    pagesRead: Math.max(0, (nextPage ?? totalPages) - first),
    nextPage,
    totalPages,
    usedOcr: state.usedOcr,
    truncated: state.truncated,
  };
}

/** Keep native PDF extraction as the fast path, but OCR sparse pages in bounded batches until the output is full. */
export async function pdfTextWithOcr(path: string, selectableText: string, options: { maxChars: number; signal?: AbortSignal }): Promise<string> {
  const { maxChars, signal } = options;
  throwIfCancelled(signal);
  try {
    const pages = await pdfPageCount(path);
    throwIfCancelled(signal);
    if (!Number.isFinite(pages) || pages <= 0) return selectableText;
    // Leave room inside the returned limit for the truncation note and the next-page cursor.
    const reserve = Math.min(120, Math.floor(maxChars / 3));
    const batch = await extractPdfPagesWithOcr(path, 0, { maxChars: Math.max(1, maxChars - reserve), batchSize: OCR_PAGE_BATCH, signal });
    if (!batch.usedOcr) return selectableText;
    const parts = [batch.text];
    if (batch.truncated) parts.push('... [Content truncated due to length]');
    if (batch.nextPage !== null) parts.push(`... [Next page ${batch.nextPage + 1} of ${batch.totalPages}; use offset=${batch.nextPage} to continue.]`);
    return parts.filter(Boolean).join('\n') || selectableText;
  } catch (error) {
    if (signal?.aborted) throw cancelledError();
    logIgnored('documentService PDF OCR fallback')(error);
    return selectableText;
  }
}

export { PDF_SECTION_SEPARATOR };
