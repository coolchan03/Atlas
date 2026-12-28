/**
 * Phase 1 failure paths: an attachment is read as complete, partial, unreadable or locked
 * before any analysis starts. Oversized files and blank scans stop before a copy is kept.
 */
import RNFS from 'react-native-fs';

jest.mock('@react-native-documents/picker', () => ({ keepLocalCopy: jest.fn() }));
jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfExtractor: { isAvailable: jest.fn(() => true), extractText: jest.fn() },
  pdfPageCount: jest.fn(),
  pdfExtractPages: jest.fn(),
  pdfRenderPage: jest.fn(),
}));
jest.mock('../../../src/services/textReader', () => ({ readPictureText: jest.fn() }));

import { documentService } from '../../../src/services/documentService';
import { pdfExtractor, pdfPageCount, pdfExtractPages, pdfRenderPage } from '../../../src/services/pdfExtractor';
import { readPictureText } from '../../../src/services/textReader';

const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;
const mockedExtractText = pdfExtractor.extractText as jest.Mock;
const mockedPageCount = pdfPageCount as jest.Mock;
const mockedExtractPages = pdfExtractPages as jest.Mock;
const mockedRenderPage = pdfRenderPage as jest.Mock;
const mockedReadPictureText = readPictureText as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (pdfExtractor.isAvailable as jest.Mock).mockReturnValue(true);
  mockedRNFS.exists.mockResolvedValue(true);
  mockedRNFS.stat.mockResolvedValue({ size: 2048, isFile: () => true } as never);
  mockedRNFS.copyFile.mockResolvedValue(undefined as never);
  mockedRNFS.unlink.mockResolvedValue(undefined as never);
  mockedRNFS.mkdir.mockResolvedValue(undefined as never);
  mockedPageCount.mockResolvedValue(1);
  mockedExtractPages.mockResolvedValue(['']);
  mockedRenderPage.mockResolvedValue('/cache/scan-page.png');
  mockedReadPictureText.mockResolvedValue([]);
});

it('refuses an oversized text attachment before analysis', async () => {
  mockedRNFS.stat.mockResolvedValue({ size: 6 * 1024 * 1024, isFile: () => true } as never);
  await expect(documentService.processDocumentFromPath('/docs/big.txt', 'big.txt')).rejects.toThrow(/File is too large/);
  expect(mockedExtractText).not.toHaveBeenCalled();
});

it('reports a damaged PDF as unreadable with the extractor message', async () => {
  mockedExtractText.mockRejectedValue(new Error('Corrupted PDF'));
  await expect(documentService.processDocumentFromPath('/docs/damaged.pdf', 'damaged.pdf')).rejects.toThrow(/Corrupted PDF/);
});

it('turns a password-protected PDF into a plain recovery message', async () => {
  mockedExtractText.mockRejectedValue(new Error('The PDF is encrypted and needs a password'));
  await expect(documentService.processDocumentFromPath('/docs/locked.pdf', 'locked.pdf')).rejects.toThrow(
    'This PDF is locked. Remove its password or export an unlocked copy, then attach it again.',
  );
});

it('marks a scanned PDF as OCR text and a long text file as partial', async () => {
  mockedExtractText.mockResolvedValue('');
  mockedExtractPages.mockResolvedValue(['']);
  mockedReadPictureText.mockResolvedValue([{ text: 'OCR complete total 918273', left: 0, top: 0, width: 300, height: 20 }]);
  const scanned = await documentService.processDocumentFromPath('/docs/scan.pdf', 'scan.pdf', { persist: false });
  expect(scanned?.textContent).toContain('(on-device OCR)');
  expect(scanned?.textContent).toContain('OCR complete total 918273');

  mockedRNFS.readFile.mockResolvedValue('A complete short note.');
  const complete = await documentService.textFromPicked('/docs/note.txt', 'note.txt', 1000);
  expect(complete).toBe('A complete short note.');

  mockedRNFS.readFile.mockResolvedValue('word '.repeat(200));
  const partial = await documentService.textFromPicked('/docs/long.txt', 'long.txt', 40);
  expect(partial).toContain('[Content truncated due to length]');
});

it('refuses a blank scanned PDF before keeping a copy or starting analysis', async () => {
  mockedExtractText.mockResolvedValue('');
  mockedExtractPages.mockResolvedValue(['']);
  mockedReadPictureText.mockResolvedValue([]);
  await expect(documentService.processDocumentFromPath('/docs/blank-scan.pdf', 'blank scan.pdf', { requireText: true }))
    .rejects.toThrow('No readable text was found in "blank scan.pdf"');
  expect(mockedRNFS.copyFile).not.toHaveBeenCalled();
});
