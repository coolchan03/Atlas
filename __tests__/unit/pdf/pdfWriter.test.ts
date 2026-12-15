import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildPdf, layoutPages, markdownToBlocks, asciiText, wrapLine } from '../../../src/services/pdf/pdfWriter';

/** Reads the cross-reference table and checks every offset points at its object header. */
function xrefIsValid(pdf: string): boolean {
  const start = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)?.[1]);
  const xref = pdf.slice(start).split('\n');
  if (xref[0] !== 'xref') return false;
  const entries = xref.slice(2).filter((l) => /^\d{10} \d{5} [nf] $/.test(l));
  return entries.every((line, id) => {
    if (line.endsWith(' f ')) return true;
    const offset = Number(line.slice(0, 10));
    return pdf.slice(offset).startsWith(`${id} 0 obj`);
  });
}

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

describe('pdf text', () => {
  it('folds accents and drops characters that cannot be shown', () => {
    expect(asciiText('Café → naïve')).toBe('Cafe naive');
  });

  it('wraps long text at word boundaries and splits very long words', () => {
    expect(wrapLine('one two three four', 10, 60)).toEqual(['one two', 'three four']);
    expect(wrapLine('abcdefghijklmnop', 10, 40).length).toBeGreaterThan(1);
  });
});

describe('buildPdf', () => {
  it('writes a valid file with a correct cross-reference table', () => {
    const pdf = buildPdf(markdownToBlocks('# Report\n\nBody text (with brackets) and a backslash \\ here.'), 'Report');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);
    expect(xrefIsValid(pdf)).toBe(true);
    expect(pdf).toContain('\\(with brackets\\)');
  });

  it('starts a new page on a page break and on each slide heading in slides layout', () => {
    const blocks = markdownToBlocks('# One\n\nx\n\n---\n\n# Two');
    expect(layoutPages(blocks, 'document')).toHaveLength(2);
    expect(layoutPages(markdownToBlocks('# One\n\n## Two\n\n## Three'), 'slides')).toHaveLength(3);
  });

  it('breaks a long table across pages', () => {
    const rows = Array.from({ length: 120 }, (_, i) => `| row ${i} | value |`).join('\n');
    const pdf = buildPdf(markdownToBlocks(`| Name | Value |\n|---|---|\n${rows}`), 'Table');
    expect(layoutPages(markdownToBlocks(`| A |\n|---|\n${rows}`), 'document').length).toBeGreaterThan(1);
    expect(xrefIsValid(pdf)).toBe(true);
  });

  it('writes a file a PDF reader accepts (sample kept for a manual check)', () => {
    const pdf = buildPdf(markdownToBlocks('# Sample\n\nHello.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\n## Slide\n\n- point'), 'Sample', 'slides');
    const sampleDir = process.env.PDF_SAMPLE_DIR ?? mkdtempSync(join(tmpdir(), 'atlas-pdf-'));
    writeFileSync(join(sampleDir, 'atlas-sample.pdf'), pdf, 'latin1');
    expect(pdf).toContain('/Type /Page ');
  });
});
