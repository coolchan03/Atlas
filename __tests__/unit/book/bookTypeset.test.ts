import { freezeManuscript, type BookBrief, type Manuscript } from '../../../src/book/manuscript';
import { PDFDocument } from 'pdf-lib';
import { inspectPdfFonts } from '../../../src/services/pdf/pdfValidation';
import { PdfExportError } from '../../../src/services/pdf/pdfFonts';
import { testPdfFonts } from '../../helpers/pdfFonts';
import {
  layoutBook, typesetBookPdf, validateTypesetPdf, finalizeTypesetBook, DEFAULT_BOOK_LAYOUT, sanitizeBookText,
  bytesToBase64, base64ToBytes, bytesHash, type BookFileSystem,
} from '../../../src/book/bookTypeset';

type MeasureFn = (text: string, font: string, size: number) => number;

function makeBook(): Manuscript {
  return freezeManuscript({
    title: 'The Lantern Ledger',
    chapters: [
      { title: 'The Harbor', paragraphs: ['Mara kept the harbor ledger.', 'The town was a beacon of hope.', '***', 'She rowed out at dawn and counted the boats. '.repeat(70)] },
      { title: 'The Storm', paragraphs: ['Rain struck the pier.', 'Mara counted every coin twice. '.repeat(90)] },
      { title: 'The Reckoning', paragraphs: ['In the morning the ledger was gone.', 'Mara signed the last page and paid the clerk.'] },
    ],
  });
}

const brief: BookBrief = {
  genre: 'fiction', author: 'A. Writer', rights: 'Copyright 2026 A. Writer. All rights reserved.', isbn: '978-0-00-000000-0',
  dedication: 'For the harbor keepers.', acknowledgments: 'Thanks to the early readers.\n\nThanks to the library.',
};

const measure: MeasureFn = (text, _font, size) => text.length * size * 0.5;

class MemFS implements BookFileSystem {
  files = new Map<string, string>();
  tmpDir = '/tmp/books';
  outDir = '/out/books';
  async writeBase64(path: string, base64: string): Promise<void> { this.files.set(path, base64); }
  async readBase64(path: string): Promise<string> {
    const data = this.files.get(path);
    if (data === undefined) throw new Error(`No file at ${path}`);
    return data;
  }
  async move(from: string, to: string): Promise<void> {
    const data = this.files.get(from);
    if (data === undefined) throw new Error(`No file at ${from}`);
    this.files.set(to, data);
    this.files.delete(from);
  }
  async exists(path: string): Promise<boolean> { return this.files.has(path); }
  async unlink(path: string): Promise<void> { this.files.delete(path); }
  async mkdir(_path: string): Promise<void> { /* folders are implicit */ }
}

describe('book layout (6 by 9 trade page)', () => {
  it('uses a 6 by 9 page, mirrored inside/outside margins, chapter openings, running heads and page numbers', () => {
    const book = makeBook();
    const layout = layoutBook(book, brief, {}, measure);
    expect(layout.pageWidth).toBe(432);
    expect(layout.pageHeight).toBe(648);
    const roles = layout.pages.map((p) => p.role);
    expect(roles[0]).toBe('title');
    expect(roles).toContain('copyright');
    expect(roles).toContain('dedication');
    expect(roles).toContain('acknowledgments');
    expect(roles).toContain('contents');
    expect(layout.pages.filter((p) => p.role === 'chapter').length).toBe(3);
    expect(layout.pages.filter((p) => p.chapterOpening).every((p) => p.role === 'chapter')).toBe(true);
    const bodyPages = layout.pages.filter((p) => p.role === 'body' || p.role === 'chapter');
    expect(bodyPages.map((p) => p.bodyPageNumber)).toEqual(bodyPages.map((_, i) => i + 1));
    const inside = 0.85 * 72;
    const outside = 0.6 * 72;
    const firstChapter = layout.pages[layout.chapterStartPages[0]];
    const firstBodyLine = firstChapter.items.find((item) => item.role === 'body');
    expect(firstBodyLine?.x).toBeCloseTo(firstChapter.index % 2 === 0 ? inside : outside, 1);
    for (const page of bodyPages) {
      const textItems = page.items.filter((item) => item.role === 'body' || item.role === 'heading');
      const leftMargin = page.index % 2 === 0 ? inside : outside;
      const rightMargin = page.index % 2 === 0 ? outside : inside;
      for (const item of textItems) expect(item.x).toBeGreaterThanOrEqual(leftMargin - 0.01);
      for (const item of textItems) expect(item.x).toBeLessThan(432 - rightMargin + 1);
      expect(page.items.some((item) => item.role === 'page-number' && item.text === String(page.bodyPageNumber))).toBe(true);
    }
    // Running heads show the book title on verso and chapter title on recto, and not on chapter openings.
    const continuation = bodyPages.find((p) => !p.chapterOpening && p.role === 'body');
    expect(continuation).toBeTruthy();
    const head = continuation!.items.find((item) => item.role === 'running-head');
    expect(head).toBeTruthy();
    for (const opening of layout.pages.filter((p) => p.chapterOpening)) {
      expect(opening.items.some((item) => item.role === 'running-head')).toBe(false);
    }
    expect(layout.bookmarks.map((b) => b.title)).toEqual(expect.arrayContaining(['Title Page', 'Contents', 'The Harbor', 'The Storm', 'The Reckoning']));
    expect(layout.bookmarks.every((b) => b.pageIndex >= 0 && b.pageIndex < layout.pages.length)).toBe(true);
    const scene = layout.pages.flatMap((p) => p.items).find((item) => item.role === 'scene');
    expect(scene?.text).toBe('* * *');
    const tocItems = layout.pages.filter((p) => p.role === 'contents').flatMap((p) => p.items);
    expect(tocItems.some((item) => item.text.includes('The Reckoning'))).toBe(true);
  });

  it('includes author, rights and supplied front matter only when supplied', () => {
    const book = makeBook();
    const withAll = layoutBook(book, brief, {}, measure);
    const allText = withAll.pages.flatMap((p) => p.items.map((i) => i.text)).join('\n');
    expect(allText).toContain('A. Writer');
    expect(allText).toContain('Copyright 2026 A. Writer.');
    expect(allText).toContain('ISBN 978-0-00-000000-0');
    expect(allText).toContain('For the harbor keepers.');
    expect(allText).toContain('Acknowledgments');
    const minimal = layoutBook(book, { genre: 'fiction' }, {}, measure);
    expect(minimal.pages.some((p) => p.role === 'copyright')).toBe(false);
    expect(minimal.pages.some((p) => p.role === 'dedication')).toBe(false);
    expect(minimal.pages.some((p) => p.role === 'title' && p.items.some((i) => i.role === 'author'))).toBe(false);
    const minimalText = minimal.pages.flatMap((p) => p.items.map((i) => i.text)).join('\n');
    expect(minimalText).not.toMatch(/Copyright|ISBN|Acknowledgments|Dedication/);
    const noContents = layoutBook(book, { genre: 'fiction' }, { contents: false, titlePage: false }, measure);
    expect(noContents.pages[0].role).toBe('chapter');
    expect(noContents.pages[0].index).toBe(0);
    expect(noContents.pages[0].items.find((i) => i.role === 'body')?.x).toBeCloseTo(0.85 * 72, 1);
    expect(DEFAULT_BOOK_LAYOUT.pageWidthIn).toBe(6);
    expect(DEFAULT_BOOK_LAYOUT.pageHeightIn).toBe(9);
    expect(sanitizeBookText('“Hello”—she said… café')).toBe('“Hello”—she said… café');
  });
});

describe('typeset PDF validation and finalization', () => {
  it('builds a real PDF that reopens with text, bookmarks, metadata, page numbers and the final chapter', async () => {
    const book = makeBook();
    const typed = await typesetBookPdf({ manuscript: book, brief, now: new Date('2026-01-02T03:04:05Z'), fonts: testPdfFonts });
    expect(typed.bytes[0]).toBe(0x25); // %PDF
    expect(typed.pageCount).toBe(typed.layout.pages.length);
    expect(typed.layout.pages[0].role).toBe('title');
    const reopened = await validateTypesetPdf({ bytes: typed.bytes, manuscript: book, brief, expected: typed.layout });
    expect(reopened.blockingIssues).toEqual([]);
    expect(reopened.ok).toBe(true);
    expect(reopened.pageCount).toBe(typed.layout.pages.length);
    expect(reopened.pageWidth).toBeCloseTo(432, 1);
    expect(reopened.pageHeight).toBeCloseTo(648, 1);
    expect(reopened.title).toBe('The Lantern Ledger');
    expect(reopened.author).toBe('A. Writer');
    expect(reopened.checks).toMatchObject({
      readable: true, pageSize: true, pageCount: true, title: true, author: true, titlePage: true,
      allChapters: true, allParagraphs: true, finalChapterPresent: true, selectableText: true,
      bookmarks: true, bookmarkDestinations: true, fontsPresent: true, pageNumbers: true, contents: true,
    });
    expect(reopened.bookmarks.length).toBe(typed.layout.bookmarks.length);
    expect(reopened.bookmarks.map((b) => b.title)).toEqual(expect.arrayContaining(['Title Page', 'The Harbor', 'The Storm', 'The Reckoning']));
    expect(reopened.fullText).toContain('Mara signed the last page and paid the clerk.');
    expect(reopened.fullText).toContain('A. Writer');
    expect(reopened.fontsEmbedded).toBe(true);
    expect(reopened.warnings.map((w) => w.code)).not.toContain('fonts-not-embedded');
    const strict = await validateTypesetPdf({ bytes: typed.bytes, manuscript: book, brief, expected: typed.layout, requireFontEmbedding: true });
    expect(strict.ok).toBe(true);
    expect(strict.blockingIssues.map((i) => i.code)).not.toContain('fonts-not-embedded');
  });

  it('embeds regular, bold and italic faces for accented names, curly punctuation, ligatures, Cyrillic and the final paragraph', async () => {
    const unicodeBook = freezeManuscript({
      title: 'Café “Ledger” — Привет',
      chapters: [
        { title: 'Глава первая: Łódź', paragraphs: ['“Zürich”—she said… the ﬁnal office key.', '***', 'El niño comió «crème brûlée».'] },
        { title: 'Dernier chapitre', paragraphs: ['La dernière page se termine ici.'] },
      ],
    });
    const unicodeBrief: BookBrief = { genre: 'fiction', author: 'Zoë Ångström', rights: '© 2026 Zoë Ångström — tous droits réservés.', isbn: '978-0-00-000000-0' };
    const typed = await typesetBookPdf({ manuscript: unicodeBook, brief: unicodeBrief, fonts: testPdfFonts });
    const doc = await PDFDocument.load(typed.bytes, { updateMetadata: false });
    const faces = inspectPdfFonts(doc);
    expect(faces.length).toBe(3);
    expect(faces.map((face) => face.baseFont).join(' ')).toMatch(/PTSerif-Regular/);
    expect(faces.map((face) => face.baseFont).join(' ')).toMatch(/PTSerif-Bold/);
    expect(faces.map((face) => face.baseFont).join(' ')).toMatch(/PTSerif-Italic/);
    expect(faces.every((face) => face.embedded && face.fontFileBytes > 0)).toBe(true);
    const check = await validateTypesetPdf({ bytes: typed.bytes, manuscript: unicodeBook, brief: unicodeBrief, expected: typed.layout, requireFontEmbedding: true });
    expect(check.ok).toBe(true);
    expect(check.fontsEmbedded).toBe(true);
    expect(check.blockingIssues).toEqual([]);
    expect(check.fullText).toContain('Café “Ledger” — Привет');
    expect(check.fullText).toContain('Zoë Ångström');
    expect(check.fullText.normalize('NFKC')).toContain('final office key');
    expect(check.fullText).toContain('La dernière page se termine ici.');
  });

  it('reports unsupported characters instead of drawing empty boxes and leaves the manuscript intact', async () => {
    const blocked = freezeManuscript({
      title: 'Unsupported test',
      chapters: [{ title: 'One', paragraphs: ['This paragraph contains 中文 characters.'] }],
    });
    const before = JSON.stringify(blocked);
    let caught: unknown;
    try { await typesetBookPdf({ manuscript: blocked, brief, fonts: testPdfFonts }); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(PdfExportError);
    expect((caught as PdfExportError).code).toBe('unsupported-glyph');
    expect((caught as PdfExportError).message).toContain('中文');
    expect((caught as PdfExportError).message).toContain('manuscript is unchanged');
    expect(JSON.stringify(blocked)).toBe(before);
  });

  it('fails with a missing-font message when the bundled faces cannot be loaded', async () => {
    await expect(typesetBookPdf({ manuscript: makeBook(), brief, fonts: { regular: new Uint8Array([0, 1, 2]), bold: testPdfFonts.bold, italic: testPdfFonts.italic } }))
      .rejects.toMatchObject({ code: 'fonts-invalid' });
  });

  it('finalizes only after temp validation and reopen comparison, then removes the temp file', async () => {
    const fs = new MemFS();
    const book = makeBook();
    const result = await finalizeTypesetBook({ manuscript: book, brief, fs, now: new Date('2026-02-03T04:05:06Z'), fonts: testPdfFonts });
    expect(result.ok).toBe(true);
    expect(result.stage).toBe('done');
    expect(result.finalPath).toMatch(/\/out\/books\/The Lantern Ledger-ms-.*\.pdf$/);
    expect(result.tempDeleted).toBe(true);
    expect(fs.files.has(result.finalPath!)).toBe(true);
    expect([...fs.files.keys()].some((path) => path.includes('.tmp.pdf'))).toBe(false);
    expect(result.reopened).toMatchObject({ valid: true, hashMatches: true, textMatches: true });
    expect(result.warnings.map((w) => w.code)).not.toContain('fonts-not-embedded');
    expect(result.validation?.fontsEmbedded).toBe(true);
    const saved = base64ToBytes(fs.files.get(result.finalPath!)!);
    expect(bytesHash(saved)).toBe(result.hash);
    const recheck = await validateTypesetPdf({ bytes: saved, manuscript: book, brief, expected: (await typesetBookPdf({ manuscript: book, brief, now: new Date('2026-02-03T04:05:06Z'), fonts: testPdfFonts })).layout });
    expect(recheck.ok).toBe(true);
    expect(result.pageCount).toBeGreaterThan(3);
  });

  it('refuses to finalize an invalid temporary file and leaves no final file', async () => {
    const fs = new MemFS();
    fs.writeBase64 = async (path, _base64) => { fs.files.set(path, bytesToBase64(new TextEncoder().encode('not a pdf'))); };
    const result = await finalizeTypesetBook({ manuscript: makeBook(), brief, fs, fonts: testPdfFonts });
    expect(result.ok).toBe(false);
    expect(result.stage).toBe('validate-temp');
    expect(result.tempDeleted).toBe(true);
    expect(result.validation?.blockingIssues.map((i) => i.code)).toContain('unreadable');
    expect([...fs.files.keys()].some((p) => p.startsWith(fs.outDir))).toBe(false);
    expect(fs.files.size).toBe(0);
  });

  it('keeps the validated temp file when the final move fails', async () => {
    const fs = new MemFS();
    fs.move = async () => { throw new Error('disk full'); };
    const result = await finalizeTypesetBook({ manuscript: makeBook(), brief, fs, fonts: testPdfFonts });
    expect(result.ok).toBe(false);
    expect(result.stage).toBe('finalize');
    expect(result.tempDeleted).toBe(false);
    expect(result.reason).toMatch(/disk full/);
    expect([...fs.files.keys()].some((p) => p.includes('.tmp.pdf'))).toBe(true);
    expect([...fs.files.keys()].some((p) => p.startsWith(fs.outDir))).toBe(false);
  });

  it('removes an invalid final file and restores the validated temp file when reopen comparison fails', async () => {
    const fs = new MemFS();
    const originalRead = fs.readBase64.bind(fs);
    fs.readBase64 = async (path) => path.startsWith(fs.outDir) ? bytesToBase64(new TextEncoder().encode('corrupted final')) : originalRead(path);
    const result = await finalizeTypesetBook({ manuscript: makeBook(), brief, fs, fonts: testPdfFonts });
    expect(result.ok).toBe(false);
    expect(result.stage).toBe('reopen');
    expect(result.finalPath).toBeUndefined();
    expect(result.tempDeleted).toBe(false);
    expect([...fs.files.keys()].some((p) => p.startsWith(fs.outDir))).toBe(false);
    expect([...fs.files.keys()].some((p) => p.includes('.tmp.pdf'))).toBe(true);
    expect(result.reopened?.hashMatches).toBe(false);
  });
});
