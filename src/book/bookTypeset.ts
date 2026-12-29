/* eslint-disable max-lines, complexity, max-params -- Typesetting and PDF reopen validation share one layout model. */
/**
 * Offline typesetting for a finished book: a 6 by 9 inch trade PDF with a title page, supplied copyright and
 * dedication fields only, contents, chapter openings, readable paragraph flow, mirrored margins, running heads, page
 * numbers, scene breaks, widow and orphan control, bookmarks, metadata and selectable text. Files are written to a
 * temporary path, validated, reopened and compared before they are finalized. The bundled PT Serif faces are embedded,
 * so every used face has a real font stream and Unicode text stays selectable.
 */
import {
  PDFDocument, PDFName, PDFHexString, PDFDict, PDFArray, rgb,
  type PDFFont, type PDFPage,
} from 'pdf-lib';
import * as fontkit from '@pdf-lib/fontkit';
import { sha256 } from 'js-sha256';
import type { BookBrief, Manuscript } from './manuscript';
import { assertTextSupported, loadPdfFontSet, type PdfFontOverrides, type PdfFontSet } from '../services/pdf/pdfFonts';
import { extractUnicodePageText, inspectPdfFonts } from '../services/pdf/pdfValidation';
import { stripThinkingRemnants } from './bookTextClean';

export interface BookLayoutOptions {
  pageWidthIn: number;
  pageHeightIn: number;
  marginTopIn: number;
  marginBottomIn: number;
  marginInsideIn: number;
  marginOutsideIn: number;
  bodySize: number;
  bodyLeading: number;
  firstLineIndent: number;
  contents: boolean;
  titlePage: boolean;
  chapterStartNewPage: boolean;
  runningHeads: boolean;
  pageNumbers: boolean;
  sceneBreak: string;
}

export const DEFAULT_BOOK_LAYOUT: BookLayoutOptions = {
  pageWidthIn: 6, pageHeightIn: 9, marginTopIn: 0.75, marginBottomIn: 0.8, marginInsideIn: 0.85, marginOutsideIn: 0.6,
  bodySize: 11, bodyLeading: 15.5, firstLineIndent: 14, contents: true, titlePage: true, chapterStartNewPage: true,
  runningHeads: true, pageNumbers: true, sceneBreak: '* * *',
};

export type FontKey = 'body' | 'bold' | 'italic' | 'small' | 'title';
export type ItemRole = 'title' | 'author' | 'heading' | 'body' | 'running-head' | 'page-number' | 'toc' | 'scene' | 'front';
export interface PositionedItem { text: string; x: number; y: number; font: FontKey; size: number; role: ItemRole }
export type PageRole = 'title' | 'copyright' | 'dedication' | 'acknowledgments' | 'contents' | 'chapter' | 'body';
export interface TypesetPage {
  index: number;
  role: PageRole;
  chapterIndex?: number;
  chapterTitle?: string;
  chapterOpening: boolean;
  bodyPageNumber?: number;
  items: PositionedItem[];
}
export interface BookBookmark { title: string; pageIndex: number; level: 0 | 1 }
export interface BookLayoutData { pages: TypesetPage[]; bookmarks: BookBookmark[]; chapterStartPages: Record<number, number>; pageWidth: number; pageHeight: number }

/** Text for the embedded PT Serif faces. Accents, curly punctuation and ligatures are kept as written. */
export function sanitizeBookText(value: string): string {
  return stripThinkingRemnants(String(value ?? ''))
    .normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ').trim();
}

const normalize = (value: string): string => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
type Measure = (text: string, font: FontKey, size: number) => number;

function wrapLines(text: string, font: FontKey, size: number, maxWidth: number, measure: Measure): string[] {
  const out: string[] = [];
  for (const raw of sanitizeBookText(text).split(/\n+/)) {
    const words = raw.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next, font, size) > maxWidth) {
        out.push(line.trim());
        line = word;
      } else {
        line = next;
      }
      while (measure(line, font, size) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut), font, size) > maxWidth) cut -= 1;
        out.push(line.slice(0, cut).trimEnd());
        line = line.slice(cut).trimStart();
      }
    }
    out.push(line.trim());
  }
  return out.filter((line) => line.length > 0);
}

function wrapWithIndent(text: string, font: FontKey, size: number, maxWidth: number, indent: number, measure: Measure): string[] {
  if (!indent) return wrapLines(text, font, size, maxWidth, measure);
  const safe = sanitizeBookText(text);
  const words = safe.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  let first = true;
  for (const word of words) {
    const limit = first ? maxWidth - indent : maxWidth;
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, font, size) > limit) {
      lines.push(line);
      line = word;
      first = false;
    } else line = next;
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

function wrapTitle(text: string, font: FontKey, size: number, maxWidth: number, measure: Measure): string[] {
  return wrapLines(text, font, size, maxWidth, measure);
}

const SCENE = /^\s*(?:\*\s*){3,}$|^\s*(?:#\s*){3,}$|^\s*(?:-\s*){3,}\s*$/;

/** Lays out the whole book into positioned pages. Pure except for the supplied width measurement. */
export function layoutBook(manuscript: Manuscript, brief: BookBrief, optionsInput: Partial<BookLayoutOptions>, measure: Measure): BookLayoutData {
  const o = { ...DEFAULT_BOOK_LAYOUT, ...optionsInput };
  const pageW = o.pageWidthIn * 72;
  const pageH = o.pageHeightIn * 72;
  const marginTop = o.marginTopIn * 72;
  const marginBottom = o.marginBottomIn * 72;
  const inside = o.marginInsideIn * 72;
  const outside = o.marginOutsideIn * 72;
  const textWidth = pageW - inside - outside;
  const textHeight = pageH - marginTop - marginBottom;
  const bodyLeading = o.bodyLeading;
  const xFor = (physicalIndex: number, extraIndent = 0): number => {
    const odd = physicalIndex % 2 === 0; // physical index 0 is page 1 (recto): inside is the left margin
    return (odd ? inside : outside) + extraIndent;
  };

  const bodyPages: TypesetPage[] = [];
  const chapterStartRelative: Record<number, number> = {};
  let page: TypesetPage | null = null;
  let y = 0;
  const newPage = (role: PageRole, chapterIndex?: number, chapterTitle?: string, opening = false): TypesetPage => {
    const created: TypesetPage = {
      index: bodyPages.length, role, ...(chapterIndex !== undefined ? { chapterIndex } : {}), ...(chapterTitle ? { chapterTitle } : {}),
      chapterOpening: opening, bodyPageNumber: bodyPages.length + 1, items: [],
    };
    bodyPages.push(created);
    page = created;
    y = pageH - marginTop;
    return created;
  };
  const addItem = (text: string, font: FontKey, size: number, role: ItemRole, relativeX: number, yPos: number): void => {
    if (!page) return;
    page.items.push({ text, x: relativeX, y: yPos, font, size, role });
  };

  manuscript.chapters.forEach((chapter, chapterIndex) => {
    chapterStartRelative[chapterIndex] = bodyPages.length;
    newPage('chapter', chapterIndex, chapter.title, true);
    const title = sanitizeBookText(chapter.title);
    let firstBlock = true;
    if (!/^chapter\b/i.test(title)) {
      const label = `CHAPTER ${chapterIndex + 1}`;
      addItem(label, 'small', 9, 'heading', 0, y);
      y -= 18;
    }
    const titleLines = wrapTitle(title, 'title', 20, textWidth, measure);
    for (const line of titleLines) {
      addItem(line, 'title', 20, 'heading', 0, y);
      y -= 26;
    }
    y -= 18;
    let afterScene = false;
    chapter.paragraphs.forEach((paragraph) => {
      const safe = sanitizeBookText(paragraph);
      if (!safe) return;
      if (SCENE.test(safe) || SCENE.test(paragraph)) {
        if (y - 34 < marginBottom) newPage('body', chapterIndex, chapter.title, false);
        y -= 10;
        const scene = sanitizeBookText(o.sceneBreak);
        const width = measure(scene, 'italic', o.bodySize);
        addItem(scene, 'italic', o.bodySize, 'scene', Math.max(0, (textWidth - width) / 2), y);
        y -= bodyLeading + 8;
        afterScene = true;
        firstBlock = false;
        return;
      }
      const indent = firstBlock || afterScene ? 0 : o.firstLineIndent;
      firstBlock = false;
      afterScene = false;
      let lines = wrapWithIndent(safe, 'body', o.bodySize, textWidth, indent, measure);
      const lineCountOnPage = (): number => Math.max(0, Math.floor((y - marginBottom) / bodyLeading) + 1);
      if (page === null) newPage('body', chapterIndex, chapter.title, false);
      if (lines.length > 1 && lineCountOnPage() < 2) {
        newPage('body', chapterIndex, chapter.title, false);
      }
      let first = true;
      while (lines.length) {
        const room = lineCountOnPage();
        if (room <= 0) {
          newPage('body', chapterIndex, chapter.title, false);
          if (lines.length === 1) {
            // Widow control: pull the prior line so no page starts with a single orphan line.
            const prior = bodyPages[bodyPages.length - 2];
            const lastBody = prior ? [...prior.items].reverse().find((item) => item.role === 'body') : undefined;
            if (prior && lastBody && lastBody.text !== lines[0]) {
              prior.items = prior.items.filter((item) => item !== lastBody);
              addItem(lastBody.text, 'body', o.bodySize, 'body', indent, y);
              y -= bodyLeading;
            }
          }
        }
        if (lines.length === 1 && room > 0) {
          // Last line fits; nothing to split.
        }
        const line = lines[0];
        addItem(line, 'body', o.bodySize, 'body', first ? indent : 0, y);
        y -= bodyLeading;
        lines = lines.slice(1);
        first = false;
      }
      y -= 5;
    });
  });

  // Body page footers and running heads use the physical page parity, which is known after front matter is built.
  const frontPages: TypesetPage[] = [];
  const pushFront = (role: PageRole, build: (items: PositionedItem[], index: number) => void): void => {
    const index = frontPages.length;
    const items: PositionedItem[] = [];
    build(items, index);
    frontPages.push({ index, role, chapterOpening: false, items });
  };
  const addFront = (items: PositionedItem[], text: string, font: FontKey, size: number, role: ItemRole, relX: number, yPos: number): void => {
    items.push({ text, x: relX, y: yPos, font, size, role });
  };

  if (o.titlePage) {
    pushFront('title', (items) => {
      const title = sanitizeBookText(manuscript.title);
      const lines = wrapTitle(title, 'title', 26, textWidth, measure);
      let ty = pageH - marginTop - textHeight * 0.3;
      for (const line of lines) {
        const width = measure(line, 'title', 26);
        addFront(items, line, 'title', 26, 'title', Math.max(0, (textWidth - width) / 2), ty);
        ty -= 34;
      }
      if (brief.author) {
        const author = sanitizeBookText(brief.author);
        const width = measure(author, 'italic', 13);
        addFront(items, author, 'italic', 13, 'author', Math.max(0, (textWidth - width) / 2), ty - 14);
      }
    });
  }
  const suppliedRights = [brief.rights, brief.isbn ? `ISBN ${brief.isbn}` : ''].filter((line): line is string => !!line);
  if (suppliedRights.length) {
    pushFront('copyright', (items) => {
      let cy = marginBottom + 110;
      for (const line of suppliedRights) {
        for (const wrapped of wrapLines(line, 'small', 9, textWidth, measure)) {
          addFront(items, wrapped, 'small', 9, 'front', 0, cy);
          cy -= 13;
        }
      }
    });
  }
  const dedication = brief.dedication?.trim();
  if (dedication) {
    pushFront('dedication', (items) => {
      const lines = wrapLines(dedication, 'italic', 11, textWidth - 36, measure);
      let dy = pageH - marginTop - textHeight * 0.35;
      for (const line of lines) {
        const width = measure(line, 'italic', 11);
        addFront(items, line, 'italic', 11, 'front', 18 + Math.max(0, (textWidth - 36 - width) / 2), dy);
        dy -= 18;
      }
    });
  }
  const acknowledgments = brief.acknowledgments?.trim();
  if (acknowledgments) {
    let ackY = pageH - marginTop;
    let ackPageItems: PositionedItem[] | null = null;
    const ensureAckPage = (): PositionedItem[] => {
      if (ackPageItems && ackY - bodyLeading >= marginBottom) return ackPageItems;
      pushFront('acknowledgments', (items) => { ackPageItems = items; });
      ackY = pageH - marginTop;
      return ackPageItems!;
    };
    const items = ensureAckPage();
    addFront(items, 'Acknowledgments', 'bold', 16, 'heading', 0, ackY);
    ackY -= 28;
    for (const para of acknowledgments.split(/\n\s*\n/)) {
      const lines = wrapLines(para, 'body', o.bodySize, textWidth, measure);
      for (const line of lines) {
        const target = ensureAckPage();
        addFront(target, line, 'body', o.bodySize, 'body', 0, ackY);
        ackY -= bodyLeading;
      }
      ackY -= 5;
    }
  }
  const contentsPages: TypesetPage[] = [];
  if (o.contents) {
    let cY = pageH - marginTop;
    let cItems: PositionedItem[] | null = null;
    let firstContents = true;
    const ensureContentsPage = (): PositionedItem[] => {
      if (cItems && cY - bodyLeading >= marginBottom) return cItems;
      const index = contentsPages.length;
      const items: PositionedItem[] = [];
      contentsPages.push({ index: frontPages.length + index, role: 'contents', chapterOpening: false, items });
      cItems = items;
      cY = pageH - marginTop;
      if (firstContents) {
        addFront(items, 'Contents', 'bold', 16, 'heading', 0, cY);
        cY -= 30;
        firstContents = false;
      }
      return items;
    };
    const firstItems = ensureContentsPage();
    manuscript.chapters.forEach((chapter, chapterIndex) => {
      const label = sanitizeBookText(chapter.title);
      const pageNo = String(chapterStartRelative[chapterIndex] + 1);
      const numWidth = measure(pageNo, 'body', o.bodySize);
      const rows = wrapLines(label, 'body', o.bodySize, textWidth - numWidth - 24, measure);
      rows.forEach((row, rowIndex) => {
        const target = ensureContentsPage();
        if (rowIndex === rows.length - 1) {
          const rowWidth = measure(row, 'body', o.bodySize);
          const leaderWidth = Math.max(8, textWidth - rowWidth - numWidth - 10);
          const dots = '.'.repeat(Math.max(2, Math.floor(leaderWidth / measure('.', 'body', o.bodySize))));
          addFront(target, `${row} ${dots}`, 'body', o.bodySize, 'toc', 0, cY);
          addFront(target, pageNo, 'body', o.bodySize, 'toc', textWidth - numWidth, cY);
        } else {
          addFront(target, row, 'body', o.bodySize, 'toc', 0, cY);
        }
        cY -= bodyLeading + 2;
      });
    });
    void firstItems;
  }
  // Front matter comes before the body. Assign physical page indexes, then compute mirrored margins.
  const pages: TypesetPage[] = [...frontPages, ...contentsPages, ...bodyPages];
  pages.forEach((p, index) => { p.index = index; });
  for (const p of bodyPages) {
    if (o.pageNumbers && p.bodyPageNumber !== undefined) {
      const label = String(p.bodyPageNumber);
      const width = measure(label, 'small', 9);
      p.items.push({ text: label, x: (textWidth - width) / 2, y: marginBottom / 2, font: 'small', size: 9, role: 'page-number' });
    }
    if (o.runningHeads && !p.chapterOpening) {
      const odd = p.index % 2 === 0; // recto
      const head = sanitizeBookText(odd ? (p.chapterTitle ?? manuscript.title) : manuscript.title);
      const width = measure(head, 'small', 8.5);
      p.items.push({ text: head, x: (textWidth - width) / 2, y: pageH - marginTop + 22, font: 'small', size: 8.5, role: 'running-head' });
    }
  }
  for (const p of contentsPages) {
    const idx = p.index - frontPages.length;
    const roman = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][idx] ?? String(idx + 1);
    const width = measure(roman, 'small', 9);
    p.items.push({ text: roman, x: (textWidth - width) / 2, y: marginBottom / 2, font: 'small', size: 9, role: 'page-number' });
  }
  for (const p of pages) {
    const left = xFor(p.index);
    p.items = p.items.map((item) => ({ ...item, x: left + item.x }));
  }
  const bookmarks: BookBookmark[] = [];
  if (o.titlePage) bookmarks.push({ title: 'Title Page', pageIndex: 0, level: 0 });
  for (const p of pages) {
    if (p.role === 'dedication') bookmarks.push({ title: 'Dedication', pageIndex: p.index, level: 0 });
    if (p.role === 'acknowledgments') bookmarks.push({ title: 'Acknowledgments', pageIndex: p.index, level: 0 });
  }
  if (o.contents && contentsPages.length) bookmarks.push({ title: 'Contents', pageIndex: frontPages.length, level: 0 });
  const chapterStartPages: Record<number, number> = {};
  for (let chapterIndex = 0; chapterIndex < manuscript.chapters.length; chapterIndex += 1) {
    const target = bodyPages[chapterStartRelative[chapterIndex]];
    chapterStartPages[chapterIndex] = target.index;
    bookmarks.push({ title: sanitizeBookText(manuscript.chapters[chapterIndex].title), pageIndex: target.index, level: 0 });
  }
  bookmarks.sort((a, b) => a.pageIndex - b.pageIndex);
  return { pages, bookmarks, chapterStartPages, pageWidth: pageW, pageHeight: pageH };
}

export interface TypesetResult { bytes: Uint8Array; layout: BookLayoutData; pageCount: number; wordCount: number }

function checkBookTextSupport(manuscript: Manuscript, brief: BookBrief, fontSet: PdfFontSet): void {
  const boldText = [manuscript.title, brief.author ?? '', ...manuscript.chapters.map((chapter) => chapter.title)].filter(Boolean).join('\n');
  const bodyText = [
    brief.rights ?? '', brief.dedication ?? '', brief.acknowledgments ?? '', brief.isbn ?? '',
    ...manuscript.chapters.flatMap((chapter) => chapter.paragraphs),
  ].join('\n');
  const italicText = DEFAULT_BOOK_LAYOUT.sceneBreak;
  if (boldText.trim()) assertTextSupported(boldText, fontSet.bold, 'bold');
  if (bodyText.trim()) assertTextSupported(bodyText, fontSet.regular, 'regular');
  if (italicText.trim()) assertTextSupported(italicText, fontSet.italic, 'italic');
}

/** Builds the PDF bytes and its layout with embedded PT Serif faces. */
export async function typesetBookPdf(input: {
  manuscript: Manuscript;
  brief?: BookBrief;
  layout?: Partial<BookLayoutOptions>;
  now?: Date;
  fonts?: PdfFontOverrides;
}): Promise<TypesetResult> {
  const brief = input.brief ?? { genre: 'fiction' };
  const options = { ...DEFAULT_BOOK_LAYOUT, ...(input.layout ?? {}) };
  const fontSet = await loadPdfFontSet(input.fonts);
  checkBookTextSupport(input.manuscript, brief, fontSet);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regularFont = await doc.embedFont(fontSet.regular, { subset: true });
  const boldFont = await doc.embedFont(fontSet.bold, { subset: true });
  const italicFont = await doc.embedFont(fontSet.italic, { subset: true });
  const fonts: Record<FontKey, PDFFont> = {
    body: regularFont,
    bold: boldFont,
    italic: italicFont,
    small: regularFont,
    title: boldFont,
  };
  const measure: Measure = (text, font, size) => fonts[font].widthOfTextAtSize(text, size);
  const layout = layoutBook(input.manuscript, brief, options, measure);
  const pdfPages: PDFPage[] = layout.pages.map(() => doc.addPage([layout.pageWidth, layout.pageHeight]));
  layout.pages.forEach((p, index) => {
    const pdfPage = pdfPages[index];
    for (const item of p.items) {
      pdfPage.drawText(item.text, { x: item.x, y: item.y, size: item.size, font: fonts[item.font], color: rgb(0, 0, 0) });
    }
  });
  const now = input.now ?? new Date();
  doc.setTitle(sanitizeBookText(input.manuscript.title));
  if (brief.author) doc.setAuthor(sanitizeBookText(brief.author));
  doc.setSubject('Book');
  doc.setKeywords(['book', '6x9', 'Atlantis']);
  doc.setCreator('Atlantis');
  doc.setProducer('Atlantis offline typesetter');
  doc.setCreationDate(now);
  doc.setModificationDate(now);
  doc.setLanguage('en');
  // Bookmarks (PDF outlines) with destinations on the exact pages.
  if (layout.bookmarks.length) {
    const context = doc.context;
    const outlinesRef = context.nextRef();
    const itemRefs = layout.bookmarks.map(() => context.nextRef());
    layout.bookmarks.forEach((bookmark, i) => {
      const prev = i > 0 ? itemRefs[i - 1] : undefined;
      const next = i < itemRefs.length - 1 ? itemRefs[i + 1] : undefined;
      const dict: Record<string, unknown> = {
        Title: PDFHexString.fromText(bookmark.title), Parent: outlinesRef,
        Dest: [pdfPages[Math.max(0, Math.min(pdfPages.length - 1, bookmark.pageIndex))].ref, PDFName.of('Fit')],
      };
      if (prev) dict.Prev = prev;
      if (next) dict.Next = next;
      context.assign(itemRefs[i], context.obj(dict as Parameters<typeof context.obj>[0]));
    });
    context.assign(outlinesRef, context.obj({
      Type: 'Outlines', First: itemRefs[0], Last: itemRefs[itemRefs.length - 1], Count: itemRefs.length,
    }));
    doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
    doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }
  const bytes = await doc.save();
  const wordCount = input.manuscript.paragraphs.reduce((sum, p) => sum + p.text.split(/\s+/).filter(Boolean).length, 0);
  return { bytes, layout, pageCount: layout.pages.length, wordCount };
}

/** Reads a page's visible Unicode text through each font's ToUnicode map. */
export function extractPageText(doc: PDFDocument, page: PDFPage): string {
  return extractUnicodePageText(doc, page);
}

export interface PdfValidationIssue { code: string; message: string }
export interface PdfValidationResult {
  ok: boolean;
  blockingIssues: PdfValidationIssue[];
  warnings: PdfValidationIssue[];
  checks: Record<string, boolean>;
  pageCount: number;
  extractedTextLength: number;
  fontsEmbedded: boolean;
  bookmarks: Array<{ title: string; pageIndex: number }>;
  pageWidth: number;
  pageHeight: number;
  title: string;
  author: string | null;
  pageTexts: string[];
  fullText: string;
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(clean, 'base64'));
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** Reopens the saved PDF bytes, reads real text, bookmarks, fonts and page boxes, and compares them with the book. */
export async function validateTypesetPdf(input: {
  bytes: Uint8Array;
  manuscript: Manuscript;
  brief?: BookBrief;
  expected?: BookLayoutData;
  requireFontEmbedding?: boolean;
}): Promise<PdfValidationResult> {
  const brief = input.brief ?? { genre: 'fiction' };
  const blocking: PdfValidationIssue[] = [];
  const warnings: PdfValidationIssue[] = [];
  const checks: Record<string, boolean> = {};
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(input.bytes, { updateMetadata: false });
  } catch (error) {
    return {
      ok: false, blockingIssues: [{ code: 'unreadable', message: `The PDF could not be reopened: ${(error as Error)?.message || String(error)}` }],
      warnings, checks: { readable: false }, pageCount: 0, extractedTextLength: 0, fontsEmbedded: false, bookmarks: [],
      pageWidth: 0, pageHeight: 0, title: '', author: null, pageTexts: [], fullText: '',
    };
  }
  checks.readable = true;
  const pages = doc.getPages();
  const pageTexts = pages.map((page) => extractPageText(doc, page));
  // Remove the running head and page number from each page's visible text before matching paragraphs that cross pages.
  const cleanedPageTexts = pageTexts.map((text, index) => {
    const expectedPage = input.expected?.pages[index];
    if (!expectedPage) return text;
    let out = normalize(text);
    const trimSuffix = (suffix: string | undefined): void => {
      if (!suffix) return;
      const wanted = normalize(suffix);
      if (!wanted) return;
      if (out.toLowerCase().endsWith(wanted.toLowerCase())) out = out.slice(0, out.length - wanted.length).trimEnd();
    };
    trimSuffix(expectedPage.items.find((item) => item.role === 'running-head')?.text);
    trimSuffix(expectedPage.items.find((item) => item.role === 'page-number')?.text);
    return out;
  });
  const fullText = cleanedPageTexts.join('\n');
  const normalizedFull = normalize(fullText).toLowerCase();
  const size = pages[0]?.getSize() ?? { width: 0, height: 0 };
  const expectedW = 6 * 72;
  const expectedH = 9 * 72;
  checks.pageSize = pages.every((page) => {
    const s = page.getSize();
    return Math.abs(s.width - expectedW) < 0.5 && Math.abs(s.height - expectedH) < 0.5;
  });
  if (!checks.pageSize) blocking.push({ code: 'page-size', message: 'Every page must be a 6 by 9 inch trade page (432 by 648 pt).' });
  if (input.expected) {
    checks.pageCount = pages.length === input.expected.pages.length;
    if (!checks.pageCount) blocking.push({ code: 'page-count', message: `The reopened PDF has ${pages.length} pages instead of ${input.expected.pages.length}.` });
  } else checks.pageCount = pages.length > 0;
  const title = doc.getTitle() ?? '';
  checks.title = normalize(title).toLowerCase() === normalize(sanitizeBookText(input.manuscript.title)).toLowerCase();
  if (!checks.title) blocking.push({ code: 'title', message: 'The PDF title metadata does not match the frozen book title.' });
  const author = doc.getAuthor() ?? null;
  if (brief.author) {
    checks.author = author === sanitizeBookText(brief.author);
    if (!checks.author) blocking.push({ code: 'author', message: 'The supplied author metadata is missing from the PDF.' });
  } else checks.author = true;
  checks.titlePage = !input.expected || input.expected.pages[0]?.role !== 'title' || normalize(pageTexts[0] ?? '').toLowerCase().includes(normalize(sanitizeBookText(input.manuscript.title)).toLowerCase());
  if (!checks.titlePage) blocking.push({ code: 'title-page', message: 'The title page is missing or does not contain the title.' });
  let missingChapter = '';
  let missingParagraph = '';
  for (const chapter of input.manuscript.chapters) {
    const heading = normalize(sanitizeBookText(chapter.title)).toLowerCase();
    if (!normalizedFull.includes(heading)) missingChapter = chapter.title;
    for (const paragraph of chapter.paragraphs) {
      if (SCENE.test(paragraph)) continue; // scene breaks are drawn as the chosen ornament, not as raw asterisks
      const text = normalize(sanitizeBookText(paragraph)).toLowerCase();
      if (text && !normalizedFull.includes(text)) { missingParagraph = paragraph.slice(0, 40); break; }
    }
    if (missingParagraph) break;
  }
  checks.allChapters = !missingChapter;
  checks.allParagraphs = !missingParagraph;
  if (missingChapter) blocking.push({ code: 'chapter-missing', message: `The reopened PDF is missing the chapter heading: ${missingChapter}.` });
  if (missingParagraph) blocking.push({ code: 'paragraph-missing', message: `The reopened PDF is missing or cuts text that starts: ${missingParagraph}.` });
  const lastChapter = input.manuscript.chapters[input.manuscript.chapters.length - 1];
  const finalPara = sanitizeBookText(lastChapter?.paragraphs[lastChapter.paragraphs.length - 1] ?? '');
  const lastPageWithEnd = finalPara ? cleanedPageTexts.findIndex((text) => normalize(text).toLowerCase().includes(normalize(finalPara).toLowerCase().slice(0, Math.min(80, normalize(finalPara).length)))) : -1;
  checks.finalChapterPresent = !!finalPara && lastPageWithEnd >= 0;
  if (!checks.finalChapterPresent) blocking.push({ code: 'final-chapter', message: 'The reopened PDF does not contain the final chapter text.' });
  checks.selectableText = fullText.replace(/\s+/g, '').length > 0;
  if (!checks.selectableText) blocking.push({ code: 'text', message: 'The PDF has no selectable text.' });
  // Bookmarks from the catalog.
  const bookmarks: Array<{ title: string; pageIndex: number }> = [];
  try {
    const outlines = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    let item = outlines.lookup(PDFName.of('First'));
    let guard = 0;
    while (item && guard < 200) {
      const dict = item instanceof PDFDict ? item : doc.context.lookup(item, PDFDict);
      if (!dict) break;
      const titleObj = dict.lookup(PDFName.of('Title'));
      const text = (titleObj as unknown as { decodeText?: () => string })?.decodeText?.() ?? '';
      const dest = dict.lookup(PDFName.of('Dest'));
      let pageIndex = -1;
      const destArray = dest instanceof PDFArray ? dest : undefined;
      if (destArray) {
        const target = doc.context.lookup(destArray.get(0));
        pageIndex = pages.findIndex((p) => p.ref === target || p.ref.toString() === (destArray.get(0) as { toString?: () => string })?.toString?.());
      }
      bookmarks.push({ title: text, pageIndex });
      item = dict.lookup(PDFName.of('Next'));
      guard += 1;
    }
  } catch { /* no bookmarks is reported below */ }
  checks.bookmarks = bookmarks.length > 0 && input.manuscript.chapters.every((chapter) => bookmarks.some((b) => normalize(b.title) === normalize(sanitizeBookText(chapter.title))));
  if (!checks.bookmarks) blocking.push({ code: 'bookmarks', message: 'One or more chapter bookmarks are missing from the PDF.' });
  if (input.expected) {
    checks.bookmarks = checks.bookmarks && bookmarks.length === input.expected.bookmarks.length;
    checks.bookmarkDestinations = bookmarks.every((b) => b.pageIndex >= 0 && b.pageIndex < pages.length);
    if (!checks.bookmarkDestinations) blocking.push({ code: 'bookmark-destination', message: 'A bookmark points outside the PDF.' });
  }
  // Font resources and embedding state: every face, including Type0 descendant fonts, needs a font stream.
  const faces = inspectPdfFonts(doc);
  const fontResources = faces.length;
  const fontsEmbedded = fontResources > 0 && faces.every((face) => face.embedded && face.fontFileBytes > 0);
  checks.fontsPresent = fontResources > 0;
  if (!checks.fontsPresent) blocking.push({ code: 'fonts', message: 'The PDF has no font resources.' });
  checks.fontsEmbedded = fontsEmbedded;
  if (!fontsEmbedded && fontResources > 0) {
    const missing = faces.filter((face) => !face.embedded || face.fontFileBytes <= 0).map((face) => face.baseFont);
    const message = `These PDF font faces do not have embedded font streams: ${missing.join(', ')}. Selectable text and layout work, but a print shop may ask for embedded fonts.`;
    if (input.requireFontEmbedding) blocking.push({ code: 'fonts-not-embedded', message });
    else warnings.push({ code: 'fonts-not-embedded', message });
  }
  if (input.expected) {
    const bodyPages = input.expected.pages.filter((p) => p.bodyPageNumber !== undefined);
    checks.pageNumbers = bodyPages.every((p) => {
      const reconstructed = pageTexts[p.index] ?? '';
      return reconstructed.split(/\s+/).includes(String(p.bodyPageNumber));
    });
    if (!checks.pageNumbers) blocking.push({ code: 'page-numbers', message: 'A body page number is missing from the reopened PDF.' });
    checks.contents = !input.expected.pages.some((p) => p.role === 'contents') || normalizedFull.includes('contents');
    checks.face = input.manuscript.chapters.every((chapter) => normalizedFull.includes(normalize(sanitizeBookText(chapter.title)).toLowerCase()));
  } else {
    checks.pageNumbers = true;
    checks.contents = true;
  }
  return {
    ok: blocking.length === 0, blockingIssues: blocking, warnings, checks, pageCount: pages.length,
    extractedTextLength: fullText.length, fontsEmbedded, bookmarks, pageWidth: size.width, pageHeight: size.height,
    title, author, pageTexts, fullText,
  };
}

/** SHA-256 of PDF bytes, used to compare the reopened final file with the validated temporary file. */
export function bytesHash(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return sha256(hex);
}

export type BookFileSystem = {
  tmpDir: string;
  outDir: string;
  writeBase64: (path: string, base64: string) => Promise<void>;
  readBase64: (path: string) => Promise<string>;
  move: (from: string, to: string) => Promise<void>;
  exists: (path: string) => Promise<boolean>;
  unlink: (path: string) => Promise<void>;
  mkdir: (path: string) => Promise<void>;
};

export function safeBookName(title: string): string {
  const cleaned = sanitizeBookText(title).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Book';
  return cleaned.replace(/[. ]+$/g, '');
}

export interface FinalizeTypesetResult {
  ok: boolean;
  stage: 'write-temp' | 'validate-temp' | 'finalize' | 'reopen' | 'done';
  finalPath?: string;
  tempPath?: string;
  tempDeleted: boolean;
  pageCount?: number;
  hash?: string;
  validation?: PdfValidationResult;
  reopened?: { valid: boolean; hashMatches: boolean; textMatches: boolean; validation: PdfValidationResult };
  reason?: string;
  warnings: PdfValidationIssue[];
}

/**
 * Writes the typeset PDF to a temporary file, validates the reopened temporary bytes, finalizes to the output folder,
 * then reopens the final file and compares its hash and text. An invalid file never stays at the final path.
 */
export async function finalizeTypesetBook(input: {
  manuscript: Manuscript;
  brief?: BookBrief;
  layout?: Partial<BookLayoutOptions>;
  fs: BookFileSystem;
  now?: Date;
  requireFontEmbedding?: boolean;
  fonts?: PdfFontOverrides;
}): Promise<FinalizeTypesetResult> {
  const { fs, manuscript, brief } = input;
  let typed: TypesetResult;
  try {
    typed = await typesetBookPdf({ manuscript, brief, layout: input.layout, now: input.now, fonts: input.fonts });
  } catch (error) {
    return { ok: false, stage: 'write-temp', tempDeleted: false, reason: `The typesetter failed: ${(error as Error)?.message || String(error)}`, warnings: [] };
  }
  const stamp = Date.now();
  const tempPath = `${fs.tmpDir.replace(/\/+$/, '')}/book-${manuscript.versionId}-${stamp}.tmp.pdf`;
  const finalPath = `${fs.outDir.replace(/\/+$/, '')}/${safeBookName(manuscript.title)}-${manuscript.versionId}.pdf`;
  try {
    await fs.mkdir(fs.tmpDir);
    await fs.writeBase64(tempPath, bytesToBase64(typed.bytes));
  } catch (error) {
    return { ok: false, stage: 'write-temp', tempDeleted: false, reason: `The temporary PDF could not be written: ${(error as Error)?.message || String(error)}`, warnings: [] };
  }
  const tempBytes = base64ToBytes(await fs.readBase64(tempPath));
  const tempValidation = await validateTypesetPdf({ bytes: tempBytes, manuscript, brief, expected: typed.layout, requireFontEmbedding: input.requireFontEmbedding });
  const tempHash = bytesHash(tempBytes);
  const tempText = normalize(tempValidation.fullText);
  if (!tempValidation.ok) {
    await fs.unlink(tempPath).catch(() => undefined);
    return {
      ok: false, stage: 'validate-temp', tempPath, tempDeleted: true, validation: tempValidation,
      reason: `The temporary PDF did not pass validation: ${tempValidation.blockingIssues.map((issue) => issue.code).join(', ')}.`, warnings: tempValidation.warnings,
    };
  }
  try {
    await fs.mkdir(fs.outDir);
    if (await fs.exists(finalPath)) await fs.unlink(finalPath);
    await fs.move(tempPath, finalPath);
  } catch (error) {
    return { ok: false, stage: 'finalize', tempPath, tempDeleted: false, finalPath, validation: tempValidation, reason: `The validated PDF could not be finalized: ${(error as Error)?.message || String(error)}. The temporary file is kept.`, warnings: tempValidation.warnings };
  }
  const finalBytes = base64ToBytes(await fs.readBase64(finalPath));
  const finalHash = bytesHash(finalBytes);
  const finalValidation = await validateTypesetPdf({ bytes: finalBytes, manuscript, brief, expected: typed.layout, requireFontEmbedding: input.requireFontEmbedding });
  const finalText = normalize(finalValidation.fullText);
  const reopened = {
    valid: finalValidation.ok, hashMatches: finalHash === tempHash,
    textMatches: finalText.toLowerCase() === tempText.toLowerCase(), validation: finalValidation,
  };
  if (!reopened.valid || !reopened.hashMatches || !reopened.textMatches) {
    await fs.unlink(finalPath).catch(() => undefined);
    // Put the validated temporary bytes back so the temporary file really is kept for inspection or retry.
    await fs.mkdir(fs.tmpDir).catch(() => undefined);
    await fs.writeBase64(tempPath, bytesToBase64(tempBytes)).catch(() => undefined);
    return {
      ok: false, stage: 'reopen', finalPath: undefined, tempPath, tempDeleted: !(await fs.exists(tempPath).catch(() => false)), validation: tempValidation, reopened,
      reason: 'The reopened final file did not match the validated temporary file. The invalid final file was removed and the temporary file is kept.', warnings: finalValidation.warnings,
    };
  }
  return {
    ok: true, stage: 'done', finalPath, tempDeleted: !(await fs.exists(tempPath)), pageCount: finalValidation.pageCount, hash: finalHash,
    validation: finalValidation, reopened, warnings: finalValidation.warnings,
  };
}
