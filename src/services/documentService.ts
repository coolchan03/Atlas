import { logIgnored } from '../utils/logIgnored';
/**
 * DocumentService - Handles reading and parsing document files
 * Supports: text files, code files, CSV, JSON, PDF, and other text-based formats
 */

import logger from '../utils/logger';
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { keepLocalCopy } from '@react-native-documents/picker';
import { MediaAttachment } from '../types';
import { pdfExtractor, pdfExtractPages, pdfPageCount, pdfRenderPage } from './pdfExtractor';
import { readPictureText } from './textReader';
import { piecesToText } from '../accounting/bankStatements/ocrLayout';
import { useAppStore } from '../stores/appStore';
import { APP_CONFIG } from '../constants';
import { OFFICE_EXTENSIONS, extractOffice, extractOfficeMarkdown } from './officeExtract';
import { toMarkdown } from './markdownConvert';
import { localUniqueId } from '../utils/uniqueId';
import { base64ToBytes, decodeTextBytes } from '../utils/textDecode';
import { PDF_EXTENSION, TEXT_EXTENSIONS, fileExtension, looksMisdecoded, textPage } from './documentText';

export { fileExtension, readableFileName, looksMisdecoded } from './documentText';

// The most of a text file read at once for an attachment (5MB). A bigger text file is still accepted: its start is read and the
// rest is reached page by page, up to CHUNK_READ_LIMIT.
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const CHUNK_READ_LIMIT = 64 * 1024 * 1024;
// PDFs, office files and text files themselves may be this big: only what is needed is read from them.
const MAX_DOCUMENT_SIZE = 250 * 1024 * 1024;

// Persistent directory for attached documents
const ATTACHMENTS_DIR = `${RNFS.DocumentDirectoryPath}/attachments`;

const TRUNCATION_NOTE = '\n\n... [Content truncated due to length]';

/** Read a scanned PDF page with the device OCR after selectable text extraction comes up empty. */
async function pdfPageTextWithOcr(path: string, index: number, selectableText: string): Promise<{ text: string; source: 'selectable text' | 'on-device OCR' }> {
  if (selectableText.replace(/\s/g, '').length >= 60) return { text: selectableText, source: 'selectable text' };
  let image: string | undefined;
  try {
    image = await pdfRenderPage(path, index, 2000);
    const pieces = await readPictureText(image);
    const ocrText = piecesToText(pieces ?? []);
    return ocrText.replace(/\s/g, '').length >= 20
      ? { text: ocrText, source: 'on-device OCR' }
      : { text: selectableText, source: 'selectable text' };
  } catch (error) {
    logIgnored('documentService PDF OCR')(error);
    return { text: selectableText, source: 'selectable text' };
  } finally {
    if (image) await RNFS.unlink(image.replace(/^file:\/\//, '')).catch(() => undefined);
  }
}

/** Keep native PDF extraction as the fast path, but detect sparse pages in mixed text/scan PDFs. */
async function pdfTextWithOcr(path: string, selectableText: string, maxChars: number): Promise<string> {
  try {
    const pages = await pdfPageCount(path);
    if (!Number.isFinite(pages) || pages <= 0) return selectableText;
    const scannedPages: string[] = [];
    let nativeCharacterCount = 0;
    let hasSparsePage = false;
    for (let start = 0; start < pages; start += 4) {
      const batchTexts = await pdfExtractPages(path, start, Math.min(4, pages - start));
      for (let offset = 0; offset < batchTexts.length; offset += 1) {
        const text = batchTexts[offset] ?? '';
        scannedPages.push(text);
        nativeCharacterCount += text.replace(/\s/g, '').length;
        if (text.replace(/\s/g, '').length < 60) hasSparsePage = true;
      }
      // The initial attachment context is bounded. Later pages remain available through readAttachmentChunk.
      if (nativeCharacterCount >= maxChars) break;
    }
    if (!hasSparsePage) return selectableText;

    const sections: string[] = [];
    let characterCount = 0;
    for (let index = 0; index < scannedPages.length; index += 1) {
      const page = await pdfPageTextWithOcr(path, index, scannedPages[index]);
      if (!page.text.trim()) continue;
      const source = page.source === 'on-device OCR' ? ' (on-device OCR)' : '';
      const section = `### Page ${index + 1}${source}\n${page.text}`;
      if (characterCount + section.length > maxChars) {
        const remaining = Math.max(0, maxChars - characterCount);
        if (remaining) sections.push(section.slice(0, remaining));
        sections.push('... [Content truncated due to length]');
        break;
      }
      sections.push(section);
      characterCount += section.length + (sections.length > 1 ? 2 : 0);
    }
    if (scannedPages.length < pages && !sections.some((section) => section.includes('[Content truncated'))) {
      sections.push('... [Additional PDF pages available through document retrieval]');
    }
    return sections.length ? sections.join('\n\n') : selectableText;
  } catch (error) {
    logIgnored('documentService PDF OCR fallback')(error);
    return selectableText;
  }
}

/** True when extracted document text has something besides whitespace and the truncation marker. */
export function hasReadableText(text: string | undefined): boolean {
  return !!text && text.replace('[Content truncated due to length]', '').replace(/[\s.]/g, '').length > 0;
}

export interface ProcessDocumentOptions {
  persist?: boolean;
  requireText?: boolean;
  /**
   * Accept a text file over 5MB, reading its start now (chat attachments, which the model can read on page by page). Other
   * callers, like knowledge-base indexing, need the whole text and keep the 5MB limit.
   */
  largeText?: boolean;
}

/** Splits the legacy numeric limit from the options object processDocumentFromPath also accepts. */
function resolveProcessOptions(maxCharsOrOptions: number | ProcessDocumentOptions | undefined): { maxChars: number; persist: boolean; requireText: boolean; largeText: boolean } {
  const options = typeof maxCharsOrOptions === 'object' ? maxCharsOrOptions : {};
  const defaultChars = Math.floor((useAppStore.getState().settings.contextLength || APP_CONFIG.maxContextLength) * 4 * 0.5);
  return {
    maxChars: typeof maxCharsOrOptions === 'number' ? maxCharsOrOptions : defaultChars,
    persist: options.persist !== false,
    requireText: options.requireText === true,
    largeText: options.largeText === true,
  };
}

function assertReadableText(text: string, name: string): void {
  if (!hasReadableText(text)) {
    throw new Error(`No readable text was found in "${name}". If it is a scan or a picture, try a clearer copy, or attach it as an image for a vision model.`);
  }
}

interface ResolvedDocument { path: string; temporary: boolean }

class DocumentService {
  /**
   * Ensure the persistent attachments directory exists
   */
  private async ensureAttachmentsDir(): Promise<void> {
    const exists = await RNFS.exists(ATTACHMENTS_DIR);
    if (!exists) {
      await RNFS.mkdir(ATTACHMENTS_DIR);
    }
  }
  /**
   * Check if a file extension is supported
   */
  isSupported(fileName: string): boolean {
    const extension = fileExtension(fileName);
    if (extension === PDF_EXTENSION && pdfExtractor.isAvailable()) {
      return true;
    }
    return TEXT_EXTENSIONS.includes(extension) || OFFICE_EXTENSIONS.includes(extension);
  }

  /**
   * Resolve a document picker URI to a local file path by copying to temp cache.
   * - Android: content:// URIs need to be copied to a readable location
   * - iOS: file:// URIs from document picker are security-scoped and need to be copied
   * - Note: Files from keepLocalCopy are already in app's Documents directory
   */
  private async resolveContentUri(uri: string, fileName: string): Promise<ResolvedDocument> {
    logger.log('[DocumentService] resolveContentUri');

    // Check if this is a file from keepLocalCopy - it would be in our app's Documents directory
    // keepLocalCopy returns paths like: file:///Users/.../App/Documents/filename
    // RNFS.DocumentDirectoryPath is the app's Documents directory (without file://)
    const documentsPath = RNFS.DocumentDirectoryPath;

    // Decode URL-encoded characters (like %20 for spaces) and strip file:// prefix
    // This is critical because RNFS.exists() needs decoded paths, not URL-encoded
    let decodedUri = uri;
    try { decodedUri = decodeURIComponent(uri); } catch (skippedError) { /* Malformed picker URI: preserve literal path. */ logIgnored('documentService.ts line 69')(skippedError); }
    const cleanUri = decodedUri.replace(/^file:\/\//, '');

    // Only skip copying if the file is exactly in our app's Documents directory
    // This must be a precise match to avoid security-scoped URLs from document picker
    if (cleanUri.startsWith(`${documentsPath.replace(/\/+$/, '')}/`)) {
      logger.log(`[DocumentService] File is in app Documents directory, using directly`);
      return { path: cleanUri, temporary: false };
    }

    // Android: content:// URIs
    if (Platform.OS === 'android' && uri.startsWith('content://')) {
      const [copy] = await keepLocalCopy({
        files: [{ uri, fileName }],
        destination: 'cachesDirectory',
      });
      if (copy?.status !== 'success' || !copy.localUri) {
        throw new Error(`Could not access "${fileName}" from Android storage. Please select it again.`);
      }
      let localUri = copy.localUri;
      try { localUri = decodeURIComponent(localUri); } catch (skippedError) { logIgnored('documentService Android local copy URI')(skippedError); }
      const localPath = localUri.replace(/^file:\/\//, '');
      logger.log('[DocumentService] Copied Android content URI to app cache');
      return { path: localPath, temporary: true };
    }

    // iOS: file:// URIs from document picker are security-scoped
    // Copy to a temp location that we can access directly
    if (Platform.OS === 'ios' && uri.startsWith('file://')) {
      const tempPath = `${RNFS.CachesDirectoryPath}/${localUniqueId('doc')}_${fileName}`;
      try {
        // RNFS.copyFile can handle file:// URIs by copying the underlying file
        await RNFS.copyFile(uri, tempPath);
        logger.log('[DocumentService] Copied iOS file:// URI to app storage');
        return { path: tempPath, temporary: true };
      } catch (_copyError) {
        // If direct copy fails, try stripping the file:// prefix
        const pathWithoutScheme = decodedUri.replace(/^file:\/\//, '');
        try {
          await RNFS.copyFile(pathWithoutScheme, tempPath);
          logger.log('[DocumentService] Copied (fallback) to app storage');
          return { path: tempPath, temporary: true };
        } catch {
          await RNFS.unlink(tempPath).catch(() => undefined);
          logger.error(`[DocumentService] Both copy attempts failed`);
          throw new Error(`Could not access file. Please try selecting the file again.`);
        }
      }
    }

    logger.log('[DocumentService] Returning URI as-is');
    return { path: uri, temporary: false };
  }

  private validateFileType(extension: string, isPdf: boolean): void {
    if (!isPdf && !TEXT_EXTENSIONS.includes(extension) && !OFFICE_EXTENSIONS.includes(extension)) {
      throw new Error(`Unsupported file type: ${extension}. Supported: PDF, Word, PowerPoint, Excel, OpenDocument, EPUB, RTF, text, CSV, JSON and code files`);
    }
    if (isPdf && !pdfExtractor.isAvailable()) {
      throw new Error('PDF extraction is not available on this device');
    }
  }

  /**
   * A text file's text, read as bytes and decoded by what the bytes are (UTF-8, UTF-16 or Windows-1252), so a CSV saved by
   * Excel or a note saved by an older Windows program reads correctly. At most [limit] bytes are read; [partial] says whether
   * the file is longer than that.
   */
  private async readTextFile(path: string, size: number, limit: number): Promise<{ text: string; partial: boolean }> {
    const partial = size > limit;
    // Most files are UTF-8, so they are read as UTF-8 first. Only when that read shows signs of another encoding (a character
    // that did not decode, a zero byte from UTF-16, or a failed read) are the bytes read and decoded by what they are.
    let text: string | undefined;
    try { text = partial ? await RNFS.read(path, limit, 0, 'utf8') : await RNFS.readFile(path, 'utf8'); }
    catch (utf8Error) { logIgnored('documentService text file is not UTF-8')(utf8Error); }
    if (text !== undefined && !looksMisdecoded(text)) return { text: text.replace(/^\uFEFF/, ''), partial };
    const b64 = partial ? await RNFS.read(path, limit, 0, 'base64') : await RNFS.readFile(path, 'base64');
    return { text: decodeTextBytes(base64ToBytes(b64), partial).text, partial };
  }

  private async readContent(resolvedPath: string, isPdf: boolean, opts: { maxChars: number; ext: string; forceMarkdown?: boolean; readLimit?: number }): Promise<string> {
    const { maxChars, ext, forceMarkdown = false } = opts;
    logger.log(`[DocumentService] readContent called - isPdf: ${isPdf}, maxChars: ${maxChars}`);
    // The AI reads Markdown (headings, lists, tables) better than flat text, so documents are converted to it (Chat settings).
    const markdown = forceMarkdown || useAppStore.getState().settings.convertToMarkdown !== false;
    if (OFFICE_EXTENSIONS.includes(ext)) return markdown ? extractOfficeMarkdown(resolvedPath, ext, maxChars) : extractOffice(resolvedPath, ext, maxChars);
    try {
      // Never load an arbitrarily large plain-text file into the JS heap just to truncate it.
      const readLimit = Math.min(opts.readLimit ?? MAX_FILE_SIZE, Math.max(4096, maxChars * 4));
      let partial = false;
      let raw: string;
      if (isPdf) raw = await pdfTextWithOcr(resolvedPath, await pdfExtractor.extractText(resolvedPath, maxChars), maxChars);
      else ({ text: raw, partial } = await this.readTextFile(resolvedPath, Number((await RNFS.stat(resolvedPath)).size), readLimit));
      logger.log(`[DocumentService] Successfully read ${raw.length} characters`);
      const text = markdown ? toMarkdown(raw, ext) : raw;
      if (partial || text.length > maxChars) {
        return `${text.substring(0, maxChars)}${TRUNCATION_NOTE}`;
      }
      return text;
    } catch (error: any) {
      logger.error(`[DocumentService] Error reading content:`, error?.message || error);
      // A locked PDF is not a damaged file: say how to recover instead of showing the native error.
      if (isPdf && /password|encrypted|locked|decrypt/i.test(String(error?.message || error || ''))) {
        throw new Error('This PDF is locked. Remove its password or export an unlocked copy, then attach it again.');
      }
      throw error;
    }
  }

  /** A file's text as Markdown whatever the Chat setting says (for converting files to .md). Nothing is copied or kept. */
  async markdownFromPath(path: string, maxChars = 2_000_000): Promise<string> {
    const extension = fileExtension(path);
    const isPdf = extension === PDF_EXTENSION;
    this.validateFileType(extension, isPdf);
    return this.readContent(path, isPdf, { maxChars, ext: extension, forceMarkdown: true });
  }

  /** Runs [work] with a readable path to a picked file; any temporary copy is removed afterwards. */
  async withLocalCopy<T>(uri: string, fileName: string, work: (path: string) => Promise<T>): Promise<T> {
    const resolved = await this.resolveContentUri(uri, fileName.replaceAll(/[\\/]/g, '_'));
    try {
      return await work(resolved.path);
    } finally {
      if (resolved.temporary) await RNFS.unlink(resolved.path).catch(() => undefined);
    }
  }

  /** Only the text of a picked file, up to [maxChars]. Nothing is kept: any temporary copy is removed (used by read aloud). */
  async textFromPicked(filePath: string, fileName: string, maxChars: number): Promise<string> {
    const name = fileName.replaceAll(/[\\/]/g, '_');
    const extension = fileExtension(name);
    const isPdf = extension === PDF_EXTENSION;
    this.validateFileType(extension, isPdf);
    const resolved = await this.resolveContentUri(filePath, name);
    try {
      return await this.readContent(resolved.path, isPdf, { maxChars, ext: extension });
    } finally {
      if (resolved.temporary) await RNFS.unlink(resolved.path).catch(() => undefined);
    }
  }

  private async savePersistentCopy(resolvedPath: string, name: string, expectedSize: number): Promise<{ id: string; uri: string }> {
    const id = localUniqueId('doc');
    const persistentPath = `${ATTACHMENTS_DIR}/${id}_${name}`;
    try {
      await this.ensureAttachmentsDir();
      await RNFS.copyFile(resolvedPath, persistentPath);
      if (!(await RNFS.exists(persistentPath))) throw new Error('The saved file was not found after copying.');
      if (Number((await RNFS.stat(persistentPath)).size) !== expectedSize) throw new Error('The saved file is incomplete.');
      return { id, uri: persistentPath };
    } catch {
      await RNFS.unlink(persistentPath).catch(() => undefined);
      throw new Error('Could not save a local copy of this document. Check available storage and try again.');
    }
  }

  /** Read one bounded section of a chat attachment without sending the entire source into the model context. */
  async readAttachmentChunk(attachment: MediaAttachment, offset: number, maxChars: number): Promise<string> {
    if (attachment.type !== 'document' || !attachment.uri) throw new Error('This chat attachment has no readable document source.');
    const start = Math.max(0, Math.floor(offset) || 0);
    const size = Math.max(1, Math.min(40000, Math.floor(maxChars) || 12000));
    const ext = fileExtension(attachment.fileName || '');
    return this.withLocalCopy(attachment.uri, attachment.fileName || 'document', async (path) => {
      if (ext === PDF_EXTENSION) {
        const pages = await pdfPageCount(path);
        if (start >= pages) return `No more PDF pages are available (document has ${pages} pages).`;
        const count = Math.min(4, pages - start);
        const text = await pdfExtractPages(path, start, count);
        const sections: string[] = [];
        for (let i = 0; i < text.length; i++) {
          const page = await pdfPageTextWithOcr(path, start + i, text[i] ?? '');
          const source = page.source === 'on-device OCR' ? ' (on-device OCR)' : '';
          sections.push(`### Page ${start + i + 1}${source}\n${page.text || '[No selectable text or readable on-device OCR text on this page]'}`);
        }
        return `${sections.join('\n\n')}\n\n[Showing pages ${start + 1}-${start + count} of ${pages}. Use offset=${start + count} to continue.]`;
      }
      const end = start + size;
      const all = await this.readContent(path, false, { maxChars: end + 1, ext, readLimit: CHUNK_READ_LIMIT });
      const truncated = all.endsWith(TRUNCATION_NOTE);
      const text = truncated ? all.slice(0, -TRUNCATION_NOTE.length) : all;
      if (start >= text.length) {
        return truncated
          ? `This file is too long to read past character ${text.length} on this device. Ask about an earlier part, or split the file into smaller files.`
          : `No more document text is available (readable text has ${text.length} characters).`;
      }
      return textPage(text, { start, end, truncated });
    });
  }

  /**
   * Process a document from a file path
   */
  async processDocumentFromPath(filePath: string, fileName?: string, maxCharsOrOptions?: number | ProcessDocumentOptions): Promise<MediaAttachment | null> {
    let temporaryPath: string | undefined;
    try {
      // Never log document paths or names: they can reveal protected-project content.
      const rawName = fileName || filePath.split('/').pop() || 'document';
      let name = rawName;
      try { name = decodeURIComponent(rawName); } catch (skippedError) { /* Keep malformed percent sequences displayable. */ logIgnored('documentService.ts line 199')(skippedError); }
      name = name.replaceAll(/[\\/]/g, '_');
      const extension = fileExtension(name);
      const isPdf = extension === PDF_EXTENSION;
      logger.log(`[DocumentService] Detected extension: ${extension}, isPdf: ${isPdf}`);
      this.validateFileType(extension, isPdf);

      const resolved = await this.resolveContentUri(filePath, name);
      const resolvedPath = resolved.path;
      if (resolved.temporary) temporaryPath = resolvedPath;

      // Verify the file exists and is accessible
      let fileExists = false;
      try {
        fileExists = await RNFS.exists(resolvedPath);
        logger.log(`[DocumentService] File exists check: ${fileExists}`);
      } catch (existsError) {
        // RNFS.exists can fail on security-scoped URLs
        logger.error(`[DocumentService] exists() threw error:`, existsError);
        throw new Error('Could not access file. Please try selecting the file again.');
      }

      if (!fileExists) {
        throw new Error(`File not found: ${name}`);
      }

      const stat = await RNFS.stat(resolvedPath);
      logger.log(`[DocumentService] File size: ${stat.size} bytes`);
      const { maxChars, persist, requireText, largeText } = resolveProcessOptions(maxCharsOrOptions);
      // PDFs and office files are mostly pictures and zip, and only what is needed is read from them. A text file is read whole,
      // except for a chat attachment, whose start is read now and the rest page by page.
      const limit = isPdf || OFFICE_EXTENSIONS.includes(extension) || largeText ? MAX_DOCUMENT_SIZE : MAX_FILE_SIZE;
      if (stat.size > limit) {
        throw new Error(`File is too large. Maximum size is ${limit / (1024 * 1024)}MB`);
      }

      const textContent = await this.readContent(resolvedPath, isPdf, { maxChars, ext: extension });
      // A chat attachment the model cannot read must fail visibly, before any copy is kept, so the chat never shows it as Ready.
      if (requireText) assertReadableText(textContent, name);
      const id = persist ? undefined : localUniqueId('doc');
      const saved = persist ? await this.savePersistentCopy(resolvedPath, name, stat.size) : undefined;
      const attachmentId = id ?? saved!.id;
      const uri = saved?.uri ?? filePath;
      // If copying into attachments failed, keep the owned cache file backing the attachment.
      if (uri === temporaryPath) temporaryPath = undefined;

      return { id: attachmentId, type: 'document', uri, fileName: name, textContent, fileSize: stat.size };
    } finally {
      if (temporaryPath) await RNFS.unlink(temporaryPath).catch(() => undefined);
    }
  }

  /**
   * Create a document attachment from pasted text.
   * Saves to a persistent file so it can be opened later from chat.
   */
  async createFromText(text: string, fileName: string = 'pasted-text.txt'): Promise<MediaAttachment> {
    const contextLength = useAppStore.getState().settings.contextLength || APP_CONFIG.maxContextLength;
    const maxChars = Math.floor(contextLength * 4 * 0.5);
    let textContent = text;
    if (textContent.length > maxChars) {
      textContent = `${textContent.substring(0, maxChars)  }\n\n... [Content truncated due to length]`;
    }

    const id = localUniqueId('doc');
    fileName = fileName.replaceAll(/[\\/]/g, '_');

    // Write to persistent file so it can be opened from chat
    let uri = '';
    try {
      await this.ensureAttachmentsDir();
      const persistentPath = `${ATTACHMENTS_DIR}/${id}_${fileName}`;
      await RNFS.writeFile(persistentPath, text, 'utf8');
      uri = persistentPath;
    } catch (skippedError) { /* Failed to write — uri stays empty, tap will be a no-op */ logIgnored('documentService.ts line 267')(skippedError); }

    return {
      id,
      type: 'document',
      uri,
      fileName,
      textContent,
      fileSize: text.length,
    };
  }

  /**
   * Format document content for including in LLM context
   */
  formatForContext(attachment: MediaAttachment): string {
    if (attachment.type !== 'document' || !attachment.textContent) {
      return '';
    }

    const fileName = attachment.fileName || 'document';
    return `\n\n---\n📄 **Attached Document: ${fileName}**\n\`\`\`\n${attachment.textContent}\n\`\`\`\n---\n`;
  }

  /**
   * Get a short preview of document content
   */
  getPreview(attachment: MediaAttachment, maxLength: number = 100): string {
    if (attachment.type !== 'document' || !attachment.textContent) {
      return attachment.fileName || 'Document';
    }

    const preview = attachment.textContent.substring(0, maxLength).replaceAll('\n', ' ');
    return preview.length < attachment.textContent.length ? `${preview  }…` : preview;
  }

  /**
   * Get list of supported file extensions
   */
  getSupportedExtensions(): string[] {
    const exts = [...TEXT_EXTENSIONS];
    if (pdfExtractor.isAvailable()) {
      exts.push(PDF_EXTENSION);
    }
    return exts;
  }
}

export const documentService = new DocumentService();
