/** Structured book export: final published story selection, chapters, sections, subheadings, pages and Word/PDF input. */
import {
  bookMarkdown, bookStats, bookText, compileBook, selectBookDocuments, type ExportDocument,
} from '../../../src/writing/bookExport';
import { docxParts } from '../../../src/services/docxExport';
import { markdownToBlocks } from '../../../src/services/pdf/pdfWriter';

const published: ExportDocument = {
  title: 'Book - Published',
  name: 'Book - Published.md',
  markdown: [
    '# The Lighthouse',
    '',
    '## Chapter 1: The Locked Door',
    '',
    'Mara finds the lighthouse locked.',
    '',
    '### The Keeper',
    '',
    'A clue waits under the stairs.',
    '',
    '#### Small details',
    '',
    'Salt on the windowsill.',
    '',
    '## Chapter 2: The Key',
    '',
    'The key turns at dawn.',
  ].join('\n'),
};

const storyDocs: ExportDocument[] = [
  { title: 'Book - 1 Story bible', name: 'Book - 1 Story bible.md', markdown: '# Story bible\n\nMara is the keeper.' },
  { title: 'Book - 4 Draft 2', name: 'Book - 4 Draft 2.md', markdown: '# Old draft\n\nToo early.' },
  { title: 'Notes', name: 'Notes.md', markdown: '# Notes\n\nA thought.' },
  published,
];

describe('selecting documents for a book', () => {
  it('uses only the final published story when a story project has one', () => {
    expect(selectBookDocuments({ kind: 'writing' }, storyDocs)).toEqual([published]);
  });

  it('leaves working book drafts out of a story with no published document yet, and keeps other projects whole', () => {
    const draftsOnly = storyDocs.filter((doc) => doc !== published);
    expect(selectBookDocuments({ kind: 'writing' }, draftsOnly).map((doc) => doc.name)).toEqual(['Notes.md']);
    expect(selectBookDocuments({ kind: 'general' }, draftsOnly).map((doc) => doc.name)).toEqual([
      'Book - 1 Story bible.md', 'Book - 4 Draft 2.md', 'Notes.md',
    ]);
  });
});

describe('compiling a book', () => {
  it('separates title, summary, chapters, section headings and subheadings', () => {
    const book = compileBook('The Lighthouse', 'A keeper finds the door locked.', [published]);
    expect(book.title).toBe('The Lighthouse');
    expect(book.summary).toBe('A keeper finds the door locked.');
    expect(book.chapters.map((chapter) => chapter.title)).toEqual(['Chapter 1: The Locked Door', 'Chapter 2: The Key']);
    expect(book.chapters[0].markdown).toContain('## The Keeper');
    expect(book.chapters[0].markdown).toContain('### Small details');
    expect(book.chapters[0].markdown).not.toContain('# The Lighthouse');
  });

  it('uses the first paragraph as the summary when the project has no description', () => {
    const book = compileBook('The Lighthouse', '', [published]);
    expect(book.summary).toBe('Mara finds the lighthouse locked.');
  });

  it('builds Markdown with a title page, summary, page breaks and one page per chapter', () => {
    const md = bookMarkdown(compileBook('The Lighthouse', 'A keeper mystery.', [published]));
    expect(md.startsWith('# The Lighthouse\n\n## Summary\n\nA keeper mystery.\n\n---\n\n# Chapter 1: The Locked Door')).toBe(true);
    expect(md.match(/\n---\n/g)).toHaveLength(2); // before each of the two chapters
    expect(md).toContain('# Chapter 2: The Key');
    expect(md).toContain('## The Keeper');
    expect(md).toContain('### Small details');
  });

  it('builds plain text with clear headings and form-feed page breaks', () => {
    const txt = bookText(compileBook('The Lighthouse', 'A keeper mystery.', [published]));
    expect(txt).toContain('THE LIGHTHOUSE');
    expect(txt).toContain('SUMMARY');
    expect(txt).toContain('A keeper mystery.');
    expect(txt).toContain('\f');
    expect(txt).toContain('CHAPTER 1: THE LOCKED DOOR');
    expect(txt).toContain('THE KEEPER');
    expect(txt).toContain('Small details');
    expect(txt.indexOf('CHAPTER 1: THE LOCKED DOOR')).toBeLessThan(txt.indexOf('CHAPTER 2: THE KEY'));
  });

  it('counts words, chapters and headings for the preview', () => {
    const stats = bookStats(compileBook('The Lighthouse', 'A keeper mystery.', [published]));
    expect(stats.chapters).toBe(2);
    expect(stats.headings).toBe(2); // ## The Keeper and ### Small details
    expect(stats.words).toBeGreaterThan(15);
    const empty = bookStats(compileBook('Empty', '', []));
    expect(empty).toEqual({ words: 0, chapters: 0, headings: 0 });
  });

  it('turns a project with several documents into chapters, keeping section headings', () => {
    const docs: ExportDocument[] = [
      { title: 'First Part', markdown: '# Opening\n\nOne.\n\n## Inside\n\nTwo.' },
      { title: 'Second Part', markdown: 'Just text for the second chapter.' },
      { title: 'Third Part', markdown: '## Section A\n\n### Detail A\n\nThree.' },
    ];
    const book = compileBook('Collected', 'A summary.', docs);
    expect(book.chapters.map((chapter) => chapter.title)).toEqual(['Opening', 'Second Part', 'Third Part']);
    expect(book.chapters[0].markdown).toContain('## Inside');
    expect(book.chapters[2].markdown).toContain('## Section A');
    expect(book.chapters[2].markdown).toContain('### Detail A');
  });
});

describe('book output as Word and PDF', () => {
  it('gives Word a title, headings, subheadings and real page breaks without repeating the title', () => {
    const md = bookMarkdown(compileBook('The Lighthouse', 'A keeper mystery.', [published]));
    const body = docxParts('The Lighthouse', md, 'professional')['word/document.xml'];
    expect(body).toContain('w:ascii="Calibri"');
    expect(body.match(/<w:t xml:space="preserve">The Lighthouse<\/w:t>/g)).toHaveLength(1);
    expect(body).toContain('<w:br w:type="page"/>');
    expect(body).toContain('<w:sz w:val="30"/>'); // summary heading
    expect(body).toContain('<w:sz w:val="36"/>'); // chapter heading
    expect(body).toContain('The Keeper');
    expect(body).toContain('Small details');
  });

  it('gives PDF title, summary, chapter and subheader blocks with page breaks', () => {
    const md = bookMarkdown(compileBook('The Lighthouse', 'A keeper mystery.', [published]));
    const blocks = markdownToBlocks(md);
    expect(blocks[0]).toEqual({ kind: 'title', text: 'The Lighthouse' });
    expect(blocks).toContainEqual({ kind: 'h2', text: 'Summary' });
    expect(blocks.some((block) => block.kind === 'page')).toBe(true);
    expect(blocks).toContainEqual({ kind: 'h1', text: 'Chapter 1: The Locked Door' });
    expect(blocks).toContainEqual({ kind: 'h2', text: 'The Keeper' });
    expect(blocks).toContainEqual({ kind: 'h3', text: 'Small details' });
  });
});
