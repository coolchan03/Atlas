import fs from 'fs';
import path from 'path';
import RNFS from 'react-native-fs';
import { PDFDocument } from 'pdf-lib';
import { readPageContent, tokenize } from '../../../src/pdfEdit/pdfContent';
import { buildEmbeddedPdfBytes, markdownToBlocks } from '../../../src/services/pdf/pdfWriter';
import { loadPdfFontSet, PdfExportError } from '../../../src/services/pdf/pdfFonts';
import { inspectPdfFonts, validateEmbeddedPdf } from '../../../src/services/pdf/pdfValidation';
import { writePdf } from '../../../src/services/pdf/pdfExport';
import { testPdfFonts } from '../../helpers/pdfFonts';

const base64ToBytes = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, 'base64'));
const bytesToBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

describe('embedded PDF export', () => {
  it('embeds every used face and keeps Unicode text through a reopen', async () => {
    const markdown = [
      '# Café “Ledger” — Привет',
      '',
      'Mara paid **€12** for the ﬁnal “office” key.',
      '',
      '| Name | Value |',
      '|---|---|',
      '| Łódź | 12 |',
      '',
      '---',
      '',
      '## Final chapter',
      '',
      'The last line stays on the last page.',
    ].join('\n');
    const blocks = markdownToBlocks(markdown);
    const built = await buildEmbeddedPdfBytes(blocks, 'Café Ledger', 'document', await loadPdfFontSet(testPdfFonts));
    expect(built.pageCount).toBe(2);
    expect(built.pageWidth).toBe(595);
    expect(built.pageHeight).toBe(842);
    const check = await validateEmbeddedPdf({ bytes: built.bytes, expectedBlocks: built.usedText });
    expect(check.ok).toBe(true);
    expect(check.issues).toEqual([]);
    expect(check.fontsEmbedded).toBe(true);
    expect(check.faces.length).toBeGreaterThanOrEqual(1);
    expect(check.faces.every((face) => face.embedded && face.fontFileBytes > 0)).toBe(true);
    expect(check.faces.some((face) => face.baseFont.includes('PTSerif'))).toBe(true);
    expect(check.fullText).toContain('Café “Ledger” — Привет');
    expect(check.fullText).toContain('€12');
    // Shaping turns "office" into its ﬁ ligature glyph; compatibility normalization maps it back.
    expect(check.fullText.normalize('NFKC')).toContain('final “office”');
    expect(check.fullText).toContain('ﬁnal');
    expect(check.fullText).toContain('The last line stays on the last page.');
    expect(check.pageTexts[0]).toContain('Café');
    expect(check.pageTexts[1]).toContain('last page');
  });

  it('verifies margins and line breaks from text positions, and keeps slide pages landscape', async () => {
    const blocks = markdownToBlocks('# Slide one\n\n## Slide two\n\nLong paragraph '.repeat(20));
    const built = await buildEmbeddedPdfBytes(blocks, 'Deck', 'slides', await loadPdfFontSet(testPdfFonts));
    const doc = await PDFDocument.load(built.bytes, { updateMetadata: false });
    expect(doc.getPages().length).toBeGreaterThan(1);
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      expect(width).toBe(842);
      expect(height).toBe(595);
      const content = readPageContent(doc, page);
      const tokens = tokenize(content);
      const numbers: number[] = [];
      let lines = 0;
      for (const token of tokens) {
        if (token.t === 'num') numbers.push(token.v);
        if (token.t === 'op' && (token.v === 'Tm' || token.v === 'Td')) {
          const x = token.v === 'Tm' ? numbers[numbers.length - 2] : numbers[numbers.length - 2];
          const y = token.v === 'Tm' ? numbers[numbers.length - 1] : numbers[numbers.length - 1];
          expect(x).toBeGreaterThanOrEqual(48);
          expect(x).toBeLessThan(width - 48);
          expect(y).toBeGreaterThanOrEqual(48);
          expect(y).toBeLessThan(height - 48);
          lines += 1;
        }
        if (token.t === 'op') numbers.length = 0;
      }
      expect(lines).toBeGreaterThan(0);
    }
    const check = await validateEmbeddedPdf({ bytes: built.bytes, expectedBlocks: ['Slide one', 'Slide two', 'Long paragraph'] });
    expect(check.ok).toBe(true);
    expect(check.pageTexts[0].startsWith('Slide one')).toBe(true);
  });

  it('rejects unsupported text with the affected snippet and embeds nothing else silently', async () => {
    const blocks = markdownToBlocks('# Title\n\nThis has 中文 text that PT Serif cannot draw.');
    await expect(buildEmbeddedPdfBytes(blocks, 'Title', 'document', await loadPdfFontSet(testPdfFonts)))
      .rejects.toMatchObject({ code: 'unsupported-glyph' });
    let caught: unknown;
    try { await buildEmbeddedPdfBytes(blocks, 'Title', 'document', await loadPdfFontSet(testPdfFonts)); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(PdfExportError);
    expect((caught as PdfExportError).affectedText).toContain('中文');
  });

  it('fails before writing when the bundled fonts are unavailable', async () => {
    const mockWrite = RNFS.writeFile as unknown as jest.Mock;
    mockWrite.mockClear();
    await expect(writePdf('Book', '# Book\n\nText.', 'document', { readAsset: async () => { throw new Error('missing asset'); } }))
      .rejects.toMatchObject({ code: 'fonts-unavailable' });
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it('writes embedded bytes on the real writePdf path and keeps the old file when replacement fails', async () => {
    const write = RNFS.writeFile as unknown as jest.Mock;
    const move = RNFS.moveFile as unknown as jest.Mock;
    const exists = RNFS.exists as unknown as jest.Mock;
    const unlink = RNFS.unlink as unknown as jest.Mock;
    write.mockClear(); move.mockClear(); unlink.mockClear();
    exists.mockResolvedValue(false);
    let saved = '';
    write.mockImplementation(async (_path: string, data: string) => { saved = data; });
    move.mockResolvedValue(undefined);
    await writePdf('Café Report', '# Café Report\n\nBody text with “quotes” and ﬁnal.', 'document', { fonts: testPdfFonts });
    expect(saved).toBeTruthy();
    const bytes = base64ToBytes(saved);
    const check = await validateEmbeddedPdf({ bytes, expectedBlocks: ['Café Report', 'Body text with “quotes” and ﬁnal.'] });
    expect(check.ok).toBe(true);
    expect(check.fontsEmbedded).toBe(true);
    const reopened = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(inspectPdfFonts(reopened).every((face) => face.embedded)).toBe(true);

    // Existing target: back it up first. If the second move fails, restore the backup.
    exists.mockResolvedValue(true);
    const calls: Array<[string, string]> = [];
    move.mockImplementation(async (from: string, to: string) => {
      calls.push([from, to]);
      if (calls.length === 2) throw new Error('disk full');
    });
    await expect(writePdf('Café Report', '# Café Report\n\nNew body.', 'document', { fonts: testPdfFonts })).rejects.toThrow(/could not be saved/);
    expect(calls[0][1].endsWith('.bak')).toBe(true);
    expect(calls[2][0]).toBe(calls[0][1]);
    expect(calls[2][1]).toBe(calls[0][0]);
    expect(unlink).toHaveBeenCalledWith(expect.stringContaining('.tmp'));
    expect(bytesToBase64(bytes).length).toBeGreaterThan(1000);
  });

  (process.env.ATLAS_PDF_ARTIFACT_DIR ? it : it.skip)('writes a CI sample PDF and manifest for the independent parser', async () => {
    const dir = process.env.ATLAS_PDF_ARTIFACT_DIR as string;
    fs.mkdirSync(dir, { recursive: true });
    const markdown = [
      '# Café “Ledger” — Привет',
      '',
      'Mara paid **€12** for the ﬁnal “office” key.',
      '',
      'Łódź keeps a steady record of every delivery in the cold season.',
      '',
      '# Final chapter',
      '',
      'The last line stays on the last page.',
    ].join('\n');
    const blocks = markdownToBlocks(markdown);
    const built = await buildEmbeddedPdfBytes(blocks, 'Café Ledger', 'document', await loadPdfFontSet(testPdfFonts));
    const check = await validateEmbeddedPdf({ bytes: built.bytes, expectedBlocks: built.usedText });
    expect(check.ok).toBe(true);
    fs.writeFileSync(path.join(dir, 'sample.pdf'), Buffer.from(built.bytes));
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
      pageCount: built.pageCount,
      expectedText: check.fullText,
      orderedSnippets: ['Café “Ledger” — Привет', '€12', 'Łódź keeps a steady record', 'Final chapter', 'The last line stays on the last page.'],
      finalMarker: 'The last line stays on the last page.',
    }, null, 2));
  });
});
