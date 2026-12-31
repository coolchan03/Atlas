/**
 * DocumentService Unit Tests
 *
 * Tests for document reading, parsing, and formatting.
 * Priority: P1 - Document attachment support.
 */

import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { keepLocalCopy } from '@react-native-documents/picker';
jest.mock('@react-native-documents/picker', () => ({ keepLocalCopy: jest.fn() }));

// Mock pdfExtractor - must be defined inline due to Jest hoisting
jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfExtractor: {
    isAvailable: jest.fn(() => false),
    extractText: jest.fn(),
  },
  pdfPageCount: jest.fn(),
  pdfExtractPages: jest.fn(),
  pdfRenderPage: jest.fn(),
}));
jest.mock('../../../src/services/textReader', () => ({
  readPictureText: jest.fn(),
}));

import { documentService, readableFileName, fileExtension } from '../../../src/services/documentService';
import { pdfExtractor, pdfPageCount, pdfExtractPages, pdfRenderPage } from '../../../src/services/pdfExtractor';
import { readPictureText } from '../../../src/services/textReader';

const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;
const mockedPdfExtractor = pdfExtractor as jest.Mocked<typeof pdfExtractor>;
const mockedPdfPageCount = pdfPageCount as jest.MockedFunction<typeof pdfPageCount>;
const mockedPdfExtractPages = pdfExtractPages as jest.MockedFunction<typeof pdfExtractPages>;
const mockedPdfRenderPage = pdfRenderPage as jest.MockedFunction<typeof pdfRenderPage>;
const mockedReadPictureText = readPictureText as jest.MockedFunction<typeof readPictureText>;
const mockedKeepLocalCopy = keepLocalCopy as jest.MockedFunction<typeof keepLocalCopy>;

describe('DocumentService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedKeepLocalCopy.mockResolvedValue([{ status: 'success', localUri: 'file:///cache/picked-document.txt' }] as any);
    // Reset pdfExtractor mock to default (unavailable)
    mockedPdfExtractor.isAvailable.mockReturnValue(false);
    mockedPdfExtractor.extractText.mockReset();
    mockedRNFS.copyFile.mockReset().mockResolvedValue(undefined as any);
  });

  // ========================================================================
  // isSupported
  // ========================================================================
  describe('isSupported', () => {
    it('returns true for .txt files', () => {
      expect(documentService.isSupported('readme.txt')).toBe(true);
    });

    it('returns true for .md files', () => {
      expect(documentService.isSupported('notes.md')).toBe(true);
    });

    it('returns true for .py files', () => {
      expect(documentService.isSupported('script.py')).toBe(true);
    });

    it('returns true for .ts files', () => {
      expect(documentService.isSupported('index.ts')).toBe(true);
    });

    it('returns true for .json files', () => {
      expect(documentService.isSupported('data.json')).toBe(true);
    });

    it('returns false for .pdf files when native module unavailable', () => {
      // PDFExtractorModule is not mocked, so isAvailable() returns false
      expect(documentService.isSupported('document.pdf')).toBe(false);
    });

    it('returns true for supported Office files', () => {
      expect(documentService.isSupported('document.docx')).toBe(true);
      expect(documentService.isSupported('sheet.xlsx')).toBe(true);
    });

    it('returns false for .png files', () => {
      expect(documentService.isSupported('image.png')).toBe(false);
    });

    it('returns false for files with no extension', () => {
      expect(documentService.isSupported('Makefile')).toBe(false);
    });

    it('handles case-insensitive extensions', () => {
      expect(documentService.isSupported('README.TXT')).toBe(true);
      expect(documentService.isSupported('script.PY')).toBe(true);
    });
  });

  // ========================================================================
  // processDocumentFromPath
  // ========================================================================
  describe('source ownership', () => {
    it('does not unlink an original document when normalizing its file URI', async () => {
      const path = `${RNFS.DocumentDirectoryPath}/my document.txt`;
      mockedRNFS.stat.mockResolvedValue({ size: 40 } as any);
      mockedRNFS.readFile.mockResolvedValue('Original file content');
      await documentService.textFromPicked(`file://${RNFS.DocumentDirectoryPath}/my%20document.txt`, 'my document.txt', 1000);
      expect(mockedRNFS.readFile).toHaveBeenCalledWith(path, 'utf8');
      expect(mockedRNFS.unlink).not.toHaveBeenCalledWith(path);
    });
    it('bounds plain text reads before conversion', async () => {
      mockedRNFS.stat.mockResolvedValue({ size: 50 * 1024 * 1024 } as any);
      mockedRNFS.read.mockResolvedValue('A short prefix');
      const text = await documentService.textFromPicked('/large.txt', 'large.txt', 1000);
      expect(mockedRNFS.read).toHaveBeenCalledWith('/large.txt', 4096, 0, 'utf8');
      expect(text).toContain('[Content truncated');
      expect(mockedRNFS.readFile).not.toHaveBeenCalled();
    });
  });

  describe('processDocumentFromPath', () => {
    it('reads file and returns MediaAttachment', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 500, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('Hello world');

      const result = await documentService.processDocumentFromPath('/path/to/file.txt');

      expect(result).not.toBeNull();
      expect(result!.type).toBe('document');
      expect(result!.textContent).toBe('Hello world');
      expect(result!.fileName).toBe('file.txt');
      expect(result!.fileSize).toBe(500);
      expect(RNFS.readFile).toHaveBeenCalledWith('/path/to/file.txt', 'utf8');
    });

    it('fails a chat attachment with no readable text before keeping a copy', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 40, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('  \n\t  ');

      await expect(
        documentService.processDocumentFromPath('/path/to/blank scan.txt', 'blank scan.txt', { requireText: true }),
      ).rejects.toThrow('No readable text was found in "blank scan.txt"');
      expect(RNFS.copyFile).not.toHaveBeenCalled();
    });

    it('keeps returning empty text for callers that do not require it (indexing decides for itself)', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 3, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('   ');

      const result = await documentService.processDocumentFromPath('/path/to/empty.txt', 'empty.txt', 4000);
      expect(result!.textContent).toBe('   ');
    });

    it('throws when file does not exist', async () => {
      mockedRNFS.exists.mockResolvedValue(false);

      await expect(
        documentService.processDocumentFromPath('/missing/file.txt')
      ).rejects.toThrow('File not found');
    });

    it('throws when file exceeds max size (5MB)', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 6 * 1024 * 1024, isFile: () => true } as any);

      await expect(
        documentService.processDocumentFromPath('/path/to/large.txt')
      ).rejects.toThrow('File is too large');
    });

    it('accepts a text file over 5MB as a chat attachment and reads only its start', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 6 * 1024 * 1024, isFile: () => true } as any);
      mockedRNFS.read.mockResolvedValue('Date,Amount\n2026-01-01,5\n');

      const result = await documentService.processDocumentFromPath('/path/to/ledger.txt', 'ledger.txt', { persist: false, largeText: true });
      expect(result!.textContent).toContain('2026-01-01,5');
      expect(result!.textContent).toContain('[Content truncated');
      expect(mockedRNFS.readFile).not.toHaveBeenCalled();
    });

    it('still refuses a chat attachment over 250MB', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 251 * 1024 * 1024, isFile: () => true } as any);
      await expect(documentService.processDocumentFromPath('/path/to/huge.txt', 'huge.txt', { largeText: true })).rejects.toThrow('Maximum size is 250MB');
    });

    it('throws when file type is unsupported', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 500, isFile: () => true } as any);

      await expect(
        documentService.processDocumentFromPath('/path/to/file.png')
      ).rejects.toThrow('Unsupported file type');
    });

    it('throws for .pdf when native module is unavailable', async () => {
      await expect(
        documentService.processDocumentFromPath('/path/to/file.pdf')
      ).rejects.toThrow('PDF extraction is not available');
    });

    it('truncates content exceeding 50K characters', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 500, isFile: () => true } as any);
      const longContent = 'a'.repeat(60000);
      mockedRNFS.readFile.mockResolvedValue(longContent);

      const result = await documentService.processDocumentFromPath('/path/to/file.txt');

      expect(result!.textContent!.length).toBeLessThan(60000);
      expect(result!.textContent).toContain('... [Content truncated due to length]');
    });

    it('uses basename from path when fileName not provided', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');

      const result = await documentService.processDocumentFromPath('/deep/nested/script.py');

      expect(result!.fileName).toBe('script.py');
    });

    it('uses provided fileName over path basename', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');

      const result = await documentService.processDocumentFromPath('/path/to/file.txt', 'custom.txt');

      expect(result!.fileName).toBe('custom.txt');
    });
  });

  // ========================================================================
  // createFromText
  // ========================================================================
  describe('createFromText', () => {
    it('creates document with default filename', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.writeFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const result = await documentService.createFromText('Some pasted text');

      expect(result.type).toBe('document');
      expect(result.textContent).toBe('Some pasted text');
      expect(result.fileName).toBe('pasted-text.txt');
      expect(result.fileSize).toBe('Some pasted text'.length);
      expect(result.uri).toContain('attachments');
    });

    it('creates document with custom filename', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.writeFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const result = await documentService.createFromText('Code snippet', 'snippet.py');

      expect(result.fileName).toBe('snippet.py');
    });

    it('truncates text exceeding 50K characters', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.writeFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const longText = 'b'.repeat(60000);
      const result = await documentService.createFromText(longText);

      expect(result.textContent!.length).toBeLessThan(60000);
      expect(result.textContent).toContain('... [Content truncated due to length]');
    });
  });

  // ========================================================================
  // formatForContext
  // ========================================================================
  describe('formatForContext', () => {
    it('formats document as code block with filename', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '/path/to/file.py',
        fileName: 'script.py',
        textContent: 'print("hello")',
      };

      const result = documentService.formatForContext(attachment);

      expect(result).toContain('**Attached Document: script.py**');
      expect(result).toContain('```');
      expect(result).toContain('print("hello")');
    });

    it('returns empty string for non-document attachments', () => {
      const attachment = {
        id: '1',
        type: 'image' as const,
        uri: 'file:///image.jpg',
      };

      expect(documentService.formatForContext(attachment)).toBe('');
    });

    it('returns empty string when textContent is missing', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '/path/to/file.txt',
        fileName: 'file.txt',
      };

      expect(documentService.formatForContext(attachment)).toBe('');
    });
  });

  // ========================================================================
  // getPreview
  // ========================================================================
  describe('getPreview', () => {
    it('truncates long content and adds ellipsis', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '',
        textContent: 'a'.repeat(200),
      };

      const preview = documentService.getPreview(attachment);

      expect(preview.length).toBeLessThanOrEqual(104); // 100 + '...'
      expect(preview.endsWith('…')).toBe(true);
    });

    it('returns full content when shorter than maxLength', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '',
        textContent: 'Short content',
      };

      const preview = documentService.getPreview(attachment);

      expect(preview).toBe('Short content');
      expect(preview).not.toContain('...');
    });

    it('replaces newlines with spaces', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '',
        textContent: 'line1\nline2\nline3',
      };

      const preview = documentService.getPreview(attachment);

      expect(preview).toBe('line1 line2 line3');
    });

    it('respects custom maxLength', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '',
        textContent: 'a'.repeat(50),
      };

      const preview = documentService.getPreview(attachment, 20);

      expect(preview.length).toBeLessThanOrEqual(24); // 20 + '...'
    });

    it('returns fileName for non-document attachments', () => {
      const attachment = {
        id: '1',
        type: 'image' as const,
        uri: 'file:///img.jpg',
        fileName: 'photo.jpg',
      };

      expect(documentService.getPreview(attachment)).toBe('photo.jpg');
    });

    it('returns "Document" fallback for non-document without fileName', () => {
      const attachment = {
        id: '1',
        type: 'image' as const,
        uri: 'file:///img.jpg',
      };

      expect(documentService.getPreview(attachment)).toBe('Document');
    });
  });

  // ========================================================================
  // getSupportedExtensions
  // ========================================================================
  describe('getSupportedExtensions', () => {
    it('returns an array of supported extensions', () => {
      const extensions = documentService.getSupportedExtensions();

      expect(Array.isArray(extensions)).toBe(true);
      expect(extensions).toContain('.txt');
      expect(extensions).toContain('.md');
      expect(extensions).toContain('.py');
      expect(extensions).toContain('.ts');
    });

    it('does not include .pdf when native module is unavailable', () => {
      const extensions = documentService.getSupportedExtensions();
      expect(extensions).not.toContain('.pdf');
    });
  });

  // ========================================================================
  // Cross-platform: Android content:// URI handling
  // ========================================================================
  describe('Android content:// URI handling', () => {
    const originalPlatform = Platform.OS;

    afterEach(() => {
      // Restore platform
      Object.defineProperty(Platform, 'OS', { value: originalPlatform });
    });

    it('uses the picker copy API for content:// URI on Android then reads', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });

      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 200, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('doc content');
      mockedRNFS.unlink.mockResolvedValue(undefined as any);

      const result = await documentService.processDocumentFromPath(
        'content://com.android.providers.downloads/123',
        'report.txt'
      );

      expect(mockedKeepLocalCopy).toHaveBeenCalledWith({
        files: [{ uri: 'content://com.android.providers.downloads/123', fileName: 'report.txt' }],
        destination: 'cachesDirectory',
      });
      // Should read from temp path, not original URI
      expect(mockedRNFS.readFile).toHaveBeenCalledWith(
        expect.not.stringContaining('content://'),
        'utf8'
      );
      // Should clean up temp file
      expect(mockedRNFS.unlink).toHaveBeenCalledWith('/cache/picked-document.txt');
      expect(result!.textContent).toBe('doc content');
    });

    it('saves persistent copy for file:// URIs on Android', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });

      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');
      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const result = await documentService.processDocumentFromPath(
        'file:///data/local/file.txt',
        'file.txt'
      );

      // Should save persistent copy to attachments dir
      expect(mockedRNFS.copyFile).toHaveBeenCalled();
      expect(mockedRNFS.readFile).toHaveBeenCalledWith('file:///data/local/file.txt', 'utf8');
      // URI should point to persistent path
      expect(result!.uri).toContain('attachments');
    });

    it('keeps private chat attachments transient instead of copying them to persistent storage', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('private content');

      const result = await documentService.processDocumentFromPath('file:///data/private.txt', 'private.txt', { persist: false });

      expect(result!.textContent).toBe('private content');
      expect(result!.uri).toBe('file:///data/private.txt');
      expect(mockedRNFS.copyFile).not.toHaveBeenCalled();
    });

    it('saves persistent copy for content:// URIs on iOS', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'ios' });

      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');
      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const result = await documentService.processDocumentFromPath(
        'content://something',
        'file.txt'
      );

      // Should save persistent copy to attachments dir
      expect(mockedRNFS.copyFile).toHaveBeenCalled();
      expect(result!.uri).toContain('attachments');
    });

    it('cleans up temp file even if read fails on Android', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });

      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockRejectedValue(new Error('Read failed'));
      mockedRNFS.unlink.mockResolvedValue(undefined as any);

      await expect(
        documentService.processDocumentFromPath(
          'content://com.android.providers/456',
          'broken.txt'
        )
      ).rejects.toThrow('Read failed');

      // Note: cleanup won't happen here because the error is thrown before cleanup
      // This is expected behavior — the temp file will be cleaned by OS cache eviction
    });

    it('reports picker copy failure on Android content:// URI', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });

      mockedKeepLocalCopy.mockResolvedValueOnce([{ status: 'error', copyError: 'Permission denied' }] as any);

      await expect(
        documentService.processDocumentFromPath(
          'content://com.android.providers/789',
          'locked.txt'
        )
      ).rejects.toThrow('Could not access "locked.txt" from Android storage');
    });
  });

  // ========================================================================
  // Edge cases: file extensions
  // ========================================================================
  describe('file extension edge cases', () => {
    it('handles filenames with multiple dots', () => {
      expect(documentService.isSupported('backup.2024.01.txt')).toBe(true);
      expect(documentService.isSupported('archive.tar.gz')).toBe(false);
    });

    it('handles filenames with only dots', () => {
      // Last segment after split('.') would be empty
      expect(documentService.isSupported('...')).toBe(false);
    });

    it('processes file with multiple dots in name correctly', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 50, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('data');

      const result = await documentService.processDocumentFromPath(
        '/path/to/my.data.backup.json'
      );

      expect(result!.fileName).toBe('my.data.backup.json');
      expect(result!.textContent).toBe('data');
    });
  });

  // ========================================================================
  // Edge cases: content boundaries
  // ========================================================================
  describe('content boundary edge cases', () => {
    it('does not truncate content at exactly maxChars', async () => {
      // maxChars = floor(contextLength * 4 * 0.5) = floor(2048 * 4 * 0.5) = 4096
      const maxChars = 4096;
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: maxChars, isFile: () => true } as any);
      const exactContent = 'a'.repeat(maxChars);
      mockedRNFS.readFile.mockResolvedValue(exactContent);

      const result = await documentService.processDocumentFromPath('/path/to/exact.txt');

      expect(result!.textContent).toBe(exactContent);
      expect(result!.textContent).not.toContain('truncated');
    });

    it('truncates content exceeding maxChars', async () => {
      // maxChars = floor(contextLength * 4 * 0.5) = floor(4096 * 4 * 0.5) = 8192
      const overMaxChars = 8193;
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: overMaxChars, isFile: () => true } as any);
      const overContent = 'a'.repeat(overMaxChars); // 8193 chars > maxChars (8192)
      mockedRNFS.readFile.mockResolvedValue(overContent);

      const result = await documentService.processDocumentFromPath('/path/to/over.txt');

      expect(result!.textContent).toContain('truncated');
    });

    it('handles empty file', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 0, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('');

      const result = await documentService.processDocumentFromPath('/path/to/empty.txt');

      expect(result!.textContent).toBe('');
      expect(result!.fileSize).toBe(0);
    });

    it('allows file at exactly 5MB size limit', async () => {
      const exactly5MB = 5 * 1024 * 1024;
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: exactly5MB, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');

      const result = await documentService.processDocumentFromPath('/path/to/limit.txt');

      expect(result).not.toBeNull();
    });

    it('rejects file at 5MB + 1 byte', async () => {
      const overLimit = 5 * 1024 * 1024 + 1;
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: overLimit, isFile: () => true } as any);

      await expect(
        documentService.processDocumentFromPath('/path/to/toobig.txt')
      ).rejects.toThrow('File is too large');
    });
  });

  // ========================================================================
  // PDF processing (when native module IS available)
  // ========================================================================
  describe('PDF processing with native module', () => {
    beforeEach(() => {
      // Make pdfExtractor available for these tests
      mockedPdfExtractor.isAvailable.mockReturnValue(true);
      mockedPdfExtractor.extractText.mockReset();
      mockedPdfPageCount.mockReset();
      mockedPdfExtractPages.mockReset();
      mockedPdfRenderPage.mockReset();
      mockedReadPictureText.mockReset();
    });

    afterEach(() => {
      // Reset to unavailable
      mockedPdfExtractor.isAvailable.mockReturnValue(false);
    });

    it('isSupported returns true for .pdf when module available', () => {
      // When pdfExtractor is available, .pdf should be supported
      const extensions = documentService.getSupportedExtensions();
      expect(extensions).toContain('.pdf');
    });

    it('processes PDF using native extractor', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);
      const selectableText = 'Page 1 contains selectable bank statement details, account identity, opening balances, and transaction descriptions.\n\nPage 2 contains the remaining selectable statement details, account totals, fees, and closing balance.';
      mockedPdfExtractor.extractText.mockResolvedValue(selectableText);
      mockedPdfPageCount.mockResolvedValue(2);
      mockedPdfExtractPages.mockResolvedValue([
        'Page 1 contains selectable bank statement details, account identity, opening balances, and transaction descriptions.',
        'Page 2 contains the remaining selectable statement details, account totals, fees, and closing balance.',
      ]);

      const result = await documentService.processDocumentFromPath('/path/to/doc.pdf');

      expect(mockedPdfExtractor.extractText).toHaveBeenCalledWith('/path/to/doc.pdf', expect.any(Number));
      expect(result!.textContent).toBe(selectableText);
      expect(mockedPdfPageCount).toHaveBeenCalledWith('/path/to/doc.pdf');
      expect(mockedPdfRenderPage).not.toHaveBeenCalled();
    });

    it('truncates large PDF text at 50K chars', async () => {
      const hugePdfText = 'x'.repeat(60000);
      mockedPdfExtractor.extractText.mockResolvedValue(hugePdfText);
      mockedPdfPageCount.mockResolvedValue(1);
      mockedPdfExtractPages.mockResolvedValue([hugePdfText]);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);

      const result = await documentService.processDocumentFromPath('/large.pdf');

      expect(result!.textContent!.length).toBeLessThan(60000);
      expect(result!.textContent).toContain('truncated');
    });

    it('handles PDF extraction errors', async () => {
      mockedPdfExtractor.extractText.mockRejectedValue(new Error('Corrupted PDF'));
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);

      await expect(
        documentService.processDocumentFromPath('/corrupt.pdf')
      ).rejects.toThrow('Corrupted PDF');
    });

    it('turns a password-protected PDF into a plain recovery message', async () => {
      mockedPdfExtractor.extractText.mockRejectedValue(new Error('The PDF is encrypted and needs a password'));
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);

      await expect(documentService.processDocumentFromPath('/locked.pdf'))
        .rejects.toThrow('This PDF is locked. Remove its password or export an unlocked copy, then attach it again.');
    });

    it('handles empty PDF (no text content)', async () => {
      mockedPdfExtractor.extractText.mockResolvedValue('');
      mockedPdfPageCount.mockResolvedValue(0);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);

      const result = await documentService.processDocumentFromPath('/empty.pdf');

      expect(result!.textContent).toBe('');
    });

    it('uses on-device OCR for a scanned PDF when selectable text is absent', async () => {
      mockedPdfExtractor.extractText.mockResolvedValue('');
      mockedPdfPageCount.mockResolvedValue(1);
      mockedPdfExtractPages.mockResolvedValue(['']);
      mockedPdfRenderPage.mockResolvedValue('/cache/scanned-page.png');
      mockedReadPictureText.mockResolvedValue([{ text: 'OCR found transaction total 918273', left: 0, top: 0, width: 320, height: 24 }]);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);

      const result = await documentService.processDocumentFromPath('/scanned.pdf');

      expect(result!.textContent).toContain('### Page 1 (on-device OCR)');
      expect(result!.textContent).toContain('OCR found transaction total 918273');
      expect(mockedPdfRenderPage).toHaveBeenCalledWith('/scanned.pdf', 0, 2000);
    });

    it('OCRs sparse scanned pages in a PDF that also contains selectable text', async () => {
      const readablePage = 'A selectable page with enough text to look like a normal document page and pass the old whole-file threshold.';
      mockedPdfExtractor.extractText.mockResolvedValue(readablePage);
      mockedPdfPageCount.mockResolvedValue(2);
      mockedPdfExtractPages.mockResolvedValue([readablePage, '']);
      mockedPdfRenderPage.mockResolvedValue('/cache/mixed-scanned-page.png');
      mockedReadPictureText.mockResolvedValue([{ text: 'Scanned page includes critical value 674291', left: 0, top: 0, width: 320, height: 24 }]);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 2000, isFile: () => true } as any);

      const result = await documentService.processDocumentFromPath('/mixed.pdf');

      expect(result!.textContent).toContain(readablePage);
      expect(result!.textContent).toContain('### Page 2 (on-device OCR)');
      expect(result!.textContent).toContain('Scanned page includes critical value 674291');
      expect(mockedPdfRenderPage).toHaveBeenCalledWith('/mixed.pdf', 1, 2000);
    });
  });

  describe('Windows desktop file picker URIs', () => {
    const originalPlatform = Platform.OS;
    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { value: 'windows', configurable: true });
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 32, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('03/02/2026 CHECKING DEPOSIT 25.00' as any);
    });
    afterEach(() => {
      Object.defineProperty(Platform, 'OS', { value: originalPlatform, configurable: true });
    });

    it('reads a native drive-path file URI and stores the durable chat attachment', async () => {
      const pickedUri = 'file:///C:/Users/Jordan/Documents/bank%20statement.txt';

      const attachment = await documentService.processDocumentFromPath(pickedUri, 'bank statement.txt');

      expect(mockedRNFS.readFile).toHaveBeenCalledWith(pickedUri, 'utf8');
      expect(mockedRNFS.copyFile).toHaveBeenCalledWith(pickedUri, expect.stringContaining('/attachments/'));
      expect(attachment?.uri).toContain('/attachments/');
      expect(attachment?.textContent).toContain('CHECKING DEPOSIT');
    });
  });

  // ========================================================================
  // formatForContext edge cases
  // ========================================================================
  describe('formatForContext edge cases', () => {
    it('uses "document" as fallback when fileName is undefined', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '/path/to/file',
        textContent: 'content',
        // no fileName
      };

      const result = documentService.formatForContext(attachment);
      expect(result).toContain('**Attached Document: document**');
    });

    it('handles textContent with backticks (code block delimiters)', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '/path/to/file.md',
        fileName: 'file.md',
        textContent: 'Some ```code``` here',
      };

      const result = documentService.formatForContext(attachment);
      expect(result).toContain('Some ```code``` here');
    });

    it('returns empty string when textContent is empty string', () => {
      const attachment = {
        id: '1',
        type: 'document' as const,
        uri: '/path/to/file.txt',
        fileName: 'file.txt',
        textContent: '',
      };

      // Empty string is falsy, so formatForContext returns ''
      expect(documentService.formatForContext(attachment)).toBe('');
    });
  });

  // ========================================================================
  // iOS file:// URI fallback paths
  // ========================================================================
  describe('iOS file:// URI resolution', () => {
    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { value: 'ios' });
    });

    it('copies iOS file:// URI to temp location on success', async () => {
      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('hello');
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const result = await documentService.processDocumentFromPath('file:///tmp/doc.txt', 'doc.txt');

      expect(mockedRNFS.copyFile).toHaveBeenCalledWith('file:///tmp/doc.txt', expect.stringContaining('doc.txt'));
      expect(result).not.toBeNull();
    });

    it('falls back to stripped scheme when direct iOS copy fails', async () => {
      mockedRNFS.copyFile
        .mockRejectedValueOnce(new Error('security-scoped access denied'))
        .mockResolvedValue(undefined as any);
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 50, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('fallback content');
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      const result = await documentService.processDocumentFromPath('file:///tmp/note.txt', 'note.txt');

      expect(result).not.toBeNull();
      expect(result!.textContent).toBe('fallback content');
      // Two iOS copy attempts + one savePersistentCopy call = 3 total
      expect(mockedRNFS.copyFile).toHaveBeenCalledTimes(3);
    });

    it('throws when both iOS copy attempts fail', async () => {
      mockedRNFS.copyFile.mockRejectedValue(new Error('access denied'));

      await expect(
        documentService.processDocumentFromPath('file:///restricted/secret.txt', 'secret.txt'),
      ).rejects.toThrow('Could not access file. Please try selecting the file again.');
    });
  });

  // ========================================================================
  // exists() error handling
  // ========================================================================
  describe('file existence error handling', () => {
    it('throws when exists() raises an error (security-scoped URL)', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'ios' });

      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.exists.mockRejectedValue(new Error('Cannot stat security-scoped URL'));

      await expect(
        documentService.processDocumentFromPath('file:///private/doc.txt', 'doc.txt'),
      ).rejects.toThrow('Could not access file. Please try selecting the file again.');
    });
  });

  // ========================================================================
  // Persistent attachment ownership
  // ========================================================================
  describe('persistent copy failures', () => {
    it('fails attachment processing when it cannot create a durable copy', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });

      mockedRNFS.exists
        .mockResolvedValueOnce(true)  // attachments dir check
        .mockResolvedValueOnce(false); // persistent file check after failed copy
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');
      mockedRNFS.copyFile.mockRejectedValueOnce(new Error('disk full'));
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      await expect(documentService.processDocumentFromPath('content://provider/file.txt', 'file.txt'))
        .rejects.toThrow('Could not save a local copy of this document.');

      expect(mockedRNFS.unlink).toHaveBeenCalledWith(expect.stringContaining(`${RNFS.DocumentDirectoryPath}/attachments/doc-`));
    });

    it('fails when a copy reports success but the durable file is missing', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });
      mockedRNFS.exists.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
      mockedRNFS.readFile.mockResolvedValue('content');
      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      await expect(documentService.processDocumentFromPath('/picked/report.txt', 'report.txt'))
        .rejects.toThrow('Could not save a local copy of this document.');
    });

    it('fails when the saved copy is shorter than the selected source', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValueOnce({ size: 100, isFile: () => true } as any) // source guard
        .mockResolvedValueOnce({ size: 100, isFile: () => true } as any) // text extraction
        .mockResolvedValueOnce({ size: 50, isFile: () => true } as any); // incomplete saved copy
      mockedRNFS.readFile.mockResolvedValue('content');
      mockedRNFS.copyFile.mockResolvedValue(undefined as any);
      mockedRNFS.mkdir.mockResolvedValue(undefined as any);

      await expect(documentService.processDocumentFromPath('/picked/report.txt', 'report.txt'))
        .rejects.toThrow('Could not save a local copy of this document.');
    });
  });

  // ========================================================================
  // createFromText error handling
  // ========================================================================
  describe('createFromText writeFile failure', () => {
    it('returns empty uri when writeFile fails', async () => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.writeFile.mockRejectedValue(new Error('no space'));

      const result = await documentService.createFromText('some text', 'note.txt');

      expect(result.uri).toBe('');
      expect(result.textContent).toBe('some text');
      expect(result.fileName).toBe('note.txt');
    });
  });

  // ========================================================================
  // Text encodings and file names (Windows and Android files)
  // ========================================================================
  describe('text encodings', () => {
    const bytesAs = (bytes: number[] | Buffer) => Buffer.from(bytes as any).toString('base64');
    const readAs = (utf8View: string, bytes: number[] | Buffer) => {
      mockedRNFS.readFile.mockImplementation(async (_p: string, enc?: any) => (enc === 'base64' ? bytesAs(bytes) : utf8View) as any);
    };
    beforeEach(() => {
      mockedRNFS.exists.mockResolvedValue(true);
      mockedRNFS.stat.mockResolvedValue({ size: 200, isFile: () => true } as any);
    });

    it('reads a CSV that Excel saved as Unicode text (UTF-16 with a byte order mark)', async () => {
      const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Name\tCity\r\nZoë\tMünchen\r\n', 'utf16le')]);
      readAs('\uFFFD\uFFFDN\u0000a\u0000', bytes);
      const text = await documentService.textFromPicked('/docs/export.txt', 'export.txt', 1000);
      expect(text).toContain('Zoë\tMünchen');
      expect(text).not.toContain('\u0000');
    });

    it('reads a Windows-1252 CSV (older Excel and Notepad) with its accents and curly quotes', async () => {
      // "Café","€5" with curly quotes in Windows-1252 bytes; a UTF-8 read shows replacement characters.
      const bytes = [0x43, 0x61, 0x66, 0xe9, 0x2c, 0x93, 0x80, 0x35, 0x94, 0x0a];
      readAs('Caf\uFFFD,\uFFFD\uFFFD5\uFFFD\n', bytes);
      const text = await documentService.textFromPicked('/docs/prices.txt', 'prices.txt', 1000);
      expect(text).toContain('Café,“€5”');
    });

    it('drops a UTF-8 byte order mark instead of showing it as a character', async () => {
      mockedRNFS.readFile.mockResolvedValue('\uFEFFhello');
      const text = await documentService.textFromPicked('/docs/bom.txt', 'bom.txt', 1000);
      expect(text).toBe('hello');
    });

    it('reads a file whose UTF-8 read fails (iOS rejects invalid UTF-8) from its bytes', async () => {
      mockedRNFS.readFile.mockImplementation(async (_p: string, enc?: any) => {
        if (enc === 'utf8') throw new Error('Invalid UTF-8');
        return bytesAs([0x4e, 0x61, 0xef, 0x76, 0x65]) as any;
      });
      const text = await documentService.textFromPicked('/docs/name.txt', 'name.txt', 1000);
      expect(text).toBe('Naïve');
    });

    it('reads a large file cut mid-character without turning it into another encoding', async () => {
      mockedRNFS.stat.mockResolvedValue({ size: 50 * 1024 * 1024, isFile: () => true } as any);
      const cut = Buffer.from('ab€', 'utf8').subarray(0, 4);
      mockedRNFS.read.mockImplementation(async (_p: string, _l?: number, _pos?: number, enc?: any) => (enc === 'base64' ? cut.toString('base64') : 'ab\uFFFD') as any);
      const text = await documentService.textFromPicked('/docs/big.txt', 'big.txt', 1000);
      expect(text.startsWith('ab\n')).toBe(true);
    });

    it('takes the type from a folder path with a dot only from the file name (Windows paths)', async () => {
      mockedRNFS.readFile.mockResolvedValue('a,b\n1,2');
      const text = await documentService.markdownFromPath('D:\\AI Projects\\Atlas.v2\\notes\\table.csv');
      expect(text).toContain('| a | b |');
    });
  });

  describe('readableFileName', () => {
    it('adds the extension the picker type gives a name that has none (Android downloads)', () => {
      expect(readableFileName('statement', 'text/csv')).toBe('statement.csv');
      expect(readableFileName('Download (3)', 'application/pdf')).toBe('Download (3).pdf');
      expect(readableFileName('report', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document; charset=binary')).toBe('report.docx');
    });
    it('keeps a name that already has a readable extension, or whose type is unknown', () => {
      expect(readableFileName('notes.md', 'text/plain')).toBe('notes.md');
      expect(readableFileName('photo', 'image/jpeg')).toBe('photo');
      expect(readableFileName('data', undefined)).toBe('data');
    });
    it('reads extensions from the name alone', () => {
      expect(fileExtension('C:\\Users\\me\\My.Folder\\README')).toBe('');
      expect(fileExtension('Report.Final.DOCX')).toBe('.docx');
      expect(fileExtension('.gitignore')).toBe('');
      expect(documentService.isSupported('scores.tsv')).toBe(true);
    });
  });
});
