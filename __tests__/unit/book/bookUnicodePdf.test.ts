/** Audit 06: the 6 by 9 trade PDF path keeps currency, accents, qualifiers and the final sentence. */
import { PDFDocument } from 'pdf-lib';
import { freezeManuscript } from '../../../src/book/manuscript';
import { typesetBookPdf, validateTypesetPdf } from '../../../src/book/bookTypeset';
import { PdfExportError } from '../../../src/services/pdf/pdfFonts';
import { inspectPdfFonts } from '../../../src/services/pdf/pdfValidation';
import { testPdfFonts } from '../../helpers/pdfFonts';

const FIRST_LINE = 'José — €400 ± 2% was the agreed amount in Zürich.';
const FINAL_LINE = 'The last line stays on the last page — €400 ± 2%.';

describe('6x9 book PDF Unicode export', () => {
  it('keeps currency, accents and the final sentence after reopening the PDF', async () => {
    const manuscript = freezeManuscript({
      title: 'The Ledger — José',
      chapters: [{ title: 'Chapter €400', paragraphs: [FIRST_LINE, FINAL_LINE] }],
    });
    const brief = { genre: 'fiction' as const, author: 'Zoë Ångström' };
    const typed = await typesetBookPdf({ manuscript, brief, fonts: testPdfFonts });
    const check = await validateTypesetPdf({ bytes: typed.bytes, manuscript, brief, expected: typed.layout, requireFontEmbedding: true });
    expect(check.ok).toBe(true);
    expect(check.blockingIssues).toEqual([]);
    expect(check.fontsEmbedded).toBe(true);
    expect(check.pageWidth).toBeCloseTo(432, 1);
    expect(check.pageHeight).toBeCloseTo(648, 1);
    expect(check.fullText).toContain(FIRST_LINE);
    expect(check.fullText).toContain(FINAL_LINE);
    expect(check.fullText).not.toContain('Jose 400 2%');
    expect(check.pageTexts[check.pageTexts.length - 1]).toContain(FINAL_LINE);
    const doc = await PDFDocument.load(typed.bytes, { updateMetadata: false });
    const faces = inspectPdfFonts(doc);
    expect(faces.length).toBeGreaterThanOrEqual(1);
    expect(faces.every((face) => face.embedded && face.fontFileBytes > 0)).toBe(true);
    expect(faces.some((face) => face.baseFont.includes('PTSerif'))).toBe(true);
  });

  it('refuses the mixed sample with CJK glyphs instead of silently dropping text', async () => {
    const manuscript = freezeManuscript({
      title: 'Mixed sample',
      chapters: [{ title: 'One', paragraphs: ['José — 東京 €400 ± 2%'] }],
    });
    let caught: unknown;
    try {
      await typesetBookPdf({ manuscript, brief: { genre: 'fiction' }, fonts: testPdfFonts });
    } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(PdfExportError);
    expect((caught as PdfExportError).code).toBe('unsupported-glyph');
    expect((caught as PdfExportError).affectedText).toBe('東京');
    expect((caught as PdfExportError).message).toContain('東京');
    expect((caught as PdfExportError).message).toContain('manuscript is unchanged');
  });
});
