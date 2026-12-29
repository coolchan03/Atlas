/** Proper book export: real typeset PDF and EPUB packages through bookDelivery, with device stores mocked at the boundary. */
let mockProjects: any[] = [];
let mockDocs: Array<{ id: number; name: string }> = [];
let mockTexts: Record<number, string> = {};

jest.mock('../../../src/stores/projectStore', () => ({
  useProjectStore: { getState: () => ({ projects: mockProjects }) },
}));
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => mockDocs),
    readDocumentText: jest.fn(async (_id: string, docId: number) => mockTexts[docId] ?? ''),
  },
}));

import { exportBookFile } from '../../../src/book/bookFormatExport';
import { loadBookManuscript } from '../../../src/book/bookSource';
import { validateEmbeddedPdf } from '../../../src/services/pdf/pdfValidation';
import { validateEpub, readZip } from '../../../src/book/bookDelivery';
import { base64ToBytes, type BookFileSystem } from '../../../src/book/bookTypeset';
import { useBookRuns } from '../../../src/book/bookRun';
import { useBookPipeline } from '../../../src/writing/bookPipelineStore';
import { testPdfFonts } from '../../helpers/pdfFonts';

class MemFS implements BookFileSystem {
  files = new Map<string, string>();
  tmpDir = '/tmp/books';
  outDir = '/out/books';
  async writeBase64(path: string, base64: string): Promise<void> { this.files.set(path, base64); }
  async readBase64(path: string): Promise<string> { const data = this.files.get(path); if (data === undefined) throw new Error(`No file at ${path}`); return data; }
  async move(from: string, to: string): Promise<void> { const data = this.files.get(from); if (data === undefined) throw new Error(`No file at ${from}`); this.files.set(to, data); this.files.delete(from); }
  async exists(path: string): Promise<boolean> { return this.files.has(path); }
  async unlink(path: string): Promise<void> { this.files.delete(path); }
  async mkdir(_path: string): Promise<void> { /* implicit */ }
}

const PUBLISHED = [
  '# The Ledger',
  '',
  '## The Harbor',
  '',
  'José recorded €400 ± 2% in the ledger. \x3cthink\x3eprivate plan\x3c/think\x3e',
  '',
  'The last line stays on the last page — €400 ± 2%.',
].join('\n');

beforeEach(() => {
  jest.clearAllMocks();
  useBookPipeline.setState({ pipelines: {}, artifacts: {} });
  useBookRuns.setState({ runs: [] });
  mockProjects = [{ id: 'story', name: 'The Ledger', description: 'A ledger story.', kind: 'writing' }];
  mockDocs = [{ id: 1, name: 'Book - Published.md' }];
  mockTexts = { 1: PUBLISHED };
});

describe('proper PDF and EPUB export for old and existing books', () => {
  it('makes and saves a validated typeset PDF and EPUB 3 from project documents', async () => {
    const fs = new MemFS();
    const save = jest.fn(async (_path: string, name: string) => name);
    const pdf = await exportBookFile({
      projectId: 'story', format: 'pdf', fonts: testPdfFonts, now: new Date('2026-12-28T00:00:00Z'),
      deps: { fs, save },
    });
    expect(pdf.ok).toBe(true);
    expect(pdf.fileName).toBe('The Ledger.pdf');
    expect(pdf.path).toMatch(/\.pdf$/);
    expect(save).toHaveBeenCalledWith(pdf.path, 'The Ledger.pdf', 'application/pdf');
    expect(fs.files.has(pdf.path!)).toBe(true);
    const pdfBytes = base64ToBytes(fs.files.get(pdf.path!)!);
    const pdfCheck = await validateEmbeddedPdf({
      bytes: pdfBytes,
      expectedBlocks: ['The Ledger', 'José recorded €400 ± 2% in the ledger.', 'The last line stays on the last page — €400 ± 2%.'],
    });
    expect(pdfCheck.ok).toBe(true);
    expect(pdfCheck.fontsEmbedded).toBe(true);
    expect(pdfCheck.fullText).not.toMatch(/private plan|<\/?think>/i);

    const epub = await exportBookFile({
      projectId: 'story', format: 'epub', fonts: testPdfFonts, now: new Date('2026-12-28T00:00:00Z'),
      deps: { fs, save },
    });
    expect(epub.ok).toBe(true);
    expect(epub.fileName).toBe('The Ledger.epub');
    expect(epub.path).toMatch(/\.epub$/);
    expect(save).toHaveBeenCalledWith(epub.path, 'The Ledger.epub', 'application/epub+zip');
    expect(fs.files.has(epub.path!)).toBe(true);
    const manuscript = await loadBookManuscript('story');
    const epubBytes = base64ToBytes(fs.files.get(epub.path!)!);
    expect(validateEpub(epubBytes, manuscript)).toMatchObject({ ok: true, lastChapterFound: true, finalParagraphFound: true });
    expect(readZip(epubBytes).entries.some((entry) => entry.path === 'OEBPS/chapter-1.xhtml' && !/private plan|think/i.test(entry.text))).toBe(true);
  });

  it('exports the newest chapter text of a saved book run, cleaned of thinking remnants', async () => {
    const id = useBookRuns.getState().add({ projectId: 'story', title: 'Run Book', premise: 'idea' });
    useBookRuns.getState().patch(id, {
      chapters: ['First'], texts: { revision2: ['The run ending. \x3cthink\x3ehidden\x3c/think\x3e'] }, status: 'done', stage: 10,
    });
    const manuscript = await loadBookManuscript('story', id);
    expect(manuscript.title).toBe('Run Book');
    expect(manuscript.chapters[0].paragraphs).toEqual(['The run ending.']);

    const fs = new MemFS();
    const save = jest.fn(async (_path: string, name: string) => name);
    const result = await exportBookFile({ projectId: 'story', runId: id, format: 'epub', fonts: testPdfFonts, deps: { fs, save } });
    expect(result.ok).toBe(true);
    expect(result.fileName).toBe('Run Book.epub');
    const zip = readZip(base64ToBytes(fs.files.get(result.path!)!));
    const chapter = zip.entries.find((entry) => entry.path === 'OEBPS/chapter-1.xhtml')?.text ?? '';
    expect(chapter).toContain('The run ending.');
    expect(chapter).not.toMatch(/hidden|think/i);
  });

  it('refuses a saved run with no chapter text instead of exporting the old project document', async () => {
    const id = useBookRuns.getState().add({ projectId: 'story', title: 'Empty Run', premise: 'idea' });
    const fs = new MemFS();
    const save = jest.fn(async () => 'saved');
    await expect(exportBookFile({ projectId: 'story', runId: id, format: 'epub', fonts: testPdfFonts, deps: { fs, save } }))
      .rejects.toThrow(/no chapter text/i);
    expect(save).not.toHaveBeenCalled();
  });

  it('reports a validation failure honestly and never calls the save picker', async () => {
    mockTexts = { 1: '# The Ledger\n\n## Chapter One\n\nText with 中文 characters.' };
    const fs = new MemFS();
    const save = jest.fn(async () => 'saved');
    const result = await exportBookFile({ projectId: 'story', format: 'pdf', fonts: testPdfFonts, deps: { fs, save } });
    expect(result.ok).toBe(false);
    expect(result.fileName).toBeNull();
    expect(result.message).toMatch(/PDF book could not be made/i);
    expect(save).not.toHaveBeenCalled();
  });
});
