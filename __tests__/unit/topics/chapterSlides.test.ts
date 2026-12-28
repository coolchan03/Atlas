import { chapterSlidesMarkdown } from '../../../src/topics/chapterSlides';
import { buildEmbeddedPdfBytes, markdownToBlocks } from '../../../src/services/pdf/pdfWriter';
import { loadPdfFontSet } from '../../../src/services/pdf/pdfFonts';
import type { Chapter } from '../../../src/topics/chapters';
import { testPdfFonts } from '../../helpers/pdfFonts';

const chapters: Chapter[] = [
  { number: 1, title: 'Money and Accounts', size: 900, lead: 'Accounting records what a business owns and owes. It is the start of everything.', subject: 'Accounting', firstPage: 3, lastPage: 12 } as Chapter,
  { number: 2, title: 'Debits and Credits', size: 700, lead: 'Every entry has two sides.', firstPage: 13 } as Chapter,
];

describe('chapter slides', () => {
  it('writes one heading per chapter with its subject, first sentence and page range', () => {
    const md = chapterSlidesMarkdown(chapters, 'Intro Accounting');
    expect(md.startsWith('# Intro Accounting')).toBe(true);
    expect(md).toContain('## Chapter 1: Money and Accounts');
    expect(md).toContain('- Accounting records what a business owns and owes.');
    expect(md).toContain('- Pages 3 to 12');
    expect(md).toContain('## Chapter 2: Debits and Credits');
    expect(md).toContain('- Page 13');
  });

  it('lays out as one slide per chapter in the slides layout', async () => {
    const built = await buildEmbeddedPdfBytes(
      markdownToBlocks(chapterSlidesMarkdown(chapters, 'Course')), 'Course', 'slides', await loadPdfFontSet(testPdfFonts),
    );
    expect(built.pageCount).toBe(3);
    expect(built.pageWidth).toBe(842);
    expect(built.pageHeight).toBe(595);
  });
});
