/**
 * Chunks of a PDF that remember their page: each page is read on its own and every chunk starts with "(p. 123)", so a search result,
 * the answer built from it and the "Cite my books" quote can all say which page they came from. Returns null when the phone cannot
 * read the PDF page by page (the whole-text path is used instead).
 */
import { pdfExtractPages, pdfPageCount } from '../pdfExtractor';
import { chunkDocument, type Chunk } from './chunking';
import { IndexStopped } from './indexControl';
import type {OcrCheckpoint} from './ocrCheckpoint';

const BATCH = 20;
const MAX_CHARS = 3_000_000;
const MAX_PAGES = 3000;

/** A page with less text than this is a picture of text (a scan), not a page with a text layer. */
const MIN_PAGE_CHARS = 30;
/** The most pages read from pictures in one document: reading a page with a vision model takes seconds, and a scanned book has hundreds. */
export const MAX_OCR_PAGES = 300;

export interface PagedOptions { gate?: () => Promise<boolean>; onOcr?: (page: number, done: number) => void; onPage?: (page: number, total: number) => void; readMixedScans?: boolean; checkpoint?:OcrCheckpoint }
export interface PagedResult { /** The document is a scan: most of its first pages have no text layer. */ scanned: boolean; chunks: Chunk[]; /** Pages whose text was read from a picture by the vision model. */ ocrPages: number[]; /** Scanned pages left unread because of the page limit or because no vision model was loaded. */ skipped: number; totalPages: number; inspectedPages: number; truncated: boolean }

/** Whether a vision model is loaded, so scanned pages can be read. */
export function canReadScans(): boolean {
  try { return require('../../knowledge/ocr').ocrAvailable(); } catch { return false; }
}

export async function pagedChunks(path: string, opts: PagedOptions = {}): Promise<Chunk[] | null> {
  const r = await pagedChunksWithScans(path, opts);
  return r?.chunks ?? null;
}

/**
 * Like pagedChunks, and a page with no text layer (a scan) is read from its picture by the vision model when one is loaded, as the
 * Knowledge feature does. OCR text can have misread characters, so those page numbers are returned for the caller to say so.
 */
/** One scanned page read from its picture, or null when it cannot be (no vision model, over the limit, nothing legible). Throws IndexStopped when the person pressed stop. */
async function readScan(a: { path: string; index: number; canOcr: boolean }): Promise<string | null> {
  if (!a.canOcr) return null;
  // The caller checks cancellation at every page.
  let text = '';
  try { text = (await require('../../knowledge/ocr').ocrPage(a.path, a.index)).trim(); } catch { return null; }
  return text.replace(/\s/g, '').length < MIN_PAGE_CHARS ? null : text;
}

async function checkpointedScan(page:{path:string;index:number},opts:PagedOptions,budget:{available:boolean;attempts:number}):Promise<string|null>{
  const {path,index}=page;
  const cached=await opts.checkpoint?.read(index);
  if(cached)return cached;
  const attempt=budget.available&&(!!opts.checkpoint||budget.attempts<MAX_OCR_PAGES);
  if(attempt)budget.attempts++;
  const text=await readScan({path,index,canOcr:attempt});
  if(text)await opts.checkpoint?.save(index,text);
  return text;
}
export async function pagedChunksWithScans(path: string, opts: PagedOptions = {}): Promise<PagedResult | null> {
  try {
    const totalPages = await validPageCount(path);
    if (!totalPages) return null;
    const pages = Math.min(totalPages, MAX_PAGES);
    let inspectedPages = 0;
    let truncated = totalPages > MAX_PAGES;
    const budget={available:canReadScans(),attempts:0};
    const out: Chunk[] = [];
    const ocrPages: number[] = [];
    let skipped = 0;
    let scans = false; // decided from the first pages: only a document that is mostly pictures is read that way
    let chars = 0;
    for (let start = 0; start < pages && chars < MAX_CHARS; start += BATCH) {
      const texts = await extractCompleteBatch(path, start, Math.min(BATCH, pages - start));
      if (start === 0) scans = texts.filter((t) => (t ?? '').replace(/\s/g, '').length < MIN_PAGE_CHARS).length >= texts.length / 2;
      for (let i = 0; i < texts.length && chars < MAX_CHARS; i++) {
        await checkPageGate(opts);
        inspectedPages = start + i + 1;
        opts.onPage?.(inspectedPages, totalPages);
        let text = (texts[i] ?? '').trim();
        if (text.replace(/\s/g, '').length < MIN_PAGE_CHARS) {
          // A page with no text layer. A blank, divider or figure page of a book that has a text layer is just skipped; only a scan is read from pictures.
          if (!scans && !opts.readMixedScans) continue;
          const read=await checkpointedScan({path,index:start+i},opts,budget);
          if (!read) { skipped += 1; continue; }
          text = read;
          ocrPages.push(start + i + 1);
          opts.onOcr?.(start + i + 1, ocrPages.length);
        }
        const room = MAX_CHARS - chars;
        if (text.length > room) { truncated = true; text = text.slice(0, room); }
        chars += text.length;
        for (const c of chunkDocument(text)) out.push({ content: `(p. ${start + i + 1}) ${c.content}`, position: out.length });
      }
    }
    truncated = truncated || inspectedPages < totalPages;
    return finishPages(chars, { scanned: scans || !!opts.readMixedScans, chunks: out, ocrPages, skipped, totalPages, inspectedPages, truncated });
  } catch (e) { if (e instanceof IndexStopped) throw e; return null; }
}

async function validPageCount(path: string): Promise<number> {
  const count=await pdfPageCount(path);
  return Number.isSafeInteger(count)&&count>0?count:0;
}
async function extractCompleteBatch(path:string,start:number,count:number):Promise<string[]> {
  const texts=await pdfExtractPages(path,start,count);
  if(!Array.isArray(texts)||texts.length!==count)throw new Error('PDF page extraction returned an incomplete batch.');
  return texts;
}
async function checkPageGate(opts:PagedOptions):Promise<void>{if(opts.gate&&!(await opts.gate()))throw new IndexStopped();}
function finishPages(chars:number,result:PagedResult):PagedResult|null{return chars>=100&&result.chunks.length?result:null;}
