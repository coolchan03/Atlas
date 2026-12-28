/**
 * Reopens a PDF and checks real font embedding and Unicode text. It walks every page font resource,
 * including Type0 descendant fonts, and requires a non-empty FontFile stream for every face.
 */
import {
  PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, type PDFPage,
} from 'pdf-lib';
import { latin1, readPageContent, streamBytes, tokenize } from '../../pdfEdit/pdfContent';

export interface PdfFontFaceInfo {
  resource: string;
  baseFont: string;
  subtype: string;
  embedded: boolean;
  fontFileBytes: number;
  descendant: boolean;
}

function nameText(value: unknown): string {
  if (!value) return '';
  const named = value as { decodeText?: () => string; toString?: () => string };
  if (typeof named.decodeText === 'function') return named.decodeText();
  return typeof named.toString === 'function' ? named.toString() : '';
}

function streamByteLength(doc: PDFDocument, value: unknown): number {
  const resolved = value instanceof PDFStream ? value : doc.context.lookup(value as Parameters<typeof doc.context.lookup>[0]);
  if (resolved instanceof PDFRawStream) return resolved.contents?.length ?? 0;
  if (resolved instanceof PDFStream) {
    try { return streamBytes(resolved).length; } catch { return 0; }
  }
  return 0;
}

function descriptorEmbedding(doc: PDFDocument, dict: PDFDict): { embedded: boolean; fontFileBytes: number } {
  const descriptorObj = dict.lookup(PDFName.of('FontDescriptor'));
  if (!(descriptorObj instanceof PDFDict)) return { embedded: false, fontFileBytes: 0 };
  for (const key of ['FontFile', 'FontFile2', 'FontFile3']) {
    if (!descriptorObj.has(PDFName.of(key))) continue;
    const bytes = streamByteLength(doc, descriptorObj.get(PDFName.of(key)));
    if (bytes > 0) return { embedded: true, fontFileBytes: bytes };
  }
  return { embedded: false, fontFileBytes: 0 };
}

function faceFromDict(doc: PDFDocument, dict: PDFDict, meta: { resource: string; descendant: boolean }): PdfFontFaceInfo {
  const subtype = nameText(dict.lookup(PDFName.of('Subtype')));
  const baseFont = nameText(dict.lookup(PDFName.of('BaseFont'))) || meta.resource;
  const { embedded, fontFileBytes } = descriptorEmbedding(doc, dict);
  return { resource: meta.resource, baseFont, subtype, embedded, fontFileBytes, descendant: meta.descendant };
}

/** Every font face referenced by any page, with descendant fonts included. */
export function inspectPdfFonts(doc: PDFDocument): PdfFontFaceInfo[] {
  const faces: PdfFontFaceInfo[] = [];
  const seen = new Set<string>();
  for (const page of doc.getPages()) {
    const fontDict = page.node.Resources()?.lookup(PDFName.of('Font'));
    if (!(fontDict instanceof PDFDict)) continue;
    for (const [key, fontRef] of fontDict.entries()) {
      const resource = nameText(key);
      const font = doc.context.lookup(fontRef);
      if (!(font instanceof PDFDict)) continue;
      const subtype = nameText(font.lookup(PDFName.of('Subtype')));
      if (subtype === 'Type0') {
        const descendants = font.lookup(PDFName.of('DescendantFonts'));
        let found = false;
        if (descendants instanceof PDFArray) {
          for (let i = 0; i < descendants.size(); i += 1) {
            const child = doc.context.lookup(descendants.get(i));
            if (!(child instanceof PDFDict)) continue;
            found = true;
            const face = faceFromDict(doc, child, { resource, descendant: true });
            const id = `${face.baseFont}|${face.subtype}|${face.fontFileBytes}`;
            if (!seen.has(id)) { seen.add(id); faces.push(face); }
          }
        }
        if (!found) {
          const face = faceFromDict(doc, font, { resource, descendant: false });
          const id = `${face.baseFont}|${face.subtype}|${face.fontFileBytes}`;
          if (!seen.has(id)) { seen.add(id); faces.push(face); }
        }
        continue;
      }
      const face = faceFromDict(doc, font, { resource, descendant: false });
      const id = `${face.baseFont}|${face.subtype}|${face.fontFileBytes}`;
      if (!seen.has(id)) { seen.add(id); faces.push(face); }
    }
  }
  return faces;
}

function utf16be(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const padded = clean.length % 4 === 0 ? clean : clean.padEnd(clean.length + (4 - (clean.length % 4)), '0');
  let out = '';
  for (let i = 0; i < padded.length; i += 4) out += String.fromCharCode(parseInt(padded.slice(i, i + 4), 16));
  return out;
}

function codeKey(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  const trimmed = clean.replace(/^0+/, '');
  return trimmed || '0';
}

interface CMap { map: Map<string, string>; bytesPerCode: number }

function parseToUnicode(source: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const block of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(codeKey(pair[1]), utf16be(pair[2]));
    }
  }
  for (const block of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const line of block[1].split(/\r?\n/)) {
      const range = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/.exec(line);
      if (!range) continue;
      const start = parseInt(range[1], 16);
      const end = Math.min(parseInt(range[2], 16), start + 65535);
      if (range[3] !== undefined) {
        const base = utf16be(range[3]);
        const codePoints = Array.from(base).map((c) => c.codePointAt(0) ?? 0);
        for (let code = start; code <= end; code += 1) {
          const next = [...codePoints];
          next[next.length - 1] = (next[next.length - 1] ?? 0) + (code - start);
          map.set(codeKey(code.toString(16)), String.fromCodePoint(...next));
        }
      } else if (range[4] !== undefined) {
        const dests = [...range[4].matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => utf16be(m[1]));
        for (let code = start; code <= end && code - start < dests.length; code += 1) {
          map.set(codeKey(code.toString(16)), dests[code - start]);
        }
      }
    }
  }
  return map;
}

function cmapFor(doc: PDFDocument, font: PDFDict, subtype: string): CMap {
  const bytesPerCode = subtype === 'Type0' ? 2 : 1;
  const toUnicodeObj = font.lookup(PDFName.of('ToUnicode'));
  const stream = toUnicodeObj instanceof PDFStream ? toUnicodeObj : doc.context.lookup(toUnicodeObj as Parameters<typeof doc.context.lookup>[0]);
  if (stream instanceof PDFStream) {
    try {
      return { map: parseToUnicode(latin1(streamBytes(stream))), bytesPerCode };
    } catch { /* fall through to empty map */ }
  }
  return { map: new Map(), bytesPerCode };
}

function decodeString(bytes: number[], cmap: CMap): string {
  const width = cmap.bytesPerCode;
  let out = '';
  for (let i = 0; i < bytes.length; i += width) {
    const chunk = bytes.slice(i, i + width);
    const hex = chunk.map((b) => b.toString(16).padStart(2, '0')).join('');
    const mapped = cmap.map.get(codeKey(hex));
    if (mapped !== undefined) out += mapped;
    else if (width === 1) out += String.fromCharCode(chunk[0] ?? 0);
    else out += String.fromCharCode(((chunk[0] ?? 0) << 8) | (chunk[1] ?? 0));
  }
  return out;
}

function pageFontMaps(doc: PDFDocument, page: PDFPage): Map<string, CMap> {
  const maps = new Map<string, CMap>();
  const fontDict = page.node.Resources()?.lookup(PDFName.of('Font'));
  if (!(fontDict instanceof PDFDict)) return maps;
  for (const [key, ref] of fontDict.entries()) {
    const font = doc.context.lookup(ref);
    if (!(font instanceof PDFDict)) continue;
    const subtype = nameText(font.lookup(PDFName.of('Subtype')));
    maps.set(nameText(key), cmapFor(doc, font, subtype));
  }
  return maps;
}

/** Reads a page's visible Unicode text from its content stream and font ToUnicode maps. */
export function extractUnicodePageText(doc: PDFDocument, page: PDFPage): string {
  const maps = pageFontMaps(doc, page);
  const tokens = tokenize(readPageContent(doc, page));
  const pieces: string[] = [];
  let current: CMap = maps.values().next().value ?? { map: new Map(), bytesPerCode: 1 };
  let operands: Array<{ t: string; v?: unknown; bytes?: number[]; items?: Array<{ t: string; bytes?: number[] }> }> = [];
  const emit = (str: { bytes?: number[] } | undefined): void => {
    if (!str?.bytes) return;
    const decoded = decodeString(str.bytes, current);
    if (decoded) pieces.push(decoded);
  };
  for (const token of tokens) {
    if (token.t === 'op') {
      if (token.v === 'Tf') {
        const fontName = [...operands].reverse().find((item) => item.t === 'name');
        if (fontName && typeof fontName.v === 'string') current = maps.get(fontName.v) ?? current;
      } else if (token.v === 'Tj' || token.v === "'" || token.v === '"') {
        emit([...operands].reverse().find((item) => item.t === 'str') as { bytes?: number[] } | undefined);
      } else if (token.v === 'TJ') {
        const arr = [...operands].reverse().find((item) => item.t === 'arr');
        for (const item of arr?.items ?? []) if (item.t === 'str') emit(item);
      }
      operands = [];
    } else if (token.t === 'name') operands.push({ t: 'name', v: token.v });
    else if (token.t === 'num') operands.push({ t: 'num', v: token.v });
    else if (token.t === 'str') operands.push({ t: 'str', bytes: token.bytes });
    else if (token.t === 'arr') operands.push({ t: 'arr', items: token.items.filter((item) => item.t === 'str' || item.t === 'num').map((item) => item.t === 'str' ? { t: 'str', bytes: item.bytes } : { t: 'num' }) });
  }
  return pieces.join(' ');
}

export interface EmbeddedPdfValidation {
  ok: boolean;
  issues: Array<{ code: string; message: string }>;
  faces: PdfFontFaceInfo[];
  fontsEmbedded: boolean;
  pageCount: number;
  pageTexts: string[];
  fullText: string;
}

// NFKC folds ligatures such as U+FB01 to their letters, so shaped glyphs compare equal to the manuscript.
const comparable = (text: string): string => String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

/**
 * Independent reopen check for exported PDFs: every used face must have embedded font bytes,
 * and every expected text block must appear in the extracted Unicode text.
 */
export async function validateEmbeddedPdf(input: {
  bytes: Uint8Array;
  expectedBlocks?: string[];
  requireFontEmbedding?: boolean;
}): Promise<EmbeddedPdfValidation> {
  const issues: Array<{ code: string; message: string }> = [];
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(input.bytes, { updateMetadata: false });
  } catch (error) {
    return {
      ok: false, issues: [{ code: 'unreadable', message: `The PDF could not be reopened: ${(error as Error)?.message || String(error)}` }],
      faces: [], fontsEmbedded: false, pageCount: 0, pageTexts: [], fullText: '',
    };
  }
  const faces = inspectPdfFonts(doc);
  const fontsEmbedded = faces.length > 0 && faces.every((face) => face.embedded && face.fontFileBytes > 0);
  if (!faces.length) issues.push({ code: 'fonts', message: 'The PDF has no font resources.' });
  if (!fontsEmbedded && faces.length && input.requireFontEmbedding !== false) {
    issues.push({
      code: 'fonts-not-embedded',
      message: `These PDF font faces do not have embedded font streams: ${faces.filter((f) => !f.embedded || f.fontFileBytes <= 0).map((f) => f.baseFont).join(', ')}.`,
    });
  }
  const pages = doc.getPages();
  const pageTexts = pages.map((page) => extractUnicodePageText(doc, page));
  const fullText = pageTexts.join('\n');
  const normalizedFull = comparable(fullText);
  const expectedBlocks = input.expectedBlocks ?? [];
  const missing = expectedBlocks.find((block) => {
    const wanted = comparable(block);
    return wanted.length > 0 && !normalizedFull.includes(wanted);
  });
  if (missing !== undefined) {
    issues.push({ code: 'text-mismatch', message: `The reopened PDF does not contain the expected text: "${missing.slice(0, 60)}".` });
  }
  if (!comparable(fullText)) issues.push({ code: 'text', message: 'The PDF has no selectable Unicode text.' });
  return { ok: issues.length === 0, issues, faces, fontsEmbedded, pageCount: pages.length, pageTexts, fullText };
}
