/**
 * A small PDF writer for scanned pages: each page is a photo (a JPEG put in as it is, no re-encoding) with the text read from it laid over
 * the page as invisible text, so the PDF can be searched and the text selected. The invisible text is spread over the page line by line, not
 * placed where each word is, so a selection will not line up exactly with the picture. Only Latin text can go in the invisible layer (the
 * standard PDF fonts have no other letters): other characters are left out of the layer, counted, and the picture still shows them.
 */
export interface JpegInfo { width: number; height: number; components: 1 | 3; orientation: number }
export interface ScanPage { jpeg: Uint8Array; text: string }

const isSof = (m: number): boolean => m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m);

/** Size, colour type and the camera's rotation flag of a JPEG, or an error sentence when it is not one Atlas can put in a PDF. */
export function readJpeg(b: Uint8Array): JpegInfo | { error: string } {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return { error: 'This is not a JPEG picture.' };
  let orientation = 1;
  for (let i = 2; i + 4 < b.length;) {
    const marker = b[i + 1];
    if (b[i] !== 0xff) { i++; continue; }
    if (marker === 0xff || marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += marker === 0xff ? 1 : 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78) orientation = exifOrientation(b, i + 10, i + 2 + len);
    if (isSof(marker)) {
      const comps = b[i + 9];
      if (marker > 0xc2) return { error: 'This kind of JPEG is not supported.' };
      if (comps !== 1 && comps !== 3) return { error: 'Only grey or colour JPEG pictures are supported.' };
      return { width: (b[i + 7] << 8) | b[i + 8], height: (b[i + 5] << 8) | b[i + 6], components: comps, orientation };
    }
    i += 2 + len;
  }
  return { error: 'The picture could not be read.' };
}

function exifOrientation(b: Uint8Array, start: number, end: number): number {
  const little = b[start] === 0x49;
  const u16 = (o: number): number => (little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o: number): number => (little ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
  const ifd = start + u32(start + 4);
  if (ifd + 2 > end) return 1;
  for (let n = u16(ifd), e = ifd + 2; n > 0 && e + 12 <= end; n--, e += 12) if (u16(e) === 0x0112) return u16(e + 8) || 1;
  return 1;
}

const CURLY: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '•': '*' };

/** Text as bytes the standard PDF fonts can show (Latin-1), with how many characters had to be left out. */
export function toLatin(text: string): { bytes: number[]; skipped: number } {
  const bytes: number[] = [];
  let skipped = 0;
  for (const ch of text.replace(/[‘’“”–—…•]/g, (c) => CURLY[c])) {
    const code = ch.charCodeAt(0);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else if (code === 9) bytes.push(0x20);
    else if (code > 0xff) skipped++;
  }
  return { bytes, skipped };
}

const esc = (bytes: number[]): number[] => bytes.flatMap((c) => (c === 0x28 || c === 0x29 || c === 0x5c ? [0x5c, c] : [c]));
const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));
const num = (n: number): string => String(Math.round(n * 100) / 100);

/** The most the page's invisible text may hold (a scan is a page, not a book). */
const MAX_LINES = 150;
const MAX_LINE = 220;

/** Page size in points, fitting the picture inside A4 and keeping its shape. */
const pageSize = (w: number, h: number): { w: number; h: number } => { const k = Math.min(595 / w, 842 / h); return { w: w * k, h: h * k }; };

function contentStream(size: { w: number; h: number }, text: string): { data: number[]; skipped: number } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, MAX_LINES);
  let skipped = 0;
  const out: number[] = [...ascii(`q ${num(size.w)} 0 0 ${num(size.h)} 0 0 cm /Im0 Do Q\n`)];
  const step = (size.h * 0.9) / Math.max(1, lines.length);
  lines.forEach((line, i) => {
    const { bytes, skipped: s } = toLatin(line.slice(0, MAX_LINE));
    skipped += s;
    if (!bytes.length) return;
    const fs = Math.max(6, Math.min(12, step * 0.8));
    const natural = bytes.length * fs * 0.5;
    const tz = Math.max(20, Math.min(400, ((size.w * 0.9) / natural) * 100));
    out.push(...ascii(`BT /F1 ${num(fs)} Tf 3 Tr ${num(tz)} Tz 1 0 0 1 ${num(size.w * 0.05)} ${num(size.h * 0.95 - i * step)} Tm (`), ...esc(bytes), ...ascii(') Tj ET\n'));
  });
  return { data: out, skipped };
}

/** Builds the PDF. Pages whose picture cannot be used make it fail with a sentence saying which. */
export function buildPdf(pages: ScanPage[]): { pdf: Uint8Array; skippedCharacters: number; rotated: number[] } | { error: string } {
  if (!pages.length) return { error: 'Add at least one page.' };
  const chunks: Array<number[] | Uint8Array> = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (c: number[] | Uint8Array): void => { chunks.push(c); length += c.length; };
  const object = (n: number, ...parts: Array<string | Uint8Array | number[]>): void => { offsets[n] = length; push(ascii(`${n} 0 obj\n`)); for (const p of parts) push(typeof p === 'string' ? ascii(p) : p); push(ascii('\nendobj\n')); };
  let skippedCharacters = 0;
  const rotated: number[] = [];
  const total = 3 + pages.length * 3;
  push(ascii('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_p, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  object(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  for (const [i, page] of pages.entries()) {
    const info = readJpeg(page.jpeg);
    if ('error' in info) return { error: `Page ${i + 1}: ${info.error}` };
    if (info.orientation !== 1) rotated.push(i + 1);
    const size = pageSize(info.width, info.height);
    const content = contentStream(size, page.text);
    skippedCharacters += content.skipped;
    const [pageN, contentN, imageN] = [4 + i * 3, 5 + i * 3, 6 + i * 3];
    object(pageN, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(size.w)} ${num(size.h)}] /Resources << /XObject << /Im0 ${imageN} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${contentN} 0 R >>`);
    object(contentN, `<< /Length ${content.data.length} >>\nstream\n`, content.data, '\nendstream');
    object(imageN, `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /${info.components === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`, page.jpeg, '\nendstream');
  }
  const xref = length;
  push(ascii(`xref\n0 ${total + 1}\n0000000000 65535 f \n${Array.from({ length: total }, (_v, k) => `${String(offsets[k + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const pdf = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) { pdf.set(c, at); at += c.length; }
  return { pdf, skippedCharacters, rotated };
}
