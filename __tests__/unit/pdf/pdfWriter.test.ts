import { buildEmbeddedPdfBytes, markdownToBlocks } from '../../../src/services/pdf/pdfWriter';
import { loadPdfFontSet } from '../../../src/services/pdf/pdfFonts';
import { testPdfFonts } from '../../helpers/pdfFonts';

describe('markdownToBlocks', () => {
  it('reads headings, bullets, tables, paragraphs and page breaks', () => {
    const blocks = markdownToBlocks('# Resume\n\nTaught **math** for `5` years.\n\n## Skills\n\n- Python\n1. SQL\n\n| Year | Role |\n|---|---|\n| 2020 | Tutor |\n\n---\n\n### Slide two');
    expect(blocks.map((b) => b.kind)).toEqual(['title', 'para', 'h2', 'bullet', 'bullet', 'table', 'page', 'h3']);
    expect(blocks[1]).toEqual({ kind: 'para', text: 'Taught math for 5 years.' });
    expect(blocks[5]).toEqual({ kind: 'table', rows: [['Year', 'Role'], ['2020', 'Tutor']] });
  });

  it('makes a second level-one heading an h1, not a title', () => {
    expect(markdownToBlocks('# A\n\n# B').map((b) => b.kind)).toEqual(['title', 'h1']);
  });
});

describe('embedded PDF layout', () => {
  it('starts a new page on a page break and on each slide heading in slides layout', async () => {
    const fonts = await loadPdfFontSet(testPdfFonts);
    const document = await buildEmbeddedPdfBytes(markdownToBlocks('# One\n\nx\n\n---\n\n# Two'), 'One', 'document', fonts);
    expect(document.pageCount).toBe(2);
    const slides = await buildEmbeddedPdfBytes(markdownToBlocks('# One\n\n## Two\n\n## Three'), 'One', 'slides', fonts);
    expect(slides.pageCount).toBe(3);
  });

  it('breaks a long table across pages', async () => {
    const fonts = await loadPdfFontSet(testPdfFonts);
    const rows = Array.from({ length: 120 }, (_, i) => `| row ${i} | value |`).join('\n');
    const built = await buildEmbeddedPdfBytes(markdownToBlocks(`| Name | Value |\n|---|---|\n${rows}`), 'Table', 'document', fonts);
    expect(built.pageCount).toBeGreaterThan(1);
    expect(built.bytes.length).toBeGreaterThan(1000);
  });
});
