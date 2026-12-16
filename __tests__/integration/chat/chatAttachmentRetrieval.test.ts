let mockText = '';
let mockPdfPageTexts: string[] | null = null;
const mockKeepLocalCopy = jest.fn();
jest.mock('@react-native-documents/picker', () => ({ keepLocalCopy: (...args: unknown[]) => mockKeepLocalCopy(...args) }));
jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfExtractor: { isAvailable: jest.fn(() => true), extractText: jest.fn(async () => '') },
  pdfPageCount: jest.fn(async () => 5),
  pdfExtractPages: jest.fn(async (_path: string, start: number, count: number) => mockPdfPageTexts ? mockPdfPageTexts.slice(start, start + count) : Array.from({ length: count }, (_, i) => `PDF page ${start + i + 1} contains plenty of selectable text and extra details so the retrieval can skip OCR for this page.`)),
  pdfRenderPage: jest.fn(async (_path: string, index: number) => `/cache/pdf-${index}.png`),
}));
jest.mock('../../../src/services/textReader', () => ({
  readPictureText: jest.fn(async () => [{ text: 'OCR unique scanned transaction row 918273', left: 0, top: 0, width: 320, height: 24 }]),
}));
jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    DocumentDirectoryPath: '/docs',
    CachesDirectoryPath: '/cache',
    exists: jest.fn(async () => true),
    stat: jest.fn(async () => ({ size: mockText.length })),
    readFile: jest.fn(async () => mockText),
    read: jest.fn(async () => mockText),
    copyFile: jest.fn(async () => undefined),
    mkdir: jest.fn(async () => undefined),
    unlink: jest.fn(async () => undefined),
  },
}));

import type { Conversation } from '../../../src/types';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { attachmentInConversation, attachmentReferencesForConversation, readConversationAttachment } from '../../../src/services/chat/attachmentReader';
import { documentService } from '../../../src/services/documentService';
import { pdfExtractPages, pdfRenderPage } from '../../../src/services/pdfExtractor';
import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import { useChatStore } from '../../../src/stores/chatStore';

describe('chat attachment retrieval integration', () => {
  it('copies an Android picker document, persists it, and reads it through the chat attachment tool', async () => {
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockText = 'ANDROID-ATTACHMENT-UNIQUE-91BC: selected document reached the chat model';
    mockKeepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: 'file:///cache/picked%20statement.txt' }]);
    const attachment = await documentService.processDocumentFromPath('content://provider/document/42', 'picked statement.txt');
    const conversation = {
      id: 'android-attachment-chat',
      messages: [{ id: 'android-attachment-message', role: 'user', content: 'Read the attachment', attachments: [attachment] }],
    } as unknown as Conversation;
    useChatStore.setState({ conversations: [conversation] } as any);

    const result = await executeToolCall({
      id: 'read-android-attachment', name: 'read_attached_document',
      arguments: { attachment_id: attachment!.id, offset: 0 },
      context: { conversationId: conversation.id },
    });

    expect(mockKeepLocalCopy).toHaveBeenCalledWith({
      files: [{ uri: 'content://provider/document/42', fileName: 'picked statement.txt' }],
      destination: 'cachesDirectory',
    });
    expect(attachment!.uri).toContain('/docs/attachments/');
    expect(result.content).toContain('ANDROID-ATTACHMENT-UNIQUE-91BC');
    Object.defineProperty(Platform, 'OS', { value: originalPlatform, configurable: true });
  });

  it('reads a later unique sentence from the full stored file using only this chat attachment reference', async () => {
    mockText = `${'ordinary statement row\\n'.repeat(1800)}UNIQUE-LATE-SENTENCE-74F2: closing balance confirmed\\n`;
    const conversation = {
      id: 'chat-a',
      messages: [{
        id: 'message-a',
        role: 'user',
        content: 'Please inspect the attached statement',
        attachments: [{ id: 'image-a', type: 'image', uri: '/docs/image.png' }, {
          id: 'attachment-a',
          type: 'document',
          uri: '/docs/attachments/attachment-a_statement.txt',
          fileName: 'statement.txt',
          textContent: mockText.slice(0, 8000),
          fileSize: mockText.length,
        }],
      }],
    } as unknown as Conversation;
    useChatStore.setState({ conversations: [conversation] } as any);
    const index = attachmentReferencesForConversation(conversation);
    expect(index).toContain('statement.txt (attachment reference: attachment-a)');
    expect(index).not.toContain('/docs/attachments');
    expect(attachmentReferencesForConversation(conversation, 'attachment-a')).toBe('');

    const excerpt = await executeToolCall({
      id: 'read-late-sentence',
      name: 'read_attached_document',
      arguments: { attachment_id: 'attachment-a', offset: 40000 },
      context: { conversationId: 'chat-a' },
    });

    expect(excerpt.content).toContain('UNIQUE-LATE-SENTENCE-74F2');
    const otherChatReference = await executeToolCall({
      id: 'wrong-attachment',
      name: 'read_attached_document',
      arguments: { attachment_id: 'attachment-from-another-chat', offset: 0 },
      context: { conversationId: 'chat-a' },
    });
    expect(otherChatReference.error).toContain('not attached to this chat');
  });

  it('reads PDF pages in bounded batches and stops past the last page', async () => {
    const pdf = { id: 'pdf-a', type: 'document', uri: '/docs/attachments/pdf-a_report.pdf', fileName: 'report.pdf' } as any;
    const conversation = { id: 'pdf-chat', messages: [{ id: 'pdf-message', attachments: [pdf] }] } as unknown as Conversation;
    const excerpt = await readConversationAttachment(conversation, 'pdf-a', 2);
    expect(excerpt).toContain('PDF page 3');
    expect(excerpt).toContain('PDF page 5');
    expect(pdfExtractPages).toHaveBeenCalledWith(pdf.uri, 2, 3);
    expect(await readConversationAttachment(conversation, 'pdf-a', 5)).toContain('No more PDF pages');
  });

  it('uses on-device OCR for scanned pages while retaining selectable PDF text', async () => {
    mockPdfPageTexts = [
      'Selectable PDF page one contains enough text to avoid OCR and preserve its original extraction.',
      'Selectable PDF page two contains enough text to avoid OCR and preserve its original extraction.',
      '',
      'Selectable PDF page four contains enough text to avoid OCR and preserve its original extraction.',
      'Selectable PDF page five contains enough text to avoid OCR and preserve its original extraction.',
    ];
    const pdf = { id: 'pdf-scan', type: 'document', uri: '/docs/attachments/scanned.pdf', fileName: 'scanned.pdf' } as any;

    const excerpt = await documentService.readAttachmentChunk(pdf, 1, 12000);

    expect(excerpt).toContain('Selectable PDF page two');
    expect(excerpt).toContain('### Page 3 (on-device OCR)');
    expect(excerpt).toContain('OCR unique scanned transaction row 918273');
    expect(excerpt).not.toContain('No selectable text');
    expect(pdfRenderPage).toHaveBeenCalledTimes(1);
    expect(pdfRenderPage).toHaveBeenCalledWith(pdf.uri, 2, 2000);
    expect(RNFS.unlink).toHaveBeenCalledWith('/cache/pdf-2.png');
    mockPdfPageTexts = null;
  });
  it('rejects unsupported attachment types and handles empty attachment indexes', async () => {
    expect(attachmentInConversation(undefined, 'missing')).toBeUndefined();
    expect(attachmentInConversation({ id: 'empty', messages: [] } as any, '')).toBeUndefined();
    expect(attachmentReferencesForConversation(undefined)).toBe('');
    expect(attachmentReferencesForConversation({ id: 'empty', messages: [] } as any)).toBe('');
    await expect(documentService.readAttachmentChunk({ id: 'image', type: 'image', uri: '/docs/image.png' } as any, 0, 1000))
      .rejects.toThrow('no readable document source');
  });
});
