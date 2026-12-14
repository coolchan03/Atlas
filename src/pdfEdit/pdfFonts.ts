/**
 * What a PDF font's codes mean: how many bytes make one letter, which letter each code is, and how wide it is. Needed to find
 * words in a page's drawing instructions and to take them out without moving the words around them.
 */
import { Encodings, Font, FontNames } from '@pdf-lib/standard-fonts';
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFStream, type PDFDocument, type PDFObject } from 'pdf-lib';
import { latin1, streamBytes } from './pdfContent';

export interface FontInfo {
  /** Bytes per letter code: 1 for simple fonts, 2 for the Identity fonts most programs embed. */
  bytes: 1 | 2;
  /** How wide a code is, in thousandths of the font size. */
  width: (code: number) => number;
  /** Which letters a code stands for; empty when the font does not say. */
  text: (code: number) => string;
}

type Lookup = (o: PDFObject | undefined) => PDFObject | undefined;

const num = (o: PDFObject | undefined): number | undefined => (o instanceof PDFNumber ? o.asNumber() : undefined);
const nameOf = (o: PDFObject | undefined): string | undefined => (o instanceof PDFName ? o.decodeText() : undefined);

/** WinAnsi codes to letters and glyph names, and glyph names to letters, for fonts that use the standard encoding. */
const WIN_ANSI = new Map<number, { text: string; glyph: string }>();
const BY_GLYPH = new Map<string, string>();
const winAnsi = (Encodings.WinAnsi as unknown as { unicodeMappings: Record<string, [number, string]> }).unicodeMappings;
for (const [point, [code, glyph]] of Object.entries(winAnsi)) {
  const text = String.fromCodePoint(Number(point));
  WIN_ANSI.set(code, { text, glyph });
  BY_GLYPH.set(glyph, text);
}

const STANDARD: Record<string, string> = {
  Helvetica: FontNames.Helvetica, 'Helvetica-Bold': FontNames.HelveticaBold, 'Helvetica-Oblique': FontNames.HelveticaOblique,
  'Helvetica-BoldOblique': FontNames.HelveticaBoldOblique, 'Times-Roman': FontNames.TimesRoman, 'Times-Bold': FontNames.TimesRomanBold,
  'Times-Italic': FontNames.TimesRomanItalic, 'Times-BoldItalic': FontNames.TimesRomanBoldItalic, Courier: FontNames.Courier,
  'Courier-Bold': FontNames.CourierBold, 'Courier-Oblique': FontNames.CourierOblique, 'Courier-BoldOblique': FontNames.CourierBoldOblique,
  Arial: FontNames.Helvetica, 'Arial-Bold': FontNames.HelveticaBold, 'Arial,Bold': FontNames.HelveticaBold, TimesNewRoman: FontNames.TimesRoman,
};

/** Hex digits as a number, and as UTF-16 text. */
const hexNum = (h: string): number => parseInt(h, 16);
function hexText(h: string): string {
  const units: number[] = [];
  for (let i = 0; i + 4 <= h.length; i += 4) units.push(parseInt(h.slice(i, i + 4), 16));
  if (h.length === 2) units.push(parseInt(h, 16));
  return String.fromCharCode(...units);
}

/** Reads a ToUnicode map: the letters each code stands for. */
export function parseToUnicode(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const block of cmap.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? []) {
    for (const m of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(hexNum(m[1]), hexText(m[2]));
  }
  for (const block of cmap.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? []) {
    for (const m of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = hexNum(m[1]);
      const hi = Math.min(hexNum(m[2]), lo + 65535);
      if (m[3].startsWith('[')) {
        [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((d, i) => { if (lo + i <= hi) map.set(lo + i, hexText(d[1])); });
      } else {
        const base = m[3].slice(1, -1);
        const head = base.slice(0, -4);
        const last = parseInt(base.slice(-4) || '0', 16);
        for (let c = lo; c <= hi; c += 1) map.set(c, hexText(head + (last + c - lo).toString(16).padStart(4, '0')));
      }
    }
  }
  return map;
}

function toUnicodeOf(dict: PDFDict, look: Lookup): Map<number, string> | null {
  const stream = look(dict.get(PDFName.of('ToUnicode')));
  if (!(stream instanceof PDFStream)) return null;
  try { return parseToUnicode(latin1(streamBytes(stream))); } catch { return null; }
}

/** The widths of a CID font: its default and its W list, [first [w w ...]] or [first last w]. */
function cidWidths(desc: PDFDict, look: Lookup): (code: number) => number {
  const dw = num(look(desc.get(PDFName.of('DW')))) ?? 1000;
  const map = new Map<number, number>();
  const w = look(desc.get(PDFName.of('W')));
  const items = w instanceof PDFArray ? w.asArray().map((x) => look(x)) : [];
  for (let i = 0; i < items.length;) {
    const first = num(items[i]);
    const second = items[i + 1];
    if (first === undefined) break;
    if (second instanceof PDFArray) {
      second.asArray().forEach((x, k) => { const v = num(look(x)); if (v !== undefined) map.set(first + k, v); });
      i += 2;
    } else {
      const last = num(second);
      const v = num(items[i + 2]);
      if (last === undefined || v === undefined) break;
      for (let c = first; c <= Math.min(last, first + 65535); c += 1) map.set(c, v);
      i += 3;
    }
  }
  return (code) => map.get(code) ?? dw;
}

function type0(dict: PDFDict, look: Lookup): FontInfo | null {
  const encoding = nameOf(look(dict.get(PDFName.of('Encoding'))));
  if (encoding !== 'Identity-H' && encoding !== 'Identity-V') return null;
  const kids = look(dict.get(PDFName.of('DescendantFonts')));
  const desc = kids instanceof PDFArray ? look(kids.get(0)) : undefined;
  const unicode = toUnicodeOf(dict, look);
  if (!(desc instanceof PDFDict) || !unicode) return null;
  return { bytes: 2, width: cidWidths(desc, look), text: (c) => unicode.get(c) ?? '' };
}

/** A simple font's letters: its own map, then any Differences, then the standard encoding. */
function simpleText(dict: PDFDict, look: Lookup): (code: number) => string {
  const unicode = toUnicodeOf(dict, look);
  const diffs = new Map<number, string>();
  const enc = look(dict.get(PDFName.of('Encoding')));
  const list = enc instanceof PDFDict ? look(enc.get(PDFName.of('Differences'))) : undefined;
  if (list instanceof PDFArray) {
    let code = 0;
    for (const item of list.asArray().map((x) => look(x))) {
      const n = num(item);
      if (n !== undefined) code = n;
      else { const g = nameOf(item); if (g) { diffs.set(code, g); code += 1; } }
    }
  }
  return (c) => unicode?.get(c) ?? (diffs.has(c) ? BY_GLYPH.get(diffs.get(c) as string) ?? '' : WIN_ANSI.get(c)?.text ?? '');
}

/** A simple font's widths: its Widths list, else the metrics of the standard font it names. */
function simpleWidths(dict: PDFDict, look: Lookup): (code: number) => number {
  const widths = look(dict.get(PDFName.of('Widths')));
  const first = num(look(dict.get(PDFName.of('FirstChar')))) ?? 0;
  const descriptor = look(dict.get(PDFName.of('FontDescriptor')));
  const missing = descriptor instanceof PDFDict ? num(look(descriptor.get(PDFName.of('MissingWidth')))) ?? 0 : 0;
  if (widths instanceof PDFArray) {
    const list = widths.asArray().map((x) => num(look(x)) ?? missing);
    return (c) => list[c - first] ?? missing;
  }
  const base = (nameOf(look(dict.get(PDFName.of('BaseFont')))) ?? '').replace(/^[A-Z]{6}\+/, '');
  const standard = STANDARD[base];
  if (!standard) return () => 500;
  const metrics = Font.load(standard as FontNames);
  return (c) => { const g = WIN_ANSI.get(c)?.glyph; return g ? metrics.getWidthOfGlyph(g) ?? 500 : 500; };
}

/** What a font's codes mean, or null for fonts whose letters cannot be known (Type 3, unusual encodings, no letter map). */
export function loadFont(doc: PDFDocument, font: PDFObject | undefined): FontInfo | null {
  const look: Lookup = (o) => (o ? doc.context.lookup(o) : undefined);
  const dict = look(font);
  if (!(dict instanceof PDFDict)) return null;
  const subtype = nameOf(look(dict.get(PDFName.of('Subtype'))));
  if (subtype === 'Type0') return type0(dict, look);
  if (subtype === 'Type1' || subtype === 'TrueType' || subtype === 'MMType1') return { bytes: 1, width: simpleWidths(dict, look), text: simpleText(dict, look) };
  return null;
}
