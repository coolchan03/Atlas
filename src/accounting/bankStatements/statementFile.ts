/**
 * Gets the text of one statement file, page by page, the cheapest reliable way first:
 * 1. the PDF's own text, when the page has it (exact, instant);
 * 2. the device's text reader (OCR) on a picture of the page: ML Kit on Android, Windows OCR on a PC (fast, offline);
 * 3. the loaded picture model, when there is no text reader or it found nothing.
 * Pages that show pictures of paid checks are not read as transactions; the picture model reads the payee and memo from
 * them instead. The readers are passed in, so this runs in tests without a phone or a PC.
 */
import { CHECK_PROMPT, looksLikeCheckPage, readCheckReply, type CheckPicture } from './checks';
import { piecesToText, type OcrPiece } from './ocrLayout';
import type { StatementPage } from './readStatement';
import {
  createStatementRunLog, recordStageAsync, safeErrorMessage, setLastStatementRunLog, type StatementRunLog,
} from './statementAudit';

export interface PageReaders {
  /** Pages in a PDF. */
  pageCount: (path: string) => Promise<number>;
  /** The PDF's own text on one page (0-based), empty for a scan. */
  pageText: (path: string, index: number) => Promise<string>;
  /** One PDF page drawn as a picture; returns the picture's path. */
  renderPage: (path: string, index: number) => Promise<string>;
  /** The device's text reader on a picture, or undefined when this device has none. */
  ocr?: (imagePath: string) => Promise<OcrPiece[]>;
  /** The loaded picture model on a picture, or undefined when no model that can see pictures is loaded. */
  vision?: (imagePath: string, prompt: string) => Promise<string>;
  /** Optional independent vision use for extracting payee/memo from printed check pictures. */
  checkVision?: (imagePath: string, prompt: string) => Promise<string>;
  /** On a reconciliation retry, use the page image first even when the PDF has selectable text. */
  forceVision?: boolean;
  /** Removes a picture this module asked for, once it is read. */
  discard?: (imagePath: string) => Promise<void>;
  progress?: (text: string) => void;
  /** Optional stage log; when missing, one is created and kept as the last run for diagnostics. */
  log?: StatementRunLog;
}

export interface FileText { pages: StatementPage[]; pictures: CheckPicture[]; notes: string[] }

/** Enough text on a page to trust the PDF's own text (a scan has none, or only a header stamped on it). */
const ENOUGH_TEXT = 60;
const TRANSCRIBE = 'Transcribe all the text on this bank statement page exactly as written, in reading order. Keep each table row on one line, with the cells separated by three spaces. Copy every number exactly. Do not summarise, explain or add anything.';
const CHECK_PAGE_CUT = /\b(check\s+images?|images?\s+of\s+(paid\s+)?checks|check\s+copies|copies\s+of\s+checks|substitute\s+checks?)\b|\bpay\s+to\s+the\s+order\s+of\b/i;
const HAS_CHECKS = /\b(check|chk|ck)\s*(?:no\.?|#)?\s*\d{3,7}\b|\bchecks\s+(paid|cleared)\b/i;

const isImage = (name: string): boolean => /\.(png|jpe?g|webp|bmp|tiff?|heic)$/i.test(name);

async function pictureText(image: string, readers: PageReaders, where: { label: string; notes: string[] }): Promise<StatementPage> {
  const { label, notes } = where;
  if (readers.forceVision && readers.vision) {
    try {
      const text = (await readers.vision(image, TRANSCRIBE)).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (text.replace(/\s/g, '').length >= 20) return { text, source: 'vision' };
    } catch (e) { notes.push(`${label}: the picture model failed (${e instanceof Error ? e.message : 'unknown error'}).`); }
  }
  if (readers.ocr) {
    try {
      const text = piecesToText(await readers.ocr(image));
      if (text.replace(/\s/g, '').length >= 20) return { text, source: 'ocr' };
    } catch (e) { notes.push(`${label}: the text reader failed (${e instanceof Error ? e.message : 'unknown error'}).`); }
  }
  if (readers.vision) {
    const text = (await readers.vision(image, TRANSCRIBE)).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    return { text, source: 'vision' };
  }
  notes.push(readers.ocr
    ? `${label} is a picture where the text reader found almost no text, and no model that can see pictures is loaded, so it was not read.`
    : `${label} is a picture with no text, and this device has no text reader and no model that can see pictures loaded, so it was not read.`);
  return { text: '', source: 'ocr' };
}

async function readPdfPage({ filePath, index, readers, notes, drawn, log }: {
  filePath: string; index: number; readers: PageReaders; notes: string[]; drawn: Map<number, string>; log: StatementRunLog;
}): Promise<StatementPage> {
  // A failing text read must not stop the page: it may still be read from a picture below.
  const text = (await recordStageAsync(log, `page_text:${index + 1}`, () => readers.pageText(filePath, index)).catch((error) => {
    notes.push(`Page ${index + 1}: the PDF text could not be read (${safeErrorMessage(error)}).`);
    return '';
  })) ?? '';
  if (!readers.forceVision && text.replace(/\s/g, '').length >= ENOUGH_TEXT) return { text, source: 'text' };
  // A failed draw is reported and the page is left empty so the tie-out check names the gap; it never crashes the read.
  let image: string;
  try {
    image = await recordStageAsync(log, `render_page:${index + 1}`, () => readers.renderPage(filePath, index));
  } catch (error) {
    notes.push(`Page ${index + 1} could not be drawn (${safeErrorMessage(error)}), so it was not read. This statement is incomplete.`);
    return { text: '', source: 'ocr' };
  }
  drawn.set(index, image);
  try {
    return await pictureText(image, readers, { label: `Page ${index + 1}`, notes });
  } catch (error) {
    notes.push(`Page ${index + 1} could not be read from its picture (${safeErrorMessage(error)}). This statement is incomplete.`);
    return { text: '', source: 'ocr' };
  }
}

/** Reads one file. `year` is for check dates written without a year. */
async function openPdfPageCount(file: { name: string; path: string }, readers: PageReaders, log: StatementRunLog): Promise<number> {
  let count: number;
  try {
    count = await recordStageAsync(log, 'page_count', () => readers.pageCount(file.path));
  } catch (error) {
    throw new Error(`The PDF "${file.name}" could not be opened (${safeErrorMessage(error)}). The file may be damaged or password-locked.`);
  }
  if (!Number.isFinite(count) || count < 1 || count > 2000) {
    throw new Error(`The PDF "${file.name}" reported an unusable page count (${String(count)}). The file may be damaged.`);
  }
  return count;
}

async function readPdfPages(args: { file: { name: string; path: string }; count: number; readers: PageReaders; notes: string[]; log: StatementRunLog }): Promise<{ pages: StatementPage[]; drawn: Map<number, string> }> {
  const { file, count, readers, notes, log } = args;
  const pages: StatementPage[] = [];
  const drawn = new Map<number, string>();
  for (let i = 0; i < count; i++) {
    readers.progress?.(`${file.name}: page ${i + 1} of ${count}`);
    try {
      pages.push(await readPdfPage({ filePath: file.path, index: i, readers, notes, drawn, log }));
    } catch (error) {
      notes.push(`Page ${i + 1} could not be read (${safeErrorMessage(error)}). This statement is incomplete.`);
      pages.push({ text: '', source: 'ocr' });
    }
  }
  return { pages, drawn };
}

/** Takes out pictures-of-checks pages and returns their 1-based page numbers. */
function stripCheckPages(pages: StatementPage[]): { kept: StatementPage[]; checkPages: number[]; hasChecks: boolean } {
  const hasChecks = pages.some((p) => HAS_CHECKS.test(p.text));
  const checkPages: number[] = [];
  const kept = pages.map((p, i) => {
    const cut = p.text.search(CHECK_PAGE_CUT);
    if (cut < 0 && !(i > 0 && looksLikeCheckPage(p.text, hasChecks))) return p;
    checkPages.push(i + 1);
    return { ...p, text: cut > 0 ? p.text.slice(0, cut) : '' };
  });
  return { kept, checkPages, hasChecks };
}

async function readCheckPictures(args: { file: { name: string; path: string }; checkPages: number[]; hasChecks: boolean; drawn: Map<number, string>; readers: PageReaders; notes: string[]; year: number }): Promise<CheckPicture[]> {
  const { file, checkPages, hasChecks, drawn, readers, notes, year } = args;
  if (!checkPages.length || !hasChecks) return [];
  const checkVision = readers.checkVision ?? readers.vision;
  if (!checkVision) {
    notes.push(`Page${checkPages.length === 1 ? '' : 's'} ${checkPages.join(', ')} show${checkPages.length === 1 ? 's' : ''} check pictures. Load a model that can see pictures to read the payees from them, or type each payee in the review list.`);
    return [];
  }
  const pictures: CheckPicture[] = [];
  for (const page of checkPages) {
    readers.progress?.(`${file.name}: reading check pictures on page ${page}`);
    const image = drawn.get(page - 1) ?? await readers.renderPage(file.path, page - 1);
    drawn.set(page - 1, image);
    try { pictures.push(...readCheckReply(await checkVision(image, CHECK_PROMPT), page, year)); } catch (e) { notes.push(`Check pictures on page ${page} could not be read (${safeErrorMessage(e)}).`); }
  }
  return pictures;
}

export async function readStatementFile(file: { name: string; path: string }, readers: PageReaders, year: number): Promise<FileText> {
  const notes: string[] = [];
  const log = readers.log ?? createStatementRunLog(file.name);
  if (!readers.log) setLastStatementRunLog(log);
  if (isImage(file.name)) {
    readers.progress?.(`${file.name}: reading the picture`);
    const page = await recordStageAsync(log, 'picture_text', () => pictureText(file.path, readers, { label: file.name, notes }));
    return { pages: [page], pictures: [], notes };
  }
  const count = await openPdfPageCount(file, readers, log);
  const { pages: read, drawn } = await readPdfPages({ file, count, readers, notes, log });
  log.stages.push({ stage: 'pages_read', ok: true, ms: 0, detail: `${read.filter((page) => page.text.trim()).length} of ${count} page(s) had text` });
  const { kept, checkPages, hasChecks } = stripCheckPages(read);
  const pictures = await readCheckPictures({ file, checkPages, hasChecks, drawn, readers, notes, year });
  for (const image of drawn.values()) await readers.discard?.(image).catch(() => undefined);
  return { pages: kept, pictures, notes };
}
