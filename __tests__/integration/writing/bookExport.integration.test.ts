/** Project book export: real store selection and real compiler; device file writers mocked at the native boundary. */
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
jest.mock('react-native-fs', () => ({ unlink: jest.fn(async () => undefined) }));
jest.mock('../../../src/study/exportFiles', () => ({
  safeFileName: (title: string, ext: string) => `${title.replace(/[^A-Za-z0-9 _-]+/g, ' ').trim() || 'Book'}.${ext}`,
  saveMarkdown: jest.fn(async (name: string) => name),
  saveText: jest.fn(async (name: string) => name),
  saveExistingFile: jest.fn(async (_temp: string, name: string) => name),
}));
jest.mock('../../../src/services/docxExport', () => ({
  docxName: (title: string) => `${title}.docx`,
  writeDocx: jest.fn(async () => '/cache/book.docx'),
}));
jest.mock('../../../src/services/pdf/pdfExport', () => ({
  pdfName: (title: string) => `${title}.pdf`,
  writePdf: jest.fn(async () => '/cache/book.pdf'),
}));

import RNFS from 'react-native-fs';
import { saveExistingFile, saveMarkdown, saveText } from '../../../src/study/exportFiles';
import { writeDocx } from '../../../src/services/docxExport';
import { writePdf } from '../../../src/services/pdf/pdfExport';
import { exportProjectBook, projectBookModel } from '../../../src/writing/bookExportActions';

const PUBLISHED = '# The Lighthouse\n\n## Chapter 1: The Door\n\nMara finds it locked.\n\n### Inside\n\nA clue.';

beforeEach(() => {
  jest.clearAllMocks();
  mockProjects = [
    { id: 'story', name: 'The Lighthouse', description: 'A keeper mystery.', kind: 'writing' },
    { id: 'notes', name: 'Field Notes', description: '', kind: 'general' },
  ];
  mockDocs = [
    { id: 1, name: 'Book - 1 Story bible.md' },
    { id: 2, name: 'Book - 4 Draft 2.md' },
    { id: 3, name: 'Book - Published.md' },
    { id: 4, name: 'Extra notes.md' },
  ];
  mockTexts = {
    1: '# Story bible\n\nMara is the keeper.',
    2: '# Old draft\n\nToo early.',
    3: PUBLISHED,
    4: 'Unrelated project note.',
  };
});

it('builds a story book from only the final published story, with title, summary, chapters and subheadings', async () => {
  const book = await projectBookModel('story');
  expect(book.title).toBe('The Lighthouse');
  expect(book.summary).toBe('A keeper mystery.');
  expect(book.chapters.map((chapter) => chapter.title)).toEqual(['Chapter 1: The Door']);
  expect(book.chapters[0].markdown).toContain('## Inside');
  expect(JSON.stringify(book)).not.toContain('Too early');
  expect(JSON.stringify(book)).not.toContain('Unrelated project note');
});

it('saves Markdown and text books with separated title, summary, pages and headings', async () => {
  const mdName = await exportProjectBook('story', 'md');
  expect(mdName).toBe('The Lighthouse.md');
  const md = (saveMarkdown as jest.Mock).mock.calls[0][1] as string;
  expect(md).toContain('# The Lighthouse\n\n## Summary\n\nA keeper mystery.\n\n---\n\n# Chapter 1: The Door');
  expect(md).toContain('## Inside');
  expect(md).not.toContain('Story bible');

  const txtName = await exportProjectBook('story', 'txt');
  expect(txtName).toBe('The Lighthouse.txt');
  const txt = (saveText as jest.Mock).mock.calls[0][1] as string;
  expect(txt).toContain('THE LIGHTHOUSE');
  expect(txt).toContain('SUMMARY');
  expect(txt).toContain('\f');
  expect(txt).toContain('CHAPTER 1: THE DOOR');
  expect(txt).toContain('INSIDE');
});

it('writes Word and PDF books with the professional layout and removes the cache copy after saving', async () => {
  expect(await exportProjectBook('story', 'docx')).toBe('The Lighthouse.docx');
  expect(writeDocx).toHaveBeenCalledWith('The Lighthouse', expect.stringContaining('# Chapter 1: The Door'), 'professional');
  expect(saveExistingFile).toHaveBeenCalledWith('/cache/book.docx', 'The Lighthouse.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  expect(RNFS.unlink).toHaveBeenCalledWith('/cache/book.docx');

  expect(await exportProjectBook('story', 'pdf')).toBe('The Lighthouse.pdf');
  expect(writePdf).toHaveBeenCalledWith('The Lighthouse', expect.stringContaining('# The Lighthouse'));
  expect(saveExistingFile).toHaveBeenCalledWith('/cache/book.pdf', 'The Lighthouse.pdf', 'application/pdf');
  expect(RNFS.unlink).toHaveBeenCalledWith('/cache/book.pdf');
});

it('exports all documents for a non-story project, and explains why an unfinished story cannot be exported yet', async () => {
  mockDocs = mockDocs.filter((doc) => doc.id !== 3);
  const book = await projectBookModel('notes');
  expect(book.chapters.length).toBeGreaterThan(1);
  expect(JSON.stringify(book)).toContain('Too early');
  mockDocs = mockDocs.filter((doc) => doc.id !== 4);
  await expect(exportProjectBook('story', 'pdf')).rejects.toThrow(/No published story to export yet/);
});
