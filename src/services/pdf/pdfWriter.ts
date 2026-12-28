/**
 * Writes a PDF with no library: one font (Helvetica), text, bullets, simple tables and page breaks. Output is plain ASCII, so the
 * byte offsets in the cross-reference table are the string offsets and the file can be written as text. Non-ASCII characters are
 * folded to their plain form or dropped, which keeps the file valid everywhere. The layout is a plain top-to-bottom flow; a
 * "slides" layout puts each heading on a new landscape page.
 */

import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import * as fontkit from '@pdf-lib/fontkit';
import { assertTextSupported, type PdfFontSet } from './pdfFonts';

export type PdfLayout = 'document' | 'slides';
export type PdfBlock =
  | { kind: 'title' | 'h1' | 'h2' | 'h3' | 'para' | 'bullet'; text: string }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'page' };

interface PageSize { width: number; height: number; margin: number }
const SIZES: Record<PdfLayout, PageSize> = {
  document: { width: 595, height: 842, margin: 56 },
  slides: { width: 842, height: 595, margin: 48 },
};

type TextKind = Exclude<PdfBlock['kind'], 'page' | 'table'>;
const SIZE_OF: Record<TextKind, number> = { title: 24, h1: 20, h2: 16, h3: 13, para: 11, bullet: 11 };
const LINE = 1.35;
const CHAR_WIDTH = 0.52; // average Helvetica glyph width in ems; close enough to place wrapped lines

/** Plain ASCII only: accents are folded, anything else that cannot be shown is dropped. */
export function asciiText(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/ {2,}/g, ' ');
}

/** Escapes the characters that mean something inside a PDF string. */
const escapeChar = (c: string): string => `\\${  c}`;
const pdfString = (text: string): string => `(${  asciiText(text).replace(/[\\()]/g, escapeChar)  })`;

/** Breaks text into lines no wider than `maxWidth` points at the given size. */
export function wrapLine(text: string, size: number, maxWidth: number): string[] {
  const words = asciiText(text).split(/\s+/).filter(Boolean);
  const perLine = Math.max(1, Math.floor(maxWidth / (size * CHAR_WIDTH)));
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    let rest = word;
    while (rest.length > perLine) {
      if (current) { lines.push(current); current = ''; }
      lines.push(rest.slice(0, perLine));
      rest = rest.slice(perLine);
    }
    const next = current ? `${current} ${rest}` : rest;
    if (next.length > perLine && current) { lines.push(current); current = rest; } else { current = next; }
  }
  if (current || lines.length === 0) lines.push(current);
  return lines;
}

interface Drawn { ops: string[]; y: number }

/** Lays blocks out into pages of content-stream operations. */
export function layoutPages(blocks: PdfBlock[], layout: PdfLayout): string[][] {
  const size = SIZES[layout];
  const width = size.width - size.margin * 2;
  const pages: string[][] = [];
  let cur: Drawn = { ops: [], y: size.height - size.margin };
  const newPage = (): void => { pages.push(cur.ops); cur = { ops: [], y: size.height - size.margin }; };
  const ensure = (need: number): void => { if (cur.y - need < size.margin) newPage(); };
  const writeText = (text: string, fontSize: number, style: { bold?: boolean; indent?: number } = {}): void => {
    const { bold = false, indent = 0 } = style;
    for (const line of wrapLine(text, fontSize, width - indent)) {
      ensure(fontSize * LINE);
      cur.y -= fontSize * LINE;
      const font = bold ? 'F2' : 'F1';
      cur.ops.push(`BT /${  font  } ${  fontSize  } Tf ${  size.margin + indent  } ${  cur.y.toFixed(2)  } Td ${  pdfString(line)  } Tj ET`);
    }
  };
  const table = (rows: string[][]): void => {
    const cols = Math.max(1, ...rows.map((r) => r.length));
    const colWidth = width / cols;
    const fontSize = 10;
    rows.forEach((row, rowIndex) => {
      const cells = Array.from({ length: cols }, (_, i) => row[i] ?? '');
      const wrapped = cells.map((c) => wrapLine(c, fontSize, colWidth - 8));
      const rowHeight = Math.max(...wrapped.map((l) => l.length)) * fontSize * LINE + 8;
      ensure(rowHeight);
      const top = cur.y;
      cells.forEach((_, i) => {
        const x = size.margin + i * colWidth;
        cur.ops.push(`${x.toFixed(2)} ${(top - rowHeight).toFixed(2)} ${colWidth.toFixed(2)} ${rowHeight.toFixed(2)} re S`);
        wrapped[i].forEach((line, j) => {
          const y = top - 4 - (j + 1) * fontSize * LINE + fontSize * 0.2;
          const font = rowIndex === 0 ? 'F2' : 'F1';
          cur.ops.push(`BT /${  font  } ${  fontSize  } Tf ${  (x + 4).toFixed(2)  } ${  y.toFixed(2)  } Td ${  pdfString(line)  } Tj ET`);
        });
      });
      cur.y = top - rowHeight;
    });
    cur.y -= 8;
  };
  for (const block of blocks) {
    if (block.kind === 'page') { if (cur.ops.length) newPage(); continue; }
    if (block.kind === 'table') { table(block.rows); continue; }
    if (layout === 'slides' && (block.kind === 'title' || block.kind === 'h1' || block.kind === 'h2') && cur.ops.length) newPage();
    const fontSize = SIZE_OF[block.kind];
    const bold = block.kind !== 'para' && block.kind !== 'bullet';
    if (block.kind === 'bullet') writeText(`- ${  block.text}`, fontSize, { indent: 12 });
    else writeText(block.text, fontSize, { bold });
    cur.y -= block.kind === 'para' || block.kind === 'bullet' ? 4 : 8;
  }
  if (cur.ops.length || pages.length === 0) pages.push(cur.ops);
  return pages;
}

/** The whole file as one ASCII string, with the cross-reference table computed from real offsets. */
export function buildPdf(blocks: PdfBlock[], title: string, layout: PdfLayout = 'document'): string {
  const size = SIZES[layout];
  const pages = layoutPages(blocks, layout);
  const pageCount = pages.length;
  // Object numbers: 1 catalog, 2 pages tree, 3 Helvetica, 4 Helvetica-Bold, 5 info, then page and content pairs.
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 6 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = pageIds.map((id) => `${id  } 0 R`).join(' ');
  objects[2] = `<< /Type /Pages /Kids [${  kids  }] /Count ${  pageCount  } >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
  objects[5] = `<< /Title ${pdfString(title || 'Atlantis document')} /Producer (Atlantis) >>`;
  pages.forEach((ops, i) => {
    const content = ops.join('\n');
    objects[pageIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`;
    objects[pageIds[i] + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    if (objects[id] === undefined) continue;
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  const count = objects.length;
  out += `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) {
    out += objects[id] === undefined ? '0000000000 65535 f \n' : `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

function embeddedText(text: string): string {
  return String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

function wrapMeasured(text: string, options: { maxWidth: number; measure: (s: string) => number }): string[] {
  const out: string[] = [];
  const { maxWidth, measure } = options;
  for (const raw of embeddedText(text).split(/\n+/)) {
    const words = raw.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > maxWidth) { out.push(line); line = word; } else line = next;
      while (measure(line) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut)) > maxWidth) cut -= 1;
        out.push(line.slice(0, cut).trimEnd());
        line = line.slice(cut).trimStart();
      }
    }
    if (line || words.length === 0) out.push(line);
  }
  return out.filter(Boolean);
}

export interface EmbeddedPdfResult {
  bytes: Uint8Array;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  usedText: string[];
}

/**
 * Builds the same flow layout with real embedded PT Serif faces. Measurement and drawing use the same font
 * objects, so wrap positions match actual glyph widths. Unsupported text fails with the affected snippet.
 */
// eslint-disable-next-line max-params -- public builder inputs: blocks, title, layout and loaded fonts.
export async function buildEmbeddedPdfBytes(
  blocks: PdfBlock[], title: string, layout: PdfLayout = 'document', fonts: PdfFontSet,
): Promise<EmbeddedPdfResult> {
  const boldBlocks = blocks.filter((b): b is Extract<PdfBlock, { kind: 'title' | 'h1' | 'h2' | 'h3' | 'para' | 'bullet' }> => b.kind === 'title' || b.kind === 'h1' || b.kind === 'h2' || b.kind === 'h3');
  const regularBlocks = blocks.filter((b): b is Extract<PdfBlock, { kind: 'title' | 'h1' | 'h2' | 'h3' | 'para' | 'bullet' }> => b.kind === 'para' || b.kind === 'bullet');
  const tableBlocks = blocks.filter((b): b is Extract<PdfBlock, { kind: 'table' }> => b.kind === 'table');
  const usedText: string[] = [];
  const check = (text: string, face: 'regular' | 'bold'): void => {
    const clean = embeddedText(text);
    if (!clean) return;
    assertTextSupported(clean, face === 'bold' ? fonts.bold : fonts.regular, face);
    usedText.push(clean);
  };
  assertTextSupported(embeddedText(title || 'Atlantis document'), fonts.bold, 'bold');
  boldBlocks.forEach((b) => check(b.text, 'bold'));
  regularBlocks.forEach((b) => check(b.text, 'regular'));
  tableBlocks.forEach((b) => b.rows.forEach((row, rowIndex) => row.forEach((cell) => check(cell, rowIndex === 0 ? 'bold' : 'regular'))));

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const embedded: Record<'regular' | 'bold', PDFFont> = {
    regular: await doc.embedFont(fonts.regular, { subset: true }),
    bold: await doc.embedFont(fonts.bold, { subset: true }),
  };
  const size = SIZES[layout];
  const width = size.width - size.margin * 2;
  let page: PDFPage = doc.addPage([size.width, size.height]);
  let y = size.height - size.margin;
  let hasContent = false;
  let pageCount = 1;
  const newPage = (): void => {
    page = doc.addPage([size.width, size.height]);
    pageCount += 1;
    y = size.height - size.margin;
    hasContent = false;
  };
  const ensure = (need: number): void => { if (y - need < size.margin) newPage(); };
  const drawText = (text: string, style: { fontSize: number; bold: boolean; indent?: number }): void => {
    const { fontSize, bold, indent = 0 } = style;
    const font = bold ? embedded.bold : embedded.regular;
    const measure = (value: string): number => font.widthOfTextAtSize(value, fontSize);
    for (const line of wrapMeasured(text, { maxWidth: width - indent, measure })) {
      ensure(fontSize * LINE);
      y -= fontSize * LINE;
      page.drawText(line, { x: size.margin + indent, y, size: fontSize, font, color: rgb(0, 0, 0) });
      hasContent = true;
    }
  };
  const drawTable = (rows: string[][]): void => {
    const cols = Math.max(1, ...rows.map((row) => row.length));
    const colWidth = width / cols;
    const fontSize = 10;
    const regularMeasure = (value: string): number => embedded.regular.widthOfTextAtSize(value, fontSize);
    const boldMeasure = (value: string): number => embedded.bold.widthOfTextAtSize(value, fontSize);
    rows.forEach((row, rowIndex) => {
      const cells = Array.from({ length: cols }, (_, i) => row[i] ?? '');
      const wrapped = cells.map((cell) => wrapMeasured(cell, { maxWidth: colWidth - 8, measure: rowIndex === 0 ? boldMeasure : regularMeasure }));
      const rowHeight = Math.max(1, ...wrapped.map((lines) => lines.length)) * fontSize * LINE + 8;
      ensure(rowHeight);
      const top = y;
      const font = rowIndex === 0 ? embedded.bold : embedded.regular;
      cells.forEach((_, i) => {
        const x = size.margin + i * colWidth;
        page.drawRectangle({ x, y: top - rowHeight, width: colWidth, height: rowHeight, borderColor: rgb(0, 0, 0), borderWidth: 0.5 });
        wrapped[i].forEach((line, j) => {
          const lineY = top - 4 - (j + 1) * fontSize * LINE + fontSize * 0.2;
          page.drawText(line, { x: x + 4, y: lineY, size: fontSize, font, color: rgb(0, 0, 0) });
        });
      });
      y = top - rowHeight;
      hasContent = true;
    });
    y -= 8;
  };
  for (const block of blocks) {
    if (block.kind === 'page') { if (hasContent) newPage(); continue; }
    if (block.kind === 'table') { drawTable(block.rows); continue; }
    if (layout === 'slides' && (block.kind === 'title' || block.kind === 'h1' || block.kind === 'h2') && hasContent) newPage();
    const fontSize = SIZE_OF[block.kind];
    const bold = block.kind !== 'para' && block.kind !== 'bullet';
    if (block.kind === 'bullet') drawText(`- ${block.text}`, { fontSize, bold: false, indent: 12 });
    else drawText(block.text, { fontSize, bold });
    y -= block.kind === 'para' || block.kind === 'bullet' ? 4 : 8;
  }
  doc.setTitle(embeddedText(title) || 'Atlantis document');
  doc.setProducer('Atlantis embedded PDF writer');
  doc.setCreator('Atlantis');
  doc.setLanguage('en');
  const bytes = await doc.save();
  return { bytes, pageCount, pageWidth: size.width, pageHeight: size.height, usedText };
}

/** Markdown the chat writes into blocks: #, ##, ###, bullets, pipe tables, --- for a page break, and paragraphs between blank lines. */
export function markdownToBlocks(markdown: string): PdfBlock[] {
  const plain = (s: string): string => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`(.+?)`/g, '$1');
  const blocks: PdfBlock[] = [];
  let paragraph: string[] = [];
  let table: string[][] = [];
  const flush = (): void => {
    if (paragraph.length) { blocks.push({ kind: 'para', text: plain(paragraph.join(' ')) }); paragraph = []; }
    if (table.length) { blocks.push({ kind: 'table', rows: table }); table = []; }
  };
  for (const raw of markdown.split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*\|/.test(line)) {
      paragraph.length && flush();
      if (/^\s*\|?\s*:?-{3,}/.test(line)) continue;
      table.push(line.split('|').slice(1, -1).map((c) => plain(c.trim())));
      continue;
    }
    if (table.length) flush();
    if (line.trim() === '') { flush(); continue; }
    if (/^---+$/.test(line.trim())) { flush(); blocks.push({ kind: 'page' }); continue; }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const kind = heading[1].length === 1 ? (blocks.length === 0 ? 'title' : 'h1') : heading[1].length === 2 ? 'h2' : 'h3';
      blocks.push({ kind, text: plain(heading[2]) });
      continue;
    }
    const bullet = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/.exec(line);
    if (bullet) { flush(); blocks.push({ kind: 'bullet', text: plain(bullet[1]) }); continue; }
    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}
