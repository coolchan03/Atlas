/* eslint-disable complexity, no-control-regex -- PDF layout handles blocks, wrapping, fonts and page limits in one place; control characters are stripped from text. */
/**
 * Real Unicode PDF writer built on pdf-lib + fontkit with the bundled PT Serif faces.
 * Supported scripts (accented Latin, Cyrillic and other glyphs in the bundled face) are embedded as a subset
 * with real ToUnicode maps, so text stays selectable. Scripts the bundled face cannot draw (for example Arabic
 * or CJK) fail BEFORE any bytes are produced; nothing is silently turned into boxes or ASCII.
 */
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import * as fontkitModule from '@pdf-lib/fontkit';
import type { Font as FontkitFont } from '@pdf-lib/fontkit';

type FontkitCreate = { create: (buffer: Uint8Array, postscriptName?: string) => FontkitFont };
const fontkit = ((fontkitModule as unknown as { default?: FontkitCreate }).default ?? fontkitModule) as unknown as FontkitCreate;

export type UnicodePdfErrorCode = 'font-unavailable' | 'invalid-font' | 'unsupported-script' | 'no-text' | 'too-large';
export class UnicodePdfError extends Error {
  code: UnicodePdfErrorCode;
  missing: string[];
  constructor(code: UnicodePdfErrorCode, message: string, missing: string[] = []) {
    super(message);
    this.name = 'UnicodePdfError';
    this.code = code;
    this.missing = missing;
  }
}

export const UNICODE_PDF_FONT_ASSETS = { regular: 'fonts/AtlasBook.ttf', bold: 'fonts/AtlasBookBold.ttf' } as const;
export type UnicodePdfFace = keyof typeof UNICODE_PDF_FONT_ASSETS;
export type UnicodePdfAssetReader = (assetPath: string) => Promise<string>;

export interface UnicodePdfBlock {
  text: string;
  style?: 'title' | 'h1' | 'h2' | 'body' | 'bullet';
  /** Starts a new page before this block. */
  pageBreakBefore?: boolean;
}

export interface UnicodePdfOptions {
  title?: string;
  pageSize?: { width: number; height: number };
  margin?: number;
  baseFontSize?: number;
  fonts?: Partial<Record<UnicodePdfFace, Uint8Array>>;
  readAsset?: UnicodePdfAssetReader;
  maxPages?: number;
}

export interface UnicodePdfResult {
  bytes: Uint8Array;
  pageCount: number;
  text: string;
  embeddedFonts: string[];
}

const MAX_TEXT = 200_000;
const MAX_PAGES = 250;

function decodeBase64(base64: string): Uint8Array {
  const clean = String(base64 ?? '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(clean, 'base64'));
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function readBundledFont(assetPath: string): Promise<string> {
  // Lazy require keeps pure Node tests and web builds from loading a native module before it is needed.
  const mod = require('react-native-fs');
  const RNFS = mod?.default ?? mod;
  if (typeof RNFS?.readFileAssets !== 'function') {
    throw new UnicodePdfError('font-unavailable', 'The bundled PDF fonts are not available in this build. Nothing was written.');
  }
  try {
    return await RNFS.readFileAssets(assetPath, 'base64');
  } catch (error) {
    throw new UnicodePdfError('font-unavailable', `The bundled PDF font could not be read: ${(error as Error)?.message || String(error)}`);
  }
}

export async function loadUnicodePdfFont(face: UnicodePdfFace, readAsset: UnicodePdfAssetReader = readBundledFont): Promise<Uint8Array> {
  const asset = UNICODE_PDF_FONT_ASSETS[face];
  let base64 = '';
  try { base64 = await readAsset(asset); } catch (error) {
    if (error instanceof UnicodePdfError) throw error;
    throw new UnicodePdfError('font-unavailable', `The bundled PDF font ${asset} could not be read: ${(error as Error)?.message || String(error)}`);
  }
  if (!base64 || !base64.trim()) throw new UnicodePdfError('font-unavailable', `The bundled PDF font ${asset} is empty. Nothing was written.`);
  const bytes = decodeBase64(base64);
  try {
    const parsed = fontkit.create(bytes);
    if (!parsed || !parsed.numGlyphs) throw new Error('no glyphs');
  } catch (error) {
    throw new UnicodePdfError('invalid-font', `The bundled PDF font ${asset} is damaged: ${(error as Error)?.message || String(error)}`);
  }
  return bytes;
}

const loadedFonts = new WeakMap<Uint8Array, FontkitFont>();
function parseFont(bytes: Uint8Array): FontkitFont {
  const existing = loadedFonts.get(bytes);
  if (existing) return existing;
  let parsed: FontkitFont;
  try { parsed = fontkit.create(bytes); } catch (error) { throw new UnicodePdfError('invalid-font', `The PDF font is damaged: ${(error as Error)?.message || String(error)}`); }
  if (!parsed || !parsed.numGlyphs) throw new UnicodePdfError('invalid-font', 'The PDF font has no glyphs.');
  loadedFonts.set(bytes, parsed);
  return parsed;
}

/** Characters in `text` that the font cannot draw, in first-seen order, with a short snippet. */
export function findMissingGlyphs(text: string, fontBytes: Uint8Array): { missing: string[]; snippet: string } {
  const font = parseFont(fontBytes);
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const char of Array.from(String(text ?? ''))) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 10 || code === 13 || code === 9) continue;
    if (seen.has(char)) continue;
    if (!font.hasGlyphForCodePoint(code)) { seen.add(char); missing.push(char); }
  }
  return { missing, snippet: missing.slice(0, 40).join('') };
}

/** Throws a plain UnicodePdfError when the bundled font cannot draw any character in the text. */
export function assertPdfTextSupported(text: string, fontBytes: Uint8Array): void {
  const found = findMissingGlyphs(text, fontBytes);
  if (!found.missing.length) return;
  throw new UnicodePdfError(
    'unsupported-script',
    `The bundled PDF font cannot show these characters: ${found.missing.slice(0, 16).join(' ')}. Arabic, Hebrew, CJK, Devanagari and other scripts outside the bundled fonts need a font with those letters. Pass those font bytes in options.fonts, or convert the text first. Nothing was written.`,
    found.missing,
  );
}

/** Splits simple Markdown into blocks: # headings, - bullets and paragraphs. Page breaks: --- on its own line. */
export function markdownToUnicodePdfBlocks(markdown: string): UnicodePdfBlock[] {
  const blocks: UnicodePdfBlock[] = [];
  let paragraph: string[] = [];
  let breakNext = false;
  const flush = (): void => {
    if (!paragraph.length) return;
    blocks.push({ text: paragraph.join(' '), style: 'body', ...(breakNext ? { pageBreakBefore: true } : {}) });
    breakNext = false;
    paragraph = [];
  };
  for (const raw of String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^-{3,}$/.test(line)) { flush(); breakNext = true; continue; }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ text: heading[2], style: heading[1].length === 1 ? 'title' : 'h1', ...(breakNext ? { pageBreakBefore: true } : {}) });
      breakNext = false;
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      flush();
      blocks.push({ text: bullet[1], style: 'bullet', ...(breakNext ? { pageBreakBefore: true } : {}) });
      breakNext = false;
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

const isBold = (style: UnicodePdfBlock['style']): boolean => style === 'title' || style === 'h1' || style === 'h2';

function cleanText(text: string): string {
  return String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

function wrapText(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  const out: string[] = [];
  for (const rawLine of text.split('\n')) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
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
    if (line || !words.length) out.push(line);
  }
  return out.filter(Boolean);
}

/**
 * Builds a real PDF from blocks. Fonts are embedded as subsets and text is drawn with measured wrapping.
 * Unsupported glyphs fail with UnicodePdfError before a PDFDocument is created.
 */
export async function buildUnicodePdfBytes(blocks: UnicodePdfBlock[], options: UnicodePdfOptions = {}): Promise<UnicodePdfResult> {
  if (!Array.isArray(blocks) || !blocks.length) throw new UnicodePdfError('no-text', 'There is no text to export to PDF.');
  const cleanBlocks = blocks.map((block) => ({ text: cleanText(block?.text ?? ''), style: block?.style ?? 'body', pageBreakBefore: block?.pageBreakBefore === true }));
  const nonEmpty = cleanBlocks.filter((block) => block.text);
  if (!nonEmpty.length) throw new UnicodePdfError('no-text', 'There is no text to export to PDF.');
  const fullText = nonEmpty.map((block) => block.text).join('\n');
  if (fullText.length > MAX_TEXT) throw new UnicodePdfError('too-large', 'The text is too long to export to PDF safely.');

  const regular = options.fonts?.regular ?? await loadUnicodePdfFont('regular', options.readAsset);
  const bold = options.fonts?.bold ?? await loadUnicodePdfFont('bold', options.readAsset);
  parseFont(regular);
  parseFont(bold);
  assertPdfTextSupported(nonEmpty.filter((block) => !isBold(block.style)).map((block) => block.text).join('\n'), regular);
  assertPdfTextSupported(nonEmpty.filter((block) => isBold(block.style)).map((block) => block.text).join('\n'), bold);

  const pageSize = options.pageSize ?? { width: 595.28, height: 841.89 };
  if (!(pageSize.width > 100 && pageSize.height > 100 && pageSize.width < 10000 && pageSize.height < 10000)) throw new UnicodePdfError('too-large', 'The page size is not valid.');
  const margin = Math.min(Math.max(options.margin ?? 56, 12), Math.min(pageSize.width, pageSize.height) / 3);
  const baseSize = Math.min(Math.max(options.baseFontSize ?? 11, 6), 36);
  const maxPages = Math.min(Math.max(options.maxPages ?? MAX_PAGES, 1), 500);
  const width = pageSize.width - margin * 2;

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const embedded: Record<'regular' | 'bold', PDFFont> = {
    regular: await doc.embedFont(regular, { subset: true }),
    bold: await doc.embedFont(bold, { subset: true }),
  };
  let page: PDFPage = doc.addPage([pageSize.width, pageSize.height]);
  let y = pageSize.height - margin;
  let hasContent = false;
  const newPage = (): void => {
    page = doc.addPage([pageSize.width, pageSize.height]);
    if (doc.getPageCount() > maxPages) throw new UnicodePdfError('too-large', 'The PDF would have too many pages.');
    y = pageSize.height - margin;
    hasContent = false;
  };
  const ensure = (need: number): void => { if (y - need < margin) newPage(); };

  for (const block of nonEmpty) {
    if (block.pageBreakBefore && hasContent) newPage();
    const style = block.style ?? 'body';
    const size = style === 'title' ? Math.max(baseSize * 2, 22) : style === 'h1' ? Math.max(baseSize * 1.7, 18) : style === 'h2' ? Math.max(baseSize * 1.35, 14) : baseSize;
    const font = embedded[isBold(style) ? 'bold' : 'regular'];
    const measure = (value: string): number => font.widthOfTextAtSize(value, size);
    const indent = style === 'bullet' ? 14 : 0;
    const prefix = style === 'bullet' ? '- ' : '';
    const lines = wrapText(`${prefix}${block.text}`, width - indent, measure);
    const lineHeight = size * 1.38;
    for (const line of lines) {
      ensure(lineHeight);
      y -= lineHeight;
      page.drawText(line, { x: margin + indent, y, size, font, color: rgb(0, 0, 0) });
      hasContent = true;
    }
    y -= style === 'body' || style === 'bullet' ? 5 : 9;
  }
  doc.setTitle(cleanText(options.title ?? '') || 'Atlantis document');
  doc.setProducer('Atlantis Unicode PDF writer');
  doc.setCreator('Atlantis');
  const bytes = await doc.save({ useObjectStreams: false });
  const fontName = (value: FontkitFont): string => {
    const name = (value as unknown as { postscriptName?: unknown; fullName?: unknown }).postscriptName ?? (value as unknown as { fullName?: unknown }).fullName;
    return typeof name === 'string' && name.trim() ? name.trim() : 'Embedded font';
  };
  return { bytes, pageCount: doc.getPageCount(), text: fullText, embeddedFonts: [fontName(parseFont(regular)), fontName(parseFont(bold))] };
}

/** Convenience: turns plain text or simple Markdown into a Unicode PDF. */
export async function buildUnicodePdfFromText(text: string, options: UnicodePdfOptions = {}): Promise<UnicodePdfResult> {
  return buildUnicodePdfBytes(markdownToUnicodePdfBlocks(text), options);
}
