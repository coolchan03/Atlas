import type { ToolDefinition } from '../services/tools/types';
import * as DT from '../atlasTools/deviceTools';
import { pathForChat } from '../coding/workFolder';

export const MANAGE_DOCUMENT_TOOL: ToolDefinition = {
  id: 'manage_document', name: 'manage_document', displayName: 'Work with documents', icon: 'file-text',
  description: `One tool for the user's files and documents: read or open a file, save text, edit Word/Excel/PowerPoint/PDF files, or create a new Word/Excel/PowerPoint/PDF. Choose action and format. Read before editing; edits keep the original where that format supports a copy. Every change still needs approval. This tool does not grant access to other tools. In the Windows app, a path such as Downloads/note.txt saves to the real Downloads folder of this person.`,
  parameters: {
    action: { type: 'string', description: 'read, read_attachment, open, save, edit or create', enum: ['read', 'read_attachment', 'open', 'save', 'edit', 'create'], required: true },
    format: { type: 'string', description: 'For edit/create: text, word, spreadsheet, presentation or pdf', enum: ['text', 'word', 'spreadsheet', 'presentation', 'pdf'] },
    path: { type: 'string', description: 'File path. For create, optional; a name is made from title if omitted.' },
    attachment_id: { type: 'string', description: 'For read_attachment: reference from this chat' },
    offset: { type: 'number', description: 'Read offset: PDF page or text character position' },
    content: { type: 'string', description: 'Text or Markdown to save; for Word/PDF creation, the document content' },
    append: { type: 'boolean', description: 'For save: add text to the end instead of replacing' },
    title: { type: 'string', description: 'Title for a new document' },
    style: { type: 'string', description: 'Visual style for a new Word or PowerPoint file' },
    layout: { type: 'string', description: 'For a PDF: document or slides' },
    edits: { type: 'array', description: 'For Word or PowerPoint edits: [{old, new}]' },
    add: { type: 'array', description: 'For Word edits: [{after, text}]' },
    cells: { type: 'array', description: 'For spreadsheet edits: [{cell, value}]' },
    sheet: { type: 'number', description: 'Worksheet number for spreadsheet edits' },
    steps: { type: 'array', description: 'For PDF edits: ordered PDF edit steps' },
    rows: { type: 'array', description: 'Rows for one new spreadsheet sheet' },
    sheets: { type: 'array', description: 'Sheets for a new spreadsheet: [{name, rows}]' },
    header: { type: 'boolean', description: 'For a new spreadsheet: whether its first row is a heading' },
    slides: { type: 'array', description: 'Slides for a new presentation' },
  },
};

const requiredText = (args: Record<string, unknown>, key: string): string => {
  const value = typeof args[key] === 'string' ? (args[key] as string).trim() : '';
  if (!value) throw new Error(`Missing required parameter: ${key}`);
  return value;
};

function editFormat(args: Record<string, unknown>, path: string): 'word' | 'spreadsheet' | 'presentation' | 'pdf' | 'text' {
  const format = args.format;
  if (format === 'word' || format === 'spreadsheet' || format === 'presentation' || format === 'pdf' || format === 'text') return format;
  if (/\.docx$/i.test(path)) return 'word';
  if (/\.xlsx$/i.test(path)) return 'spreadsheet';
  if (/\.pptx$/i.test(path)) return 'presentation';
  if (/\.pdf$/i.test(path)) return 'pdf';
  return 'text';
}

export async function runManageDocument(args: Record<string, unknown>, conversationId?: string): Promise<string> {
  switch (requiredText(args, 'action')) {
    case 'read_attachment': return readAttachment(args, conversationId);
    case 'read':
    case 'open':
    case 'save':
    case 'edit': return manageExistingDocument(args, conversationId);
    case 'create': return createDocument(args, conversationId);
    default: throw new Error('Choose read, read_attachment, open, save, edit or create.');
  }
}

async function readAttachment(args: Record<string, unknown>, conversationId?: string): Promise<string> {
  const id = requiredText(args, 'attachment_id');
  if (!conversationId) throw new Error('An active chat is required to read an attachment.');
  const conversation = require('../stores/chatStore').useChatStore.getState().conversations.find((item: { id: string }) => item.id === conversationId);
  return require('../services/chat/attachmentReader').readConversationAttachment(conversation, id, Number(args.offset) || 0);
}

async function manageExistingDocument(args: Record<string, unknown>, conversationId?: string): Promise<string> {
  const action = requiredText(args, 'action');
  const path = await pathForChat(requiredText(args, 'path'), conversationId);
  if (action === 'read') return editFormat(args, path) === 'spreadsheet' && /\.csv$/i.test(path)
    ? DT.readSpreadsheetText(path)
    : DT.readFile(path, Number(args.offset) || 0);
  if (action === 'open') return DT.openFile(path);
  if (action === 'save') return saveTextFile(args, path, conversationId);
  return editDocument(args, path, conversationId);
}

async function saveTextFile(args: Record<string, unknown>, path: string, conversationId?: string): Promise<string> {
  const content = typeof args.content === 'string' ? args.content : '';
  if (!content.trim()) return 'Nothing was written. Give the document text in content.';
  return DT.writeFile(path, content, { append: args.append === true || args.append === 'true', conversationId });
}

async function editDocument(args: Record<string, unknown>, path: string, conversationId?: string): Promise<string> {
  const format = editFormat(args, path);
  if (format === 'pdf') return require('../pdfEdit/pdfEditTool').runPdfEditTool({ ...args, path });
  const officeNames: Record<string, string> = { word: 'edit_document', spreadsheet: 'edit_spreadsheet', presentation: 'edit_presentation' };
  if (officeNames[format]) return require('./documentEdit').runDocumentEditTool({ ...args, path }, officeNames[format]);
  if (typeof args.content !== 'string' || !args.content.trim()) throw new Error('For a text edit, provide the complete updated text in content.');
  return DT.writeFile(path, args.content, { conversationId });
}

async function createDocument(args: Record<string, unknown>, conversationId?: string): Promise<string> {
  const format = requiredText(args, 'format');
  if (format === 'pdf') {
    const targetPath = typeof args.path === 'string' && args.path.trim() ? await pathForChat(args.path.trim(), conversationId) : undefined;
    return require('../services/pdf/pdfTool').runWritePdfTool(args, targetPath ? { targetPath } : {});
  }
  const extensions: Record<string, string> = { word: 'docx', spreadsheet: 'xlsx', presentation: 'pptx' };
  const names: Record<string, string> = { word: 'create_document', spreadsheet: 'create_spreadsheet', presentation: 'create_presentation' };
  const ext = extensions[format];
  if (!ext) throw new Error('Choose word, spreadsheet, presentation or pdf for a new document.');
  const title = String(args.title ?? 'Document').trim() || 'Document';
  const requestedPath = typeof args.path === 'string' && args.path.trim() ? args.path : `${title}.${ext}`;
  const path = await pathForChat(requestedPath, conversationId);
  return require('./officeCreate').runOfficeCreateTool(names[format], { ...args, path }, conversationId);
}
