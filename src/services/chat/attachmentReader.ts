import type { Conversation, MediaAttachment } from '../../types';
import { documentService } from '../documentService';

export const ATTACHMENT_READ_CHARS = 12000;
const MAX_ATTACHMENT_OFFSET = 5_000_000;

export function attachmentInConversation(conversation: Conversation | undefined, id: string): MediaAttachment | undefined {
  if (!conversation || !id.trim()) return undefined;
  for (const message of conversation.messages) {
    const match = message.attachments?.find((item) => item.id === id && item.type === 'document');
    if (match) return match;
  }
  return undefined;
}

export function attachmentReferencesForConversation(conversation: Conversation | undefined, currentText = ''): string {
  if (!conversation) return '';
  const seen = new Set<string>();
  const references: string[] = [];
  for (const message of [...conversation.messages].reverse()) {
    for (const item of message.attachments ?? []) {
      if (item.type !== 'document' || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      if (currentText.includes(item.id)) continue;
      const name = (item.fileName || 'document').replace(/[\r\n]/g, ' ').slice(0, 120);
      references.unshift(`- ${name} (attachment reference: ${item.id})`);
    }
  }
  const recent = references.slice(-20);
  return recent.length ? `\n\nAvailable documents attached in this chat (read only if needed):\n${recent.join('\n')}` : '';
}

export async function readConversationAttachment(conversation: Conversation | undefined, attachmentId: string, offset = 0): Promise<string> {
  const attachment = attachmentInConversation(conversation, attachmentId);
  if (!attachment) throw new Error('That document is not attached to this chat. Use an attachment reference from the current chat.');
  const start = Math.max(0, Math.min(MAX_ATTACHMENT_OFFSET, Math.floor(offset) || 0));
  return documentService.readAttachmentChunk(attachment, start, ATTACHMENT_READ_CHARS);
}
