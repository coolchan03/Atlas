/* eslint-disable max-params */
/**
 * Builds the PDF export of a presentation with pdf-lib, so every platform can export without the Android-only
 * native module. Pages are 16:9 (960 x 540 pt) and follow the same three basic layouts as the native writer:
 * title, content bullets and closing. Pure apart from pdf-lib; no files or native calls.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { basicLayouts, cleanPresentationSlides, type PresentationSlide, type PresentationTemplate } from './presentationTemplates';

const W = 960;
const H = 540;
type Rgb = ReturnType<typeof rgb>;

/** A template colour (hex without #) as a pdf-lib colour. Pure. */
export function pdfColour(hex: string, fallback = '111827'): Rgb {
  const clean = String(hex ?? '').replace(/^#/, '');
  const value = /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
  return rgb(parseInt(value.slice(0, 2), 16) / 255, parseInt(value.slice(2, 4), 16) / 255, parseInt(value.slice(4, 6), 16) / 255);
}

/** Standard PDF fonts cover WinAnsi; replace unsupported marks so drawing text never throws. Pure. */
export function pdfSafeText(value: unknown): string {
  const text = String(value ?? '').replace(/\r\n?/g, '\n');
  let out = '';
  for (const ch of text) {
    if (ch === '\n' || ch === '\t') { out += ' '; continue; }
    if (ch === '\u2018' || ch === '\u2019') { out += "'"; continue; }
    if (ch === '\u201C' || ch === '\u201D') { out += '"'; continue; }
    if (ch === '\u2013' || ch === '\u2014' || ch === '\u2022' || ch === '\u00B7') { out += '-'; continue; }
    if (ch === '\u2026') { out += '...'; continue; }
    const code = ch.codePointAt(0) ?? 63;
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) out += ch;
    else out += '?';
  }
  return out;
}

/** Splits text into lines that fit `maxWidth`, keeping explicit paragraph breaks. Pure. */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of pdfSafeText(text).split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let line = '';
    for (let word of words) {
      while (font.widthOfTextAtSize(word, size) > maxWidth && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth) cut -= 1;
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) { lines.push(line); line = word; }
      else line = candidate;
    }
    if (line) lines.push(line);
  }
  return lines;
}

interface TextOptions {
  x: number; top: number; width: number; size: number; colour: Rgb; font: PDFFont; maxLines: number; lineFactor?: number;
  /** When set, a line that would run below this top-based edge is left out. */
  bottom?: number;
}

/** Draws wrapped text from a top-based position and returns the next top position. */
function drawText(page: PDFPage, text: string, o: TextOptions): number {
  const factor = o.lineFactor ?? 1.34;
  const lines = wrapText(text, o.font, o.size, o.width).slice(0, o.maxLines);
  let top = o.top;
  for (const line of lines) {
    if (o.bottom !== undefined && top + o.size > o.bottom) break;
    if (line) page.drawText(line, { x: o.x, y: H - top, size: o.size, font: o.font, color: o.colour });
    top += o.size * factor;
  }
  return top;
}

/** Draws one basic layout slide onto a page. */
function drawSlide(page: PDFPage, slide: PresentationSlide, template: PresentationTemplate, number: number,
  regular: PDFFont, bold: PDFFont): void {
  const background = pdfColour(template.background, 'FFFFFF');
  const foreground = pdfColour(template.foreground, '111827');
  const secondary = pdfColour(template.secondary, '64748B');
  const accent = pdfColour(template.accent, '2563EB');
  const panel = pdfColour(template.panel, 'F1F5F9');
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: background });
  const title = (slide.title ?? '').slice(0, 140);
  const subtitle = (slide.subtitle ?? '').slice(0, 260);
  if (slide.layout === 'title') {
    page.drawRectangle({ x: 54, y: H - 105, width: 851, height: 13, color: accent });
    const afterTitle = drawText(page, title, { x: 59, top: 196, width: 840, size: 49, colour: foreground, font: bold, maxLines: 3 });
    drawText(page, subtitle, { x: 60, top: Math.max(314, afterTitle + 12), width: 820, size: 26, colour: secondary, font: regular, maxLines: 4, bottom: H - 24 });
  } else if (slide.layout === 'closing') {
    page.drawRectangle({ x: 59, y: H - 165, width: 747, height: 17, color: accent });
    const afterTitle = drawText(page, title, { x: 64, top: 252, width: 840, size: 49, colour: foreground, font: bold, maxLines: 3 });
    drawText(page, subtitle, { x: 65, top: Math.max(362, afterTitle + 12), width: 820, size: 26, colour: secondary, font: regular, maxLines: 4, bottom: H - 24 });
  } else {
    page.drawRectangle({ x: 55, y: H - 107, width: 12, height: 66, color: accent });
    const afterTitle = drawText(page, title, { x: 79, top: 54, width: 800, size: 32, colour: foreground, font: bold, maxLines: 2 });
    if (subtitle.trim()) drawText(page, subtitle, { x: 79, top: Math.max(126, afterTitle + 2), width: 820, size: 17, colour: secondary, font: regular, maxLines: 2, bottom: 166 });
    page.drawRectangle({ x: 61, y: H - 485, width: 838, height: 315, color: panel });
    const bullets = slide.bullets.slice(0, 9);
    let top = 194;
    if (!bullets.length) drawText(page, 'Add your main points', { x: 86, top, width: 750, size: 23, colour: foreground, font: regular, maxLines: 2, bottom: 486 });
    for (const bullet of bullets) {
      if (top > 468) break;
      top = drawText(page, `-  ${bullet.slice(0, 260)}`, { x: 86, top, width: 758, size: 22, colour: foreground, font: regular, maxLines: 2, bottom: 486 }) + 9;
    }
  }
  const numberText = String(number);
  page.drawText(numberText, { x: W - 51 - regular.widthOfTextAtSize(numberText, 12), y: H - 523, size: 12, font: regular, color: secondary });
}

/** Builds a PDF for the slides. Throws when there are no slides. */
export async function generatePdfBytes(slides: PresentationSlide[], template: PresentationTemplate): Promise<Uint8Array> {
  const safe = cleanPresentationSlides(slides);
  if (!safe.length) throw new Error('Add a slide first.');
  const doc = await PDFDocument.create();
  doc.setTitle('Atlantis Presentation');
  doc.setCreator('Atlantis');
  doc.setProducer('Atlantis Presentation Studio');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  basicLayouts(safe).forEach((slide, index) => {
    const page = doc.addPage([W, H]);
    drawSlide(page, slide, template, index + 1, regular, bold);
  });
  return doc.save();
}
