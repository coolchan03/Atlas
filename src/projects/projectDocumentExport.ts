/**
 * Export one of a project's documents where the person chooses: an imported file is copied as it is when the original is
 * on the phone, and text documents, notes and protected project documents are saved as a Markdown file of their text.
 */
import RNFS from 'react-native-fs';
import { isTextDocument } from '../services/rag/textDocument';
import { markdownFileName } from '../services/markdownConvert';
import { saveExistingFile, saveMarkdown } from '../study/exportFiles';

export interface ExportableProjectDoc { id: number; name: string; path?: string }

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
};

/** The MIME type of a file name, for the phone's save picker. */
export const exportMimeType = (name: string): string => {
  const ext = (/\.([a-z0-9]+)$/i.exec(name) ?? [])[1]?.toLowerCase() ?? '';
  return MIME[ext] ?? 'application/octet-stream';
};

/** Saves text as a Markdown file where the person chooses. Null when they close the picker. */
export async function exportTextDocument(name: string, text: string): Promise<string | null> {
  if (!text.trim()) throw new Error('There is no text to export.');
  return saveMarkdown(markdownFileName(name || 'document'), text);
}

/** Exports one project document. Returns the saved file name, or null when the person closed the picker. */
export async function exportProjectDocument(projectId: string, doc: ExportableProjectDoc): Promise<string | null> {
  const path = doc.path ?? '';
  const note = path.startsWith('atlas-note:');
  const vaultDoc = doc.id < 0 && !note;
  if (!vaultDoc && !isTextDocument({ name: doc.name, path })) {
    const clean = path.replace(/^file:\/\//, '');
    if (clean) {
      try {
        if (await RNFS.exists(clean)) return await saveExistingFile(clean, doc.name || 'document', exportMimeType(doc.name));
      } catch { /* the original file is gone: save the extracted text instead */ }
    }
  }
  const { ragService } = require('../services/rag') as typeof import('../services/rag');
  return exportTextDocument(doc.name || 'document', String((await ragService.readDocumentText(projectId, doc.id)) ?? ''));
}
