/**
 * Writes a PDF with no library: one font (Helvetica), text, bullets, simple tables and page breaks. Output is plain ASCII, so the
 * byte offsets in the cross-reference table are the string offsets and the file can be written as text. Non-ASCII characters are
 * folded to their plain form or dropped, which keeps the file valid everywhere. The layout is a plain top-to-bottom flow; a
 * "slides" layout puts each heading on a new landscape page.
 */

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
