/** Real Unicode PDF output: embedded fonts and ToUnicode work for supported scripts, unsupported scripts fail loudly. */
import fs from 'node:fs';
import path from 'node:path';
import { buildUnicodePdfBytes, buildUnicodePdfFromText, findMissingGlyphs, loadUnicodePdfFont, markdownToUnicodePdfBlocks, UnicodePdfError } from '../../../src/deliverables/unicodePdf';
import { validateEmbeddedPdf } from '../../../src/services/pdf/pdfValidation';

const FONT_DIR = path.resolve(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main', 'assets', 'fonts');
const fonts = {
  regular: new Uint8Array(fs.readFileSync(path.join(FONT_DIR, 'AtlasBook.ttf'))),
  bold: new Uint8Array(fs.readFileSync(path.join(FONT_DIR, 'AtlasBookBold.ttf'))),
};
const latin1 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

it('writes a real readable PDF with embedded subsets and a ToUnicode map for accented and Cyrillic text', async () => {
  const firstLine = 'José — €400 ± 2% in Zürich';
  const secondLine = 'Привет, мир! “Точные” цифры — 100%';
  const finalLine = 'The last line stays on the final page — €400 ± 2%.';
  const longLine = `Measured words stay inside the margins — ${'and the ledger is checked twice. '.repeat(18)}`;
  const blocks = [
    { text: 'Café Ledger — Unicode', style: 'title' as const },
    { text: firstLine },
    { text: secondLine, style: 'bullet' as const },
    { text: longLine },
    { text: finalLine, pageBreakBefore: true },
  ];
  const result = await buildUnicodePdfBytes(blocks, { title: 'Café Ledger', fonts });
  expect(result.bytes).toBeInstanceOf(Uint8Array);
  expect(latin1(result.bytes.slice(0, 8))).toMatch(/^%PDF-/);
  const raw = latin1(result.bytes);
  expect(raw).toContain('/ToUnicode');
  expect(raw).toContain('xref');
  expect(raw).toContain('%%EOF');
  expect(result.pageCount).toBeGreaterThanOrEqual(1);
  expect(result.text).toContain(secondLine);

  const check = await validateEmbeddedPdf({ bytes: result.bytes, expectedBlocks: ['Café Ledger — Unicode', firstLine, secondLine, finalLine] });
  expect(check.ok).toBe(true);
  expect(check.issues).toEqual([]);
  expect(check.fontsEmbedded).toBe(true);
  expect(check.faces.some((face) => face.baseFont.includes('PTSerif'))).toBe(true);
  expect(check.fullText).toContain('José — €400 ± 2%');
  expect(check.fullText).toContain('Привет, мир!');
  expect(check.fullText).toContain('“Точные” цифры');
  expect(result.embeddedFonts[0]).toMatch(/PTSerif/);
});

it('fails clearly for Arabic, Hebrew, CJK and Devanagari glyphs instead of drawing empty boxes or ASCII', async () => {
  for (const text of ['مرحبا بالعالم', '東京の会計', 'שלום עולם', 'नमस्ते दुनिया']) {
    let caught: unknown;
    try { await buildUnicodePdfBytes([{ text }], { fonts }); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(UnicodePdfError);
    expect((caught as UnicodePdfError).code).toBe('unsupported-script');
    expect((caught as UnicodePdfError).missing.length).toBeGreaterThan(0);
    expect((caught as UnicodePdfError).message).toMatch(/cannot show these characters/);
    expect(findMissingGlyphs(text, fonts.regular).missing.length).toBeGreaterThan(0);
  }
});

it('rejects empty text, oversized text, bad fonts and missing assets clearly', async () => {
  await expect(buildUnicodePdfBytes([], { fonts })).rejects.toMatchObject({ code: 'no-text' });
  await expect(buildUnicodePdfBytes([{ text: '   ' }], { fonts })).rejects.toMatchObject({ code: 'no-text' });
  await expect(buildUnicodePdfBytes([{ text: 'x' }], { fonts: { regular: Uint8Array.from([1, 2, 3]), bold: fonts.bold } })).rejects.toMatchObject({ code: 'invalid-font' });
  await expect(loadUnicodePdfFont('regular', async () => '')).rejects.toMatchObject({ code: 'font-unavailable' });
  await expect(loadUnicodePdfFont('regular', async () => { throw new Error('asset missing'); })).rejects.toMatchObject({ code: 'font-unavailable' });
  const base64 = fs.readFileSync(path.join(FONT_DIR, 'AtlasBook.ttf')).toString('base64');
  const loaded = await loadUnicodePdfFont('regular', async () => base64);
  expect(loaded.length).toBe(fonts.regular.length);
  await expect(buildUnicodePdfBytes([{ text: 'x'.repeat(200_001) }], { fonts })).rejects.toMatchObject({ code: 'too-large' });
});

it('splits simple Markdown into blocks and builds a PDF from text', async () => {
  const blocks = markdownToUnicodePdfBlocks('# Title\n\nFirst paragraph.\n- One\n- Two\n\n---\n\nLast page.');
  expect(blocks).toEqual([
    { text: 'Title', style: 'title' },
    { text: 'First paragraph.', style: 'body' },
    { text: 'One', style: 'bullet' },
    { text: 'Two', style: 'bullet' },
    { text: 'Last page.', style: 'body', pageBreakBefore: true },
  ]);
  const result = await buildUnicodePdfFromText('# Café\n\nNaïve résumé — €12', { fonts });
  const check = await validateEmbeddedPdf({ bytes: result.bytes, expectedBlocks: ['Café', 'Naïve résumé — €12'] });
  expect(check.ok).toBe(true);
  expect(result.pageCount).toBe(1);
  expect(result.embeddedFonts).toHaveLength(2);
});
