/**
 * Editing a Word file, first draft. The file is read as Markdown, the exact edits are applied (each must match one place), and the
 * result is saved as a NEW copy beside the original; the original is never touched. Because the copy is rebuilt from text, fonts,
 * pictures, headers and page layout of a complex file are not kept. The reply says so. Other formats are not edited yet.
 */
import RNFS from 'react-native-fs';
import type { ToolDefinition } from '../services/tools/types';
import { applyExactEdits } from '../coding/exactEdit';
import { readEdits } from './readEdits';
import { extractOfficeMarkdown } from '../services/officeExtract';
import { writeDocx } from '../services/docxExport';
import { editSpreadsheet } from './spreadsheetEdit';
import { editPresentation } from './presentationEdit';

const MAX_CHARS = 200_000;
const CUT_MARK = '[Content truncated due to length]';

const dirOf = (p: string): string => p.slice(0, Math.max(0, p.lastIndexOf('/')));
const stemOf = (p: string): string => p.slice(p.lastIndexOf('/') + 1).replace(/\.docx$/i, '');


export async function editWordDocument(path: string, raw: unknown): Promise<string> {
  if (!/\.docx$/i.test(path)) return 'Only Word (.docx) files can be edited so far. Other formats can be read, not changed.';
  const markdown = await extractOfficeMarkdown(path, '.docx', MAX_CHARS);
  if (markdown.includes(CUT_MARK)) return 'This document is too long to edit safely. Nothing was changed.';
  const result = applyExactEdits(markdown, readEdits(raw));
  if (!result.ok) return `Nothing was changed. ${result.reason}`;
  const stem = `${stemOf(path)} (edited)`;
  const built = await writeDocx(stem, result.text);
  const target = `${dirOf(path)}/${stem}.docx`;
  await RNFS.copyFile(built, target);
  return `Saved a copy with the edits: ${target}. The original is unchanged. The copy is rebuilt from text, so fonts, pictures, headers and page layout are not kept.`;
}

export const DOCUMENT_EDIT_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'edit_document', name: 'edit_document', displayName: 'Edit a Word document', icon: 'edit-3',
    description: 'Change the text of a Word (.docx) file by exact replacement and save the result as a new copy next to it. Each edit gives the exact old text, which must appear once, and the new text. The original is never changed. Read the file first with read_file so the old text is exact.',
    parameters: {
      path: { type: 'string', description: 'Path to the .docx file', required: true },
      edits: { type: 'array', description: 'A list of { "old": exact text to replace, "new": the replacement }', required: true },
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
    description: 'Change the words on the slides of a PowerPoint (.pptx) file by exact replacement and save the result as a new copy next to it. Each edit gives the exact old text, which must appear in one place in the deck, and the new text. Layout, pictures and notes are kept.',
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
  return editWordDocument(path, args.edits);
}
