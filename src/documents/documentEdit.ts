/**
 * The tools that change Office files. Each saves a NEW copy beside the original, which is never changed, and each keeps the file's
 * look: only the words or cells that change are touched, so fonts, pictures, tables and layout stay.
 */
import type { ToolDefinition } from '../services/tools/types';
import { editWordDocument } from './wordEdit';

export { editWordDocument };
import { editSpreadsheet } from './spreadsheetEdit';
import { editPresentation } from './presentationEdit';

export const DOCUMENT_EDIT_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'edit_document', name: 'edit_document', displayName: 'Edit a Word document', icon: 'edit-3',
    description: 'Change the words of a Word (.docx) file and save the result as a new copy next to it, keeping its fonts, pictures, tables and layout. Each edit gives the exact old text, which must sit inside one paragraph and appear once, and the new text (a line break in it becomes a line break). To add text, either widen an edit (old: the end of a sentence, new: that sentence plus more) or use add, which puts new paragraphs after the paragraph holding the given text, in the same style. The original is never changed. Read the file first with manage_document(action="read") so the old text is exact.',
    parameters: {
      path: { type: 'string', description: 'Path to the .docx file', required: true },
      edits: { type: 'array', description: 'A list of { "old": exact text to replace, "new": the replacement }' },
      add: { type: 'array', description: 'A list of { "after": exact text in the paragraph to add after, "text": the new paragraph; a blank line starts another one }' },
    },
  },
  {
    id: 'edit_spreadsheet', name: 'edit_spreadsheet', displayName: 'Edit an Excel spreadsheet', icon: 'grid',
    description: 'Set cells in an Excel (.xlsx) file and save the result as a new copy next to it. Everything else in the file stays as it was. A value starting with = is a formula.',
    parameters: {
      path: { type: 'string', description: 'Path to the .xlsx file', required: true },
      cells: { type: 'array', description: 'A list of { "cell": "B3", "value": text, number or =formula }', required: true },
      sheet: { type: 'number', description: 'Worksheet number counted from 1 (default 1)' },
    },
  },
  {
    id: 'edit_presentation', name: 'edit_presentation', displayName: 'Edit a PowerPoint deck', icon: 'monitor',
    description: 'Change the words on the slides of a PowerPoint (.pptx) file by exact replacement and save the result as a new copy next to it. Each edit gives the exact old text, which must sit inside one paragraph and appear in one place in the deck, and the new text. Fonts, layout, pictures and notes are kept.',
    parameters: {
      path: { type: 'string', description: 'Path to the .pptx file', required: true },
      edits: { type: 'array', description: 'A list of { "old": exact text on a slide, "new": the replacement }', required: true },
    },
  },
];

export async function runDocumentEditTool(args: Record<string, unknown>, name = 'edit_document'): Promise<string> {
  const path = typeof args.path === 'string' ? args.path.trim() : '';
  if (!path) throw new Error('Missing required parameter: path');
  if (name === 'edit_spreadsheet') return editSpreadsheet(path, args.cells, args.sheet);
  if (name === 'edit_presentation') return editPresentation(path, args.edits);
  return editWordDocument(path, args.edits, args.add);
}
