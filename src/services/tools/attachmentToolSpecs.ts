import type { ToolDefinition } from './types';

export const ATTACHMENT_TOOL_SPECS: ToolDefinition[] = [{
  id: 'read_attached_document', name: 'read_attached_document', displayName: 'Read attached document',
  description: 'Read another section of a document attached in this chat. Use the attachment reference shown in its context. For PDFs, offset is a zero-based page number; for other documents it is a character offset. Read only sections needed to answer.',
  icon: 'file-text',
  parameters: {
    attachment_id: { type: 'string', description: 'Attachment reference from this chat', required: true },
    offset: { type: 'number', description: 'PDF page number or character position for other documents (default 0)' },
  },
}];
