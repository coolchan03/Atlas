/** Builds a project's book and saves it as PDF, Word, Markdown or plain text where the person chooses. */
import RNFS from 'react-native-fs';
import { useProjectStore } from '../stores/projectStore';
import { ragService } from '../services/rag';
import { scopeOf } from './projectActions';
import { bookMarkdown, bookText, compileBook, selectBookDocuments, type BookModel, type ExportDocument } from './bookExport';
import { safeFileName, saveExistingFile, saveMarkdown, saveText } from '../study/exportFiles';
import { docxName, writeDocx } from '../services/docxExport';
import { pdfName, writePdf } from '../services/pdf/pdfExport';

export type BookExportFormat = 'pdf' | 'docx' | 'md' | 'txt';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';

/** Read every document in the project (and shared child folders) as an export source. */
async function gatherDocuments(projectId: string): Promise<ExportDocument[]> {
  const docs: ExportDocument[] = [];
  for (const id of scopeOf(projectId)) {
    const listed = await ragService.getDocumentsByProject(id);
    for (const doc of listed) {
      const text = await ragService.readDocumentText(id, doc.id);
      if (!text.trim()) continue;
      const title = doc.name.replace(/\.[a-z0-9]{1,8}$/i, '').trim() || 'Document';
      docs.push({ title, name: doc.name, markdown: text });
    }
  }
  return docs;
}

/** The structured book for a project: title, summary, chapters, sections and subheadings. */
export async function projectBookModel(projectId: string): Promise<BookModel> {
  const project = useProjectStore.getState().projects.find((p) => p.id === projectId);
  if (!project) throw new Error('That project is gone.');
  const all = await gatherDocuments(projectId);
  const selected = selectBookDocuments(project, all);
  if (!selected.length) {
    throw new Error(project.kind === 'writing'
      ? 'No published story to export yet. Finish the book first; the final text is saved as "Book - Published.md".'
      : 'This project has no documents to export yet.');
  }
  return compileBook(project.name, project.description, selected);
}

async function saveGenerated(temp: string, fileName: string, mime: string): Promise<string | null> {
  try {
    return await saveExistingFile(temp, fileName, mime);
  } finally {
    await RNFS.unlink(temp).catch(() => undefined);
  }
}

/** Exports the project as a book. Returns the saved file name, or null when the person closed the picker. */
export async function exportProjectBook(projectId: string, format: BookExportFormat): Promise<string | null> {
  const model = await projectBookModel(projectId);
  const title = model.title || 'Book';
  const markdown = bookMarkdown(model);
  if (format === 'md') return saveMarkdown(safeFileName(title, 'md'), markdown);
  if (format === 'txt') return saveText(safeFileName(title, 'txt'), bookText(model));
  if (format === 'docx') {
    const temp = await writeDocx(title, markdown, 'professional');
    return saveGenerated(temp, docxName(title), DOCX_MIME);
  }
  if (format === 'pdf') {
    const temp = await writePdf(title, markdown);
    return saveGenerated(temp, pdfName(title), PDF_MIME);
  }
  throw new Error('Choose PDF, Word, Markdown or Text.');
}
