/**
 * Actions you can run on a project or folder: summarise what is in it, start a book from it, or elaborate it. A book kept as a folder inside
 * the writing folder works the same as a book kept as one project, because the text of a folder is its own documents plus the documents of
 * every project inside it. Each action saves its result as a document in the project and never changes the documents it read.
 */
import { completeSmallTask } from '../services/engines';
import { useProjectStore } from '../stores/projectStore';
import { descendantsOf } from '../stores/projectTree';
import { useBookRuns } from '../book/bookRun';

const BUSY = 'The model is busy writing a chat answer. Try again when it is free.';
/** Characters of source text sent to the model in one go. A small model cannot hold more, so a long folder is cut and the reply says so. */
const SOURCE_LIMIT = 12000;
export const SUMMARY_DOC = 'Summary';
export const ELABORATION_DOC = 'Elaboration';

export interface ProjectText { text: string; documents: number; cut: boolean }

const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `project-action-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY);

/** The ids of a project and every project inside it, so a folder reads as one body of text. */
export function scopeOf(projectId: string): string[] {
  const projects = useProjectStore.getState().projects;
  return [projectId, ...descendantsOf(projects, projectId).map((p) => p.id)];
}

/** The text of a project's documents (and of the projects inside it), without the documents these actions wrote, cut to what a small model can hold. */
export async function gatherProjectText(projectId: string, limit = SOURCE_LIMIT): Promise<ProjectText> {
  const { ragService } = require('../services/rag');
  const parts: string[] = [];
  let documents = 0;
  let total = 0;
  let cut = false;
  for (const id of scopeOf(projectId)) {
    const docs = await ragService.getDocumentsByProject(id);
    for (const doc of docs as { id: number; name: string }[]) {
      if (doc.name === SUMMARY_DOC || doc.name === ELABORATION_DOC) continue;
      if (total >= limit) { cut = true; continue; }
      const text = String(await ragService.readDocumentText(id, doc.id)).trim();
      if (!text) continue;
      const room = limit - total;
      const piece = text.length > room ? text.slice(0, room) : text;
      if (piece.length < text.length) cut = true;
      parts.push(`# ${doc.name}\n${piece}`);
      total += piece.length;
      documents += 1;
    }
  }
  return { text: parts.join('\n\n'), documents, cut };
}

async function save(projectId: string, name: string, text: string): Promise<void> {
  const { ragService } = require('../services/rag');
  await ragService.saveProjectNote({ projectId, name, text, mode: 'replace' });
}

const EMPTY = 'There is nothing in this project to read yet. Add a document first.';
const cutNote = (cut: boolean): string => (cut ? ' Only the first part was read, because the rest was too long for the model.' : '');

/** Writes a short summary of the project's documents and saves it as the document "Summary". Returns what to tell the person. */
export async function summarizeProject(projectId: string): Promise<string> {
  const source = await gatherProjectText(projectId);
  if (!source.text) return EMPTY;
  const summary = (await ask(`Summarise the following documents. Keep the names, places, dates and decisions. Write plain paragraphs, no more than 300 words.\n\n${source.text}`)).trim();
  if (!summary) return 'The model gave no summary. Try again.';
  await save(projectId, SUMMARY_DOC, summary);
  return `Saved a summary of ${source.documents} document${source.documents === 1 ? '' : 's'} as "${SUMMARY_DOC}".${cutNote(source.cut)}`;
}

/** Writes a fuller version of the project's notes: gaps filled in, scenes and detail added. Saved as "Elaboration"; the originals are not changed. */
export async function elaborateProject(projectId: string): Promise<string> {
  const source = await gatherProjectText(projectId);
  if (!source.text) return EMPTY;
  const fuller = (await ask(`Write a fuller version of the following material. Keep everything already decided, fill gaps with specific detail, and mark anything you invented with [new].\n\n${source.text}`)).trim();
  if (!fuller) return 'The model gave nothing back. Try again.';
  await save(projectId, ELABORATION_DOC, fuller);
  return `Saved an elaboration of ${source.documents} document${source.documents === 1 ? '' : 's'} as "${ELABORATION_DOC}". The originals were not changed.${cutNote(source.cut)}`;
}

/** Starts a book run in this project, using what is already in it as the idea. It can then be added to the overnight plan. */
export async function startBookFromProject(projectId: string): Promise<{ message: string; runId?: string }> {
  const project = useProjectStore.getState().projects.find((p) => p.id === projectId);
  if (!project) return { message: 'That project is gone.' };
  const source = await gatherProjectText(projectId, 6000);
  if (!source.text) return { message: EMPTY };
  const runId = useBookRuns.getState().add({ projectId, title: project.name, premise: source.text });
  return { runId, message: `Started the book "${project.name}" from ${source.documents} document${source.documents === 1 ? '' : 's'}. Add it to the overnight plan to have it written overnight.${cutNote(source.cut)}` };
}
