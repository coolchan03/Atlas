let mockText = '';
jest.mock('../../../src/services/pdfExtractor', () => ({
  pdfExtractor: { isAvailable: jest.fn(() => true), extractText: jest.fn(async () => '') },
  pdfPageCount: jest.fn(async () => 5),
  pdfExtractPages: jest.fn(async (_path: string, start: number, count: number) => Array.from({ length: count }, (_, i) => `PDF page ${start + i + 1}`)),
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
import { pdfExtractPages } from '../../../src/services/pdfExtractor';
import { useChatStore } from '../../../src/stores/chatStore';

describe('chat attachment retrieval integration', () => {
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

  it('rejects unsupported attachment types and handles empty attachment indexes', async () => {
    expect(attachmentInConversation(undefined, 'missing')).toBeUndefined();
    expect(attachmentInConversation({ id: 'empty', messages: [] } as any, '')).toBeUndefined();
    expect(attachmentReferencesForConversation(undefined)).toBe('');
    expect(attachmentReferencesForConversation({ id: 'empty', messages: [] } as any)).toBe('');
    await expect(documentService.readAttachmentChunk({ id: 'image', type: 'image', uri: '/docs/image.png' } as any, 0, 1000))
      .rejects.toThrow('no readable document source');
  });
});
