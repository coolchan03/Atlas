/**
 * Exporting a project document: text documents and protected project documents are saved as a Markdown file of their text
 * where the person chooses; an imported file that is still on the phone is copied as it is with its own MIME type.
 */
import RNFS from 'react-native-fs';
import { isErrorWithCode, saveDocuments } from '@react-native-documents/picker';
import { exportMimeType, exportProjectDocument, exportTextDocument } from '../../../src/projects/projectDocumentExport';
import { ragService } from '../../../src/services/rag';
import { projectDocRoute } from '../../../src/artifacts/projectFiles';

jest.mock('../../../src/services/rag', () => ({
  ragService: { readDocumentText: jest.fn(async () => '# Report\n\nBody text.') },
}));

beforeEach(() => {
  jest.clearAllMocks();
  (RNFS.exists as jest.Mock).mockResolvedValue(false);
  (saveDocuments as jest.Mock).mockImplementation(async ({ fileName }: { fileName: string }) => [{ name: fileName }]);
});

it('picks a MIME type from the file name, with a safe default', () => {
  expect(exportMimeType('Report.pdf')).toBe('application/pdf');
  expect(exportMimeType('Notes.MD')).toBe('text/markdown');
  expect(exportMimeType('photo.heic')).toBe('application/octet-stream');
  expect(exportMimeType('noextension')).toBe('application/octet-stream');
});

it('saves a text document as a Markdown file of its text', async () => {
  const saved = await exportProjectDocument('novel', { id: 7, name: 'Current Progress.md', path: 'atlas-note:7' });
  expect(saved).toBe('Current Progress.md');
  expect(ragService.readDocumentText).toHaveBeenCalledWith('novel', 7);
  expect(RNFS.writeFile).toHaveBeenCalledWith(expect.stringMatching(/Current Progress\.md$/), '# Report\n\nBody text.', 'utf8');
  expect(saveDocuments).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'Current Progress.md', mimeType: 'text/markdown', copy: true }));
});

it('copies an imported file as it is when the original is still on the phone', async () => {
  (RNFS.exists as jest.Mock).mockResolvedValue(true);
  const saved = await exportProjectDocument('novel', { id: 8, name: 'Paper.pdf', path: '/docs/Paper.pdf' });
  expect(saved).toBe('Paper.pdf');
  expect(ragService.readDocumentText).not.toHaveBeenCalled();
  expect(saveDocuments).toHaveBeenCalledWith(expect.objectContaining({
    sourceUris: ['file:///docs/Paper.pdf'], fileName: 'Paper.pdf', mimeType: 'application/pdf', copy: true,
  }));
});

it('saves the extracted text as Markdown when the original file is gone', async () => {
  const saved = await exportProjectDocument('novel', { id: 8, name: 'Paper.pdf', path: '/docs/missing.pdf' });
  expect(saved).toBe('Paper.md');
  expect(saveDocuments).toHaveBeenCalledWith(expect.objectContaining({
    fileName: 'Paper.md', mimeType: 'text/markdown', copy: true,
  }));
});

it('exports a protected project document from its encrypted text, not a file path', async () => {
  const saved = await exportProjectDocument('therapy', { id: -3, name: 'Private.pdf', path: '' });
  expect(saved).toBe('Private.md');
  expect(ragService.readDocumentText).toHaveBeenCalledWith('therapy', -3);
  expect(saveDocuments).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'Private.md', mimeType: 'text/markdown' }));
});

it('returns null when the person closes the save picker', async () => {
  (isErrorWithCode as unknown as jest.Mock).mockReturnValue(true);
  (saveDocuments as jest.Mock).mockRejectedValue({ code: 'OPERATION_CANCELED' });
  await expect(exportTextDocument('Notes', 'Some text')).resolves.toBeNull();
});

it('refuses to export empty text', async () => {
  await expect(exportTextDocument('Notes', '   ')).rejects.toThrow(/no text to export/);
});

it('opens a protected document read-only in the project document screen, never the file preview', () => {
  const route = projectDocRoute('therapy', { id: -3, name: 'Private.pdf', path: '', size: 10 });
  expect(route.screen).toBe('ProjectDocument');
  expect(route.params).toEqual({ projectId: 'therapy', docId: -3, name: 'Private.pdf', readOnly: true });
  const note = projectDocRoute('therapy', { id: -4, name: 'Note.md', path: 'atlas-note:4', size: 10 });
  expect(note.params).toEqual({ projectId: 'therapy', docId: -4, name: 'Note.md', readOnly: false });
});
