/**
 * Changing a PDF: turn, remove, move and add pages, join another PDF on, write new text on a page, and change words that are there.
 * Changing words takes the old ones out of the page's drawing instructions (pdfTextRemove.ts), so they are gone from the file and
 * not just covered, then writes the new ones in their place in a standard font at the same size. Words that cannot be taken out
 * (in a scan, an embedded part of the page, or a font whose letters cannot be read) are refused, and nothing is changed. The
 * result is a NEW copy beside the original, which is never changed.
 * Steps run in the order given; page numbers count from 1 and mean the pages as they are at that step. Word changes are made
 * first, on the original page numbers, because finding the words needs the original file.
 */
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { countWords, removeWords } from './pdfTextRemove';

export interface TextBox { left: number; right: number; bottom: number; top: number; fontSize: number }
/** Finds where words are on one page of the original file (0-based page), as boxes from the bottom left. */
export type FindText = (pageIndex: number, text: string) => Promise<TextBox[]>;
/** Reads another PDF to join on, as base64 text or bytes. */
export type ReadPdf = (path: string) => Promise<string | Uint8Array>;

export type PdfStep =
  | { op: 'rotate'; pages: number[]; degrees: number }
  | { op: 'remove'; pages: number[] }
  | { op: 'move'; order: number[] }
  | { op: 'add_page'; after: number }
  | { op: 'add_text'; page: number; text: string; x?: number; y?: number; position?: string; size?: number; color?: string }
  | { op: 'change_text'; page?: number; old: string; new: string }
  | { op: 'join'; file: string };

const OPS = new Set(['rotate', 'remove', 'move', 'add_page', 'add_text', 'change_text', 'join']);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(Number).filter((n) => Number.isInteger(n));

const optNum = (v: unknown): number | undefined => (v === undefined ? undefined : Number(v));
const optStr = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const PARSE: Record<string, (s: Record<string, unknown>) => PdfStep> = {
  rotate: (s) => ({ op: 'rotate', pages: nums(s.pages ?? s.page), degrees: Number(s.degrees ?? 90) }),
  remove: (s) => ({ op: 'remove', pages: nums(s.pages ?? s.page) }),
  move: (s) => ({ op: 'move', order: nums(s.order) }),
  add_page: (s) => ({ op: 'add_page', after: Number(s.after ?? 0) }),
  add_text: (s) => ({ op: 'add_text', page: Number(s.page ?? 1), text: String(s.text ?? ''), x: optNum(s.x), y: optNum(s.y), position: optStr(s.position), size: optNum(s.size), color: optStr(s.color) }),
  change_text: (s) => ({ op: 'change_text', page: optNum(s.page), old: String(s.old ?? ''), new: String(s.new ?? '') }),
  join: (s) => ({ op: 'join', file: String(s.file ?? '') }),
};

/** The steps the model gave, in a safe shape. Unknown steps are named, so the reply can say which. */
export function readSteps(raw: unknown): { steps: PdfStep[]; unknown: string[] } {
  const steps: PdfStep[] = [];
  const unknown: string[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const s = (r ?? {}) as Record<string, unknown>;
    const parse = PARSE[String(s.op ?? '')];
    if (parse && OPS.has(String(s.op))) steps.push(parse(s));
    else unknown.push(String(s.op ?? '') || '(no op)');
  }
  return { steps, unknown };
}

interface Ctx { doc: PDFDocument; font: PDFFont; readPdf: ReadPdf }

const colorOf = (hex?: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return rgb(0, 0, 0);
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

function pagesOf(doc: PDFDocument, list: number[], what: string): number[] {
  const count = doc.getPageCount();
  if (!list.length) throw new Error(`Say which pages to ${what}.`);
  const bad = list.filter((n) => n < 1 || n > count);
  if (bad.length) throw new Error(`There is no page ${bad[0]}. The file has ${count} page${count === 1 ? '' : 's'} at that step.`);
  return [...new Set(list)];
}

/** Where to write: x and y count from the top left in points; or a position on the page; or near the top left. */
function placeText(page: PDFPage, step: { x?: number; y?: number; position?: string }, box: { width: number; size: number }): { x: number; y: number } {
  const { width, size } = box;
  const { width: w, height: h } = page.getSize();
  const margin = 36;
  if (Number.isFinite(step.x) && Number.isFinite(step.y)) return { x: step.x as number, y: h - (step.y as number) - size };
  const where = (step.position ?? 'top').toLowerCase();
  const x = where.includes('right') ? w - margin - width : where.includes('center') || where === 'middle' ? (w - width) / 2 : margin;
  const y = where.startsWith('bottom') ? margin : where === 'center' || where === 'middle' ? (h - size) / 2 : h - margin - size;
  return { x, y };
}

const NO_FONT = 'That text has letters the standard PDF fonts cannot show (for example Chinese, Arabic or emoji). Nothing was changed.';
/** How wide text is in a font, or the plain reason when the font cannot show it. */
function widthOf(font: PDFFont, text: string, size: number): number {
  try { return Math.max(...text.split('\n').map((l) => font.widthOfTextAtSize(l, size))); } catch { throw new Error(NO_FONT); }
}

/** Writes text, line by line. Standard PDF fonts hold only Western letters, so other scripts stop with a plain reason. */
function drawLines(on: { page: PDFPage; font: PDFFont }, text: string, at: { x: number; y: number; size: number; color?: string }): void {
  const { page, font } = on;
  try {
    text.split('\n').forEach((line, i) => page.drawText(line, { x: at.x, y: at.y - i * at.size * 1.2, size: at.size, font, color: colorOf(at.color) }));
  } catch {
    throw new Error(NO_FONT);
  }
}

/** Takes the old words out of the file and writes the new ones where they were. Returns the page it changed. */
async function changeWords(ctx: Ctx, step: Extract<PdfStep, { op: 'change_text' }>, find: FindText): Promise<number> {
  const { doc, font } = ctx;
  if (!step.old.trim()) throw new Error('A word change needs the old text.');
  if (step.page !== undefined && (step.page < 1 || step.page > doc.getPageCount())) throw new Error(`There is no page ${step.page}. The file has ${doc.getPageCount()} pages.`);
  const pages = step.page ? [step.page - 1] : doc.getPages().map((_, i) => i);
  // Fonts that earlier steps drew with are only written into the file on save; write them now so their letters can be read.
  await doc.flush();
  const counts = pages.map((p) => ({ page: p, n: countWords(doc, p, step.old) }));
  const total = counts.reduce((sum, c) => sum + c.n, 0);
  const where = step.page ? ` on page ${step.page}` : '';
  if (!total) {
    // The phone's PDF reader can see words this cannot take out: say which, so the person knows it is there.
    const seen = (await Promise.all(pages.map((p) => find(p, step.old).catch(() => [] as TextBox[])))).flat().length;
    throw new Error(seen
      ? `"${step.old}" is${where} in the PDF, but in a part this cannot take words out of (an embedded part of the page, or a font whose letters cannot be read). Nothing was changed.`
      : `"${step.old}" was not found${where}. It may be a scan, or written differently.`);
  }
  if (total > 1) throw new Error(`"${step.old}" is in ${total} places. Give the page, or more of the words around it.`);
  const index = (counts.find((c) => c.n === 1) as { page: number }).page;
  const at = removeWords(doc, index, step.old);
  if (step.new.trim()) drawLines({ page: doc.getPage(index), font }, step.new, { x: at.x, y: at.y, size: at.size > 0 ? at.size : 12 });
  return index + 1;
}

type Step<K extends PdfStep['op']> = Extract<PdfStep, { op: K }>;
const plural = (n: number): string => (n === 1 ? '' : 's');

const STEPS: { [K in Exclude<PdfStep['op'], 'change_text'>]: (ctx: Ctx, step: Step<K>) => Promise<string> | string } = {
  rotate: ({ doc }, step) => {
    const list = pagesOf(doc, step.pages, 'turn');
    if (step.degrees % 90 !== 0) throw new Error('Pages turn by 90, 180 or 270 degrees.');
    for (const n of list) { const p = doc.getPage(n - 1); p.setRotation(degrees((((p.getRotation().angle + step.degrees) % 360) + 360) % 360)); }
    return `turned page${plural(list.length)} ${list.join(', ')}`;
  },
  remove: ({ doc }, step) => {
    const list = pagesOf(doc, step.pages, 'remove');
    if (list.length >= doc.getPageCount()) throw new Error('That would remove every page.');
    for (const n of [...list].sort((a, b) => b - a)) doc.removePage(n - 1);
    return `removed page${plural(list.length)} ${list.join(', ')}`;
  },
  move: ({ doc }, step) => {
    const count = doc.getPageCount();
    if (step.order.length !== count || new Set(step.order).size !== count || pagesOf(doc, step.order, 'move').length !== count) throw new Error(`To move pages, list every page once in the new order (the file has ${count}).`);
    const pages = step.order.map((n) => doc.getPage(n - 1));
    for (let i = count - 1; i >= 0; i -= 1) doc.removePage(i);
    pages.forEach((p, i) => doc.insertPage(i, p));
    return `put the pages in the order ${step.order.join(', ')}`;
  },
  add_page: ({ doc }, step) => {
    const after = Math.max(0, Math.min(doc.getPageCount(), Math.floor(step.after)));
    const like = doc.getPage(Math.max(0, after - 1)).getSize();
    doc.insertPage(after, [like.width, like.height]);
    return `added a blank page after page ${after}`;
  },
  add_text: ({ doc, font }, step) => {
    if (!step.text.trim()) throw new Error('Give the text to add.');
    const [n] = pagesOf(doc, [step.page], 'write on');
    const page = doc.getPage(n - 1);
    const size = Math.min(72, Math.max(6, step.size ?? 12));
    const width = widthOf(font, step.text, size);
    drawLines({ page, font }, step.text, { ...placeText(page, step, { width, size }), size, color: step.color });
    return `added text on page ${n}`;
  },
  join: async ({ doc, readPdf }, step) => {
    if (!step.file) throw new Error('Give the PDF to join on.');
    const other = await PDFDocument.load(await readPdf(step.file));
    const copied = await doc.copyPages(other, other.getPageIndices());
    copied.forEach((p) => doc.addPage(p));
    return `joined on ${copied.length} page${plural(copied.length)} from ${step.file.slice(step.file.lastIndexOf('/') + 1)}`;
  },
};

const applyStep = (ctx: Ctx, step: Exclude<PdfStep, Step<'change_text'>>): Promise<string> | string =>
  (STEPS[step.op] as (c: Ctx, s: PdfStep) => Promise<string> | string)(ctx, step);

/**
 * Runs every step on the PDF (base64 text or bytes) and returns the new file as base64 and a line for each thing done. Throws,
 * changing nothing, on a bad step.
 */
export async function editPdf(pdf: string | Uint8Array, steps: PdfStep[], io: { find: FindText; readPdf: ReadPdf }): Promise<{ base64: string; done: string[]; changedWords: boolean }> {
  const doc = await PDFDocument.load(pdf);
  const ctx: Ctx = { doc, font: await doc.embedFont(StandardFonts.Helvetica), readPdf: io.readPdf };
  const done: string[] = [];
  const words = steps.filter((s): s is Step<'change_text'> => s.op === 'change_text');
  for (const w of words) done.push(`changed "${w.old}" on page ${await changeWords(ctx, w, io.find)}`);
  for (const s of steps) if (s.op !== 'change_text') done.push(await applyStep(ctx, s));
  return { base64: await doc.saveAsBase64(), done, changedWords: words.length > 0 };
}
