import type { ToolDefinition } from './types';

/** Kept in the registry for old saved calls; new chats use manage_document. */
export const LEGACY_FILE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'read_file', name: 'read_file', displayName: 'Read file', hidden: true,
    description: 'Read a text file or the text of a PDF/Word file.', icon: 'file-text',
    parameters: {
      path: { type: 'string', description: 'File path', required: true },
      offset: { type: 'number', description: 'Character position to start from, for long files (default 0)' },
    },
  },
  {
    id: 'write_file', name: 'write_file', displayName: 'Write file', hidden: true,
    description: 'Create or change a text, Markdown, HTML or CSV file. On the phone and web app this is in the project work folder. In the Windows app a full drive path is also allowed in your Downloads folder, the work folder or a folder you picked.', icon: 'edit',
    parameters: {
      path: { type: 'string', description: 'File path, for example note.txt, or on Windows C:\\Users\\You\\Downloads\\note.txt', required: true },
      content: { type: 'string', description: 'Full file content', required: true },
      append: { type: 'boolean', description: 'true to add to the end instead of replacing' },
    },
  },
  {
    id: 'open_file', name: 'open_file', displayName: 'Open file', hidden: true,
    description: 'Open a file in its associated application.', icon: 'external-link',
    parameters: { path: { type: 'string', description: 'File path', required: true } },
  },
];
