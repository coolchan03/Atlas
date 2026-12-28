/**
 * Regression for audit 06: every real PDF export path keeps Unicode text (accents, currency, qualifier), embeds
 * the bundled faces, uses measured line positions inside the page, and keeps the final sentence on the last page.
 * Unsupported glyphs fail loudly instead of being folded to ASCII. Text is read back from reopened PDF bytes.
 */
import RNFS from 'react-native-fs';
import { PDFDocument } from 'pdf-lib';
import { readPageContent, tokenize } from '../../../src/pdfEdit/pdfContent';
import { PdfExportError } from '../../../src/services/pdf/pdfFonts';
import { writePdf } from '../../../src/services/pdf/pdfExport';
import { inspectPdfFonts, validateEmbeddedPdf } from '../../../src/services/pdf/pdfValidation';
import { testPdfFonts } from '../../helpers/pdfFonts';

const base64ToBytes = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, 'base64'));
const MONEY_LINE = 'José — €400 ± 2% was the agreed amount in Zürich.';
const FINAL_LINE = 'The last line stays on the last page at €400 ± 2%.';

function capturePdfWrite(): () => string {
  const write = RNFS.writeFile as unknown as jest.Mock;
  const move = RNFS.moveFile as unknown as jest.Mock;
  const exists = RNFS.exists as unknown as jest.Mock;
  const unlink = RNFS.unlink as unknown as jest.Mock;
  let saved = '';
  write.mockImplementation(async (_path: string, data: string) => { saved = data; });
  move.mockResolvedValue(undefined);
  exists.mockResolvedValue(false);
  unlink.mockResolvedValue(undefined);
  return () => saved;
}

function expectTextInsidePage(doc: PDFDocument, margins: { width: number; height: number; margin: number }): number {
  let drawn = 0;
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    expect(width).toBe(margins.width);
    expect(height).toBe(margins.height);
    const numbers: number[] = [];
    for (const token of tokenize(readPageContent(doc, page))) {
      if (token.t === 'num') numbers.push(token.v);
      if (token.t === 'op' && (token.v === 'Tm' || token.v === 'Td')) {
        const x = numbers[numbers.length - 2];
        const y = numbers[numbers.length - 1];
        expect(x).toBeGreaterThanOrEqual(margins.margin - 0.01);
        expect(x).toBeLessThanOrEqual(margins.width - margins.margin + 0.01);
        expect(y).toBeGreaterThanOrEqual(margins.margin - 0.01);
        expect(y).toBeLessThanOrEqual(margins.height - margins.margin + 0.01);
        drawn += 1;
      }
      if (token.t === 'op') numbers.length = 0;
    }
  }
  return drawn;
}

describe('Unicode PDF export on real export paths', () => {
  it('keeps José — €400 ± 2%, embedded fonts, measured lines and the final sentence in a document PDF', async () => {
    const saved = capturePdfWrite();
    const longParagraph = `The ledger records €400 ± 2% for José in Zürich; “exact” figures stay on every line — ${'and the amount is checked twice. '.repeat(12)}`;
    const markdown = [
      '# Acme Ledger',
      '',
      MONEY_LINE,
      '',
      longParagraph.trim(),
      '',
      '---',
      '',
      '# Final chapter',
      '',
      FINAL_LINE,
    ].join('\n');
    // Production call with no font override: loads the bundled PT Serif faces through the asset reader.
    await writePdf('Acme Ledger', markdown, 'document');
    expect(saved()).toBeTruthy();
    const bytes = base64ToBytes(saved());

    const check = await validateEmbeddedPdf({ bytes, expectedBlocks: ['Acme Ledger', MONEY_LINE, longParagraph.trim(), FINAL_LINE] });
    expect(check.ok).toBe(true);
    expect(check.issues).toEqual([]);
    expect(check.fontsEmbedded).toBe(true);
    expect(check.faces.length).toBeGreaterThanOrEqual(1);
    expect(check.faces.some((face) => face.baseFont.includes('PTSerif'))).toBe(true);
    expect(check.faces.every((face) => face.embedded && face.fontFileBytes > 0)).toBe(true);
    expect(check.fullText).toContain('José — €400 ± 2%');
    expect(check.fullText).toContain('Zürich');
    expect(check.fullText).not.toContain('Jose 400 2%');
    expect(check.pageCount).toBeGreaterThanOrEqual(2);
    expect(check.pageTexts[check.pageTexts.length - 1]).toContain(FINAL_LINE);

    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(inspectPdfFonts(doc).every((face) => face.embedded && face.fontFileBytes > 0)).toBe(true);
    // Every drawn line sits inside the page margins; a long paragraph measures into several lines.
    expect(expectTextInsidePage(doc, { width: 595, height: 842, margin: 56 })).toBeGreaterThanOrEqual(8);
  });

  it('fails loudly for glyphs the bundled font cannot draw instead of dropping them from the output', async () => {
    const write = RNFS.writeFile as unknown as jest.Mock;
    write.mockClear();
    let caught: unknown;
    try {
      await writePdf('Tokyo Ledger', '# Tokyo Ledger\n\nJosé — 東京 €400 ± 2%', 'document', { fonts: testPdfFonts });
    } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(PdfExportError);
    expect((caught as PdfExportError).code).toBe('unsupported-glyph');
    expect((caught as PdfExportError).affectedText).toBe('東京');
    expect((caught as PdfExportError).message).toContain('東京');
    expect((caught as PdfExportError).message).toContain('manuscript is unchanged');
    expect(write).not.toHaveBeenCalled();
  });

  it('keeps the same Unicode, embedded fonts and final slide marker on a landscape slide export', async () => {
    const saved = capturePdfWrite();
    const slideText = `José — €400 ± 2% at Zürich — ${'measured words stay inside the slide margins. '.repeat(5)}`.trim();
    const markdown = [
      '# Café Deck',
      '',
      '## Slide one',
      '',
      MONEY_LINE,
      '',
      '## Slide two',
      '',
      slideText,
      '',
      '## Final slide',
      '',
      'The last line stays on the last slide — €400 ± 2%.',
    ].join('\n');
    await writePdf('Café Deck', markdown, 'slides', { fonts: testPdfFonts });
    const bytes = base64ToBytes(saved());
    const check = await validateEmbeddedPdf({
      bytes,
      expectedBlocks: ['Café Deck', MONEY_LINE, slideText, 'The last line stays on the last slide — €400 ± 2%.'],
    });
    expect(check.ok).toBe(true);
    expect(check.fontsEmbedded).toBe(true);
    expect(check.faces.some((face) => face.baseFont.includes('PTSerif'))).toBe(true);
    expect(check.fullText).toContain('José — €400 ± 2%');
    expect(check.fullText).not.toContain('Jose 400 2%');
    expect(check.pageTexts[check.pageTexts.length - 1]).toContain('The last line stays on the last slide — €400 ± 2%.');
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(expectTextInsidePage(doc, { width: 842, height: 595, margin: 48 })).toBeGreaterThanOrEqual(8);
  });
});
