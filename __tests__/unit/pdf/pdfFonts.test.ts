import fs from 'node:fs';
import path from 'node:path';
import {
  assertTextSupported, clearPdfFontCache, findUnsupportedCharacters, loadPdfFontSet, PdfExportError, PDF_FONT_ASSETS,
} from '../../../src/services/pdf/pdfFonts';
import { testPdfFonts } from '../../helpers/pdfFonts';

const FONT_DIR = path.resolve(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main', 'assets', 'fonts');

describe('bundled PDF fonts', () => {
  beforeEach(() => clearPdfFontCache());

  it('loads all three licensed PT Serif faces through the asset reader', async () => {
    const seen: string[] = [];
    const fonts = await loadPdfFontSet(undefined, async (assetPath) => {
      seen.push(assetPath);
      return fs.readFileSync(path.join(FONT_DIR, path.basename(assetPath))).toString('base64');
    });
    expect(seen).toEqual([PDF_FONT_ASSETS.regular, PDF_FONT_ASSETS.bold, PDF_FONT_ASSETS.italic]);
    expect(fonts.regular.length).toBeGreaterThan(100000);
    expect(fonts.bold.length).toBeGreaterThan(100000);
    expect(fonts.italic.length).toBeGreaterThan(100000);
    expect(fonts.regular).not.toEqual(fonts.bold);
  });

  it('reports a clear error when a bundled face is missing or empty', async () => {
    await expect(loadPdfFontSet(undefined, async () => '')).rejects.toMatchObject({ code: 'fonts-unavailable' });
    await expect(loadPdfFontSet(undefined, async () => { throw new Error('asset missing'); })).rejects.toMatchObject({ code: 'fonts-unavailable' });
  });

  it('rejects damaged font bytes instead of falling back to a non-embedded font', async () => {
    let caught: unknown;
    try {
      await loadPdfFontSet({ regular: new Uint8Array([1, 2, 3]), bold: testPdfFonts.bold, italic: testPdfFonts.italic });
    } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(PdfExportError);
    expect((caught as PdfExportError).code).toBe('fonts-invalid');
  });

  it('accepts accents, curly punctuation, ligatures and Cyrillic', () => {
    expect(() => assertTextSupported('“Café”—Zürich… Łódź; ﬁnal.', testPdfFonts.regular!)).not.toThrow();
    expect(() => assertTextSupported('Привет, мир!', testPdfFonts.regular!)).not.toThrow();
    expect(findUnsupportedCharacters('Привет, мир!', testPdfFonts.regular!).characters).toEqual([]);
  });

  it('reports the affected text for unsupported glyphs', () => {
    expect(() => assertTextSupported('A line with 中文 and 😀 inside it.', testPdfFonts.regular!)).toThrow(/中文/);
    try {
      assertTextSupported('A line with 中文 and 😀 inside it.', testPdfFonts.bold!, 'bold');
      throw new Error('expected a rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(PdfExportError);
      expect((error as PdfExportError).code).toBe('unsupported-glyph');
      expect((error as PdfExportError).message).toContain('中文');
      expect((error as PdfExportError).affectedText).toContain('😀');
      expect((error as PdfExportError).message).toContain('manuscript is unchanged');
    }
  });
});
