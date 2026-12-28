/** Paged scanned-PDF reading: bounded OCR batches, a next-page cursor, and cancellation without reading later pages. */
import RNFS from 'react-native-fs';

jest.mock('@react-native-documents/picker', () => ({ keepLocalCopy: jest.fn() }));
jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfExtractor: { isAvailable: jest.fn(() => true), extractText: jest.fn() },
  pdfPageCount: jest.fn(),
  pdfExtractPages: jest.fn(),
  pdfRenderPage: jest.fn(),
}));
jest.mock('../../../src/services/textReader', () => ({ readPictureText: jest.fn() }));

import { documentService, extractPdfPagesWithOcr } from '../../../src/services/documentService';
import { pdfExtractor, pdfPageCount, pdfExtractPages, pdfRenderPage } from '../../../src/services/pdfExtractor';
import { readPictureText } from '../../../src/services/textReader';

const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;
const mockedExtractor = pdfExtractor as jest.Mocked<typeof pdfExtractor>;
const mockedPageCount = pdfPageCount as jest.MockedFunction<typeof pdfPageCount>;
const mockedExtractPages = pdfExtractPages as jest.MockedFunction<typeof pdfExtractPages>;
const mockedRenderPage = pdfRenderPage as jest.MockedFunction<typeof pdfRenderPage>;
const mockedReadPictureText = readPictureText as jest.MockedFunction<typeof readPictureText>;

const ocrPieces = (text: string) => [{ text, left: 0, top: 0, width: 320, height: 24 }];

function mockScannedPages(total: number) {
  mockedPageCount.mockResolvedValue(total);
  mockedExtractPages.mockImplementation(async (_path, start, count) => Array.from({ length: count }, () => ''));
  mockedRenderPage.mockImplementation(async (_path, index) => `/cache/page-${index}.png`);
  mockedReadPictureText.mockImplementation(async (image) => {
    const index = Number(/page-(\d+)/.exec(image)?.[1] ?? 0);
    return ocrPieces(`Scanned image page ${index + 1} records invoice total 880${(index + 1) % 10}.`);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedExtractor.isAvailable.mockReturnValue(true);
  mockedExtractor.extractText.mockResolvedValue('');
  mockedRNFS.exists.mockResolvedValue(true);
  mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);
  mockedRNFS.unlink.mockResolvedValue(undefined as any);
  mockedRNFS.copyFile.mockResolvedValue(undefined as any);
  mockedRNFS.mkdir.mockResolvedValue(undefined as any);
});

describe('bounded scanned PDF batches', () => {
  it('reads a small batch of 500 image-only pages, returns the next-page cursor and advances from it', async () => {
    mockScannedPages(500);
    const first = await extractPdfPagesWithOcr('/scan.pdf', 0, { maxChars: 300, batchSize: 4 });
    expect(first.totalPages).toBe(500);
    expect(first.usedOcr).toBe(true);
    expect(first.truncated).toBe(true);
    expect(first.nextPage).toBe(3);
    expect(first.pagesRead).toBe(3);
    expect(first.text).toContain('### Page 1 (on-device OCR)');
    expect(first.text).toContain('### Page 3 (on-device OCR)');
    expect(first.text).not.toContain('### Page 4 ');
    // Bounded: only the first native batch was read, not all 500 pages.
    expect(mockedExtractPages).toHaveBeenCalledTimes(1);
    expect(mockedExtractPages).toHaveBeenCalledWith('/scan.pdf', 0, 4);
    expect(mockedRenderPage.mock.calls.length).toBeLessThanOrEqual(4);
    expect(mockedRenderPage).not.toHaveBeenCalledWith('/scan.pdf', 499, 2000);

    const second = await extractPdfPagesWithOcr('/scan.pdf', first.nextPage!, { maxChars: 300, batchSize: 4 });
    expect(second.text).toContain('### Page 4 (on-device OCR)');
    expect(mockedExtractPages).toHaveBeenLastCalledWith('/scan.pdf', 3, 4);
    expect(second.nextPage).toBeGreaterThan(first.nextPage!);
    expect(mockedRenderPage).not.toHaveBeenCalledWith('/scan.pdf', 499, 2000);

    const done = await extractPdfPagesWithOcr('/scan.pdf', 500, { maxChars: 300 });
    expect(done).toEqual({ text: '', pagesRead: 0, nextPage: null, totalPages: 500, usedOcr: false, truncated: false });
    expect(mockedExtractPages).toHaveBeenCalledTimes(2);
  });

  it('stops a 500-page scan at the output budget in processDocumentFromPath and keeps the cursor note', async () => {
    mockScannedPages(500);
    const result = await documentService.processDocumentFromPath('/scan.pdf', 'scan.pdf', 400);
    expect(result!.textContent).toContain('### Page 1 (on-device OCR)');
    expect(result!.textContent).toMatch(/Next page \d+ of 500; use offset=\d+ to continue\./);
    expect(mockedExtractPages.mock.calls.length).toBeLessThanOrEqual(2);
    expect(mockedRenderPage.mock.calls.length).toBeLessThan(20);
    expect(mockedRNFS.copyFile).toHaveBeenCalledTimes(1);
  });

  it('OCRs a mostly scanned page that has only a short native text layer', async () => {
    mockedPageCount.mockResolvedValue(2);
    mockedExtractPages.mockResolvedValue([
      'Page one short layer',
      'This readable second page contains enough selectable words to skip OCR and keep the original extraction.',
    ]);
    mockedRenderPage.mockResolvedValue('/cache/page-0.png');
    mockedReadPictureText.mockResolvedValue(ocrPieces('OCR recovered the full clause with policy number 99123.'));
    const result = await documentService.processDocumentFromPath('/mixed.pdf', 'mixed.pdf', 4000);
    expect(result!.textContent).toContain('### Page 1 (on-device OCR)');
    expect(result!.textContent).toContain('OCR recovered the full clause with policy number 99123.');
    expect(result!.textContent).toContain('This readable second page contains enough selectable words');
    expect(mockedRenderPage).toHaveBeenCalledTimes(1);
    expect(mockedRenderPage).toHaveBeenCalledWith('/mixed.pdf', 0, 2000);
  });

  it('stops cleanly when cancelled before starting or after an OCR page', async () => {
    mockScannedPages(10);
    const early = new AbortController();
    early.abort();
    await expect(extractPdfPagesWithOcr('/scan.pdf', 0, { maxChars: 1000, signal: early.signal })).rejects.toThrow(/cancelled/i);
    expect(mockedExtractPages).not.toHaveBeenCalled();
    expect(mockedRenderPage).not.toHaveBeenCalled();

    const middle = new AbortController();
    mockedReadPictureText.mockImplementation(async (image) => {
      const index = Number(/page-(\d+)/.exec(image)?.[1] ?? 0);
      if (index === 1) middle.abort();
      return ocrPieces(`Scanned page ${index + 1} has plenty of OCR words for the cancellation check.`);
    });
    await expect(extractPdfPagesWithOcr('/scan.pdf', 0, { maxChars: 10000, batchSize: 4, signal: middle.signal }))
      .rejects.toThrow(/cancelled/i);
    expect(mockedExtractPages).toHaveBeenCalledTimes(1);
    expect(mockedRenderPage).toHaveBeenCalledTimes(2);
    expect(mockedExtractPages).not.toHaveBeenCalledWith('/scan.pdf', 4, 4);
    expect(mockedRNFS.unlink).toHaveBeenCalledWith('/cache/page-0.png');
    expect(mockedRNFS.unlink).toHaveBeenCalledWith('/cache/page-1.png');

    const beforeSave = new AbortController();
    beforeSave.abort();
    await expect(documentService.processDocumentFromPath('/scan.pdf', 'scan.pdf', { signal: beforeSave.signal })).rejects.toThrow(/cancelled/i);
    expect(mockedRNFS.copyFile).not.toHaveBeenCalled();
  });
});
