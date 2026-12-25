/**
 * Actions you can run on a project or folder: summarise what is in it, start a book from it, or elaborate it. A book kept as a folder inside
 * the writing folder works the same as a book kept as one project, because the text of a folder is its own documents plus the documents of
 * every project inside it. Each action saves its result as a document in the project and never changes the documents it read.
 */
import { completeSmallTask } from '../services/engines';
import { useProjectStore } from '../stores/projectStore';
import { childrenOf } from '../stores/projectTree';
import { isBookDriving, runBook, useBookRuns } from '../book/bookRun';
import { bookLengthSpec, normalizeBookLength, type BookLength } from '../book/stages';
import { useJournal } from '../journal/store';

const BUSY = 'The model is busy writing a chat answer. Try again when it is free.';
/** Characters of source text sent to the model in one go. A small model cannot hold more, so a long folder is cut and the reply says so. */
const SOURCE_LIMIT = 12000;
export const SUMMARY_DOC = 'Summary';
export const ELABORATION_DOC = 'Elaboration';

/** True for a document these actions wrote ("Summary", "Summary of Chapter 2"), which is never read back in as a source. */
export const isActionResult = (name: string): boolean => [SUMMARY_DOC, ELABORATION_DOC].some((d) => name === d || name.startsWith(`${d} of `));

/** True for a document that holds only headings and blank lines: the empty setup files a new project starts with (Story bible, Running summary). */
export function isBlankDocument(text: string): boolean {
  return text.split('\n').every((line) => !line.trim() || /^#{1,6}(\s|$)/.test(line.trim()));
}

export interface ProjectText { text: string; documents: number; cut: boolean }

const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `project-action-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY);

/** The ids of a project and descendants that allow their parent folder to use their files and chats. */
export function scopeOf(projectId: string): string[] {
  const projects = useProjectStore.getState().projects;
  const scope = [projectId];
  const seen = new Set(scope);
  const addSharedChildren = (parentId: string) => {
    for (const child of childrenOf(projects, parentId)) {
      // Legacy imports or synced records can contain cycles even though the editor blocks them.
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      // Missing flags keep established folder workflows working for existing project trees.
      if (child.shareContentWithParent === false) continue;
      scope.push(child.id);
      addSharedChildren(child.id);
    }
  };
  addSharedChildren(projectId);
  return scope;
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
      if (isActionResult(doc.name)) continue;
      if (total >= limit) { cut = true; continue; }
      let text = '';
      try { text = String(await ragService.readDocumentText(id, doc.id)).trim(); } catch { continue; }
      if (!text || isBlankDocument(text)) continue;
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

/**
 * The first real story bible document in the project or its folder, used to start a book at the outline stage. A blank
 * template (the setup file a new writing project starts with) is skipped.
 */
export async function gatherStoryBible(projectId: string): Promise<string> {
  const { ragService } = require('../services/rag');
  for (const id of scopeOf(projectId)) {
    const docs = await ragService.getDocumentsByProject(id);
    for (const doc of docs as { id: number; name: string }[]) {
      if (!/story bible/i.test(doc.name)) continue;
      let text = '';
      try { text = String(await ragService.readDocumentText(id, doc.id)).trim(); } catch { continue; }
      if (text && !isBlankDocument(text)) return text;
    }
  }
  return '';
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

/** Characters of a book's starting idea: the project's chats and its files share this, so neither crowds the other out. */
const BOOK_SOURCE_LIMIT = 8000;

/**
 * What was said in a project's chats (and in the chats of the projects inside it), oldest chat first. By default every chat is kept in full,
 * with no length cap, so a book started from a project reads all of its chats. Locked chats are skipped.
 */
export function gatherProjectChats(projectId: string, limit = Infinity): { text: string; chats: number; cut: boolean } {
  const { useChatStore } = require('../stores/chatStore') as typeof import('../stores/chatStore');
  const { isChatUnlocked } = require('../stores/encryptedChatStorage') as typeof import('../stores/encryptedChatStorage');
  const { isProtectedProjectUnlocked } = require('../stores/protectionState') as typeof import('../stores/protectionState');
  const scope = new Set(scopeOf(projectId).filter((id) => {
    const project = useProjectStore.getState().projects.find((p) => p.id === id);
    return !project?.pinVerifier || isProtectedProjectUnlocked(id);
  }));
  const chats = useChatStore.getState().conversations
    .filter((c) => c.projectId && scope.has(c.projectId) && (!c.pinVerifier || isChatUnlocked(c.id)))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const parts: string[] = [];
  let total = 0;
  let used = 0;
  let cut = false;
  for (const chat of chats) {
    const lines = chat.messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
      .map((m) => `${m.role === 'user' ? 'Me' : 'Shelly'}: ${m.content.trim()}`);
    if (!lines.length) continue;
    if (total >= limit) { cut = true; break; }
    const text = `# Chat: ${chat.title}\n${lines.join('\n')}`;
    const piece = text.length > limit - total ? text.slice(0, limit - total) : text;
    if (piece.length < text.length) cut = true;
    parts.push(piece);
    total += piece.length;
    used += 1;
  }
  return { text: parts.join('\n\n'), chats: used, cut };
}

/** One chat as a book source: its title and what was said in it. */
export interface ChatSource { title: string; text: string }

/** What was said in one chat, as "Me:" and "Shelly:" lines, with the chat title on top. Empty for a locked chat. */
export function chatText(chat: { title?: string; pinVerifier?: string; messages: Array<{ role: string; content: string }> }): string {
  if (chat.pinVerifier) return '';
  const lines = chat.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .map((m) => `${m.role === 'user' ? 'Me' : 'Shelly'}: ${m.content.trim()}`);
  return lines.length ? `# Chat: ${chat.title ?? 'Chat'}\n${lines.join('\n')}` : '';
}

/** The title and talk of one chat, by id. Null when the chat is gone, locked or empty. */
export function gatherConversation(conversationId?: string): ChatSource | null {
  if (!conversationId) return null;
  const { useChatStore } = require('../stores/chatStore') as typeof import('../stores/chatStore');
  const { isChatUnlocked } = require('../stores/encryptedChatStorage') as typeof import('../stores/encryptedChatStorage');
  const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  if (!chat || (chat.pinVerifier && !isChatUnlocked(chat.id))) return null;
  const text = chatText({ ...chat, pinVerifier: undefined });
  return text ? { title: chat.title, text } : null;
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const PLAN_NOTE = ' Add it to the overnight plan to have it written overnight.';

/** Characters of the person's journal pages sent with a book. */
export const JOURNAL_NOTES_LIMIT = 4000;
/** Characters of project documents sent as notes when the person types an idea for the book. */
const IDEA_NOTES_FILE_LIMIT = 4000;

export interface NotesText { text: string; pages: number; cut: boolean }

/** The person's journal pages, newest first, as notes for a book. Blank pages are skipped. */
export function gatherJournalNotes(limit = JOURNAL_NOTES_LIMIT): NotesText {
  const entries = [...useJournal.getState().entries].filter((e) => e.text.trim()).sort((a, b) => b.day.localeCompare(a.day));
  const parts: string[] = [];
  let total = 0;
  let pages = 0;
  let cut = false;
  for (const entry of entries) {
    if (total >= limit) { cut = true; break; }
    const full = `# Journal ${entry.day}\n${entry.text.trim()}`;
    const piece = full.length > limit - total ? full.slice(0, limit - total) : full;
    if (piece.length < full.length) cut = true;
    parts.push(piece);
    total += piece.length;
    pages += 1;
  }
  return { text: parts.join('\n\n'), pages, cut };
}

export interface BookStartOptions { title?: string; idea?: string; useNotes?: boolean; length?: BookLength }

const notesSummary = (pages: number, files: number): string =>
  [pages ? plural(pages, 'journal page') : '', files ? plural(files, 'project file') : ''].filter(Boolean).join(' and ');

/**
 * Starts a book run in this project. With no idea given it uses the project's chats and files; a typed idea is used as the premise.
 * With useNotes on (the default) the person's journal pages are added as notes, and a typed idea also brings in the project's
 * documents. A book already being written for the project is returned instead of a second one. The run can be added to the
 * overnight plan, and a title replaces the project name when it is given.
 */
interface BookDraftContext {
  projectId: string; bookTitle: string; bible: string; bibleNote: string; journal: NotesText; length: BookLength;
}

/** A book from a typed idea: its notes are the journal pages and, when notes are on, the project's documents. */
async function startIdeaBook(ctx: BookDraftContext & { idea: string; useNotes: boolean }): Promise<{ message: string; runId?: string }> {
  const { projectId, bookTitle, idea, bible, bibleNote, journal, useNotes, length } = ctx;
  const files = useNotes ? await gatherProjectText(projectId, IDEA_NOTES_FILE_LIMIT) : null;
  const notes = [journal.text && `From my journal:\n${journal.text}`, files?.text && `From my project notes and files:\n${files.text}`].filter(Boolean).join('\n\n');
  const notesNote = notes ? ` Your notes were included (${notesSummary(journal.pages, files?.documents ?? 0)}).` : '';
  const spec = bookLengthSpec(length);
  const runId = useBookRuns.getState().add({ projectId, title: bookTitle, premise: idea, bible, length, ...(notes ? { notes } : {}) });
  return { runId, message: `Started the book "${bookTitle}" as a ${spec.label.toLowerCase()} (${spec.wordsLabel}, ${spec.minChapters} to ${spec.maxChapters} chapters).${bibleNote}${notesNote}${PLAN_NOTE}${cutNote(journal.cut || !!files?.cut)}` };
}

/** A book from the project's chats and files, with the journal pages as notes. */
async function startProjectBook(ctx: BookDraftContext): Promise<{ message: string; runId?: string }> {
  const { projectId, bookTitle, bible, bibleNote, journal, length } = ctx;
  const chats = gatherProjectChats(projectId);
  const files = await gatherProjectText(projectId, BOOK_SOURCE_LIMIT);
  if (!files.text && !chats.text) return { message: 'There is nothing in this project to read yet. Add a chat or a file first.' };
  const premise = [chats.text && `From the chats:\n${chats.text}`, files.text && `From the files:\n${files.text}`].filter(Boolean).join('\n\n');
  const notes = journal.text ? `From my journal:\n${journal.text}` : '';
  const notesNote = notes ? ` Your journal notes were included (${plural(journal.pages, 'page')}).` : '';
  const spec = bookLengthSpec(length);
  const runId = useBookRuns.getState().add({ projectId, title: bookTitle, premise, bible, length, ...(notes ? { notes } : {}) });
  return { runId, message: `Started the book "${bookTitle}" as a ${spec.label.toLowerCase()} (${spec.wordsLabel}, ${spec.minChapters} to ${spec.maxChapters} chapters) from ${plural(chats.chats, 'chat')} and ${plural(files.documents, 'file')}.${bibleNote}${notesNote}${PLAN_NOTE}${cutNote(files.cut || journal.cut)}` };
}

export async function startBook(projectId: string, opts: BookStartOptions = {}): Promise<{ message: string; runId?: string }> {
  const project = useProjectStore.getState().projects.find((p) => p.id === projectId);
  if (!project) return { message: 'That project is gone.' };
  let existing = useBookRuns.getState().runs.find((r) => r.projectId === projectId && r.status !== 'done');
  // An old run that holds no idea at all cannot be written from: drop it so a real book can start.
  if (existing && !existing.premise.trim()) {
    useBookRuns.getState().remove(existing.id);
    existing = undefined;
  }
  if (existing) return { runId: existing.id, message: `The book "${existing.title}" is already being written from this project.` };
  const bookTitle = opts.title?.trim() || project.name;
  const typedIdea = opts.idea?.trim();
  const useNotes = opts.useNotes !== false;
  const length = normalizeBookLength(opts.length);
  const journal = useNotes ? gatherJournalNotes() : { text: '', pages: 0, cut: false };
  const bible = await gatherStoryBible(projectId);
  const bibleNote = bible ? ' It starts from your story bible and goes straight to the outline.' : '';
  const ctx = { projectId, bookTitle, bible, bibleNote, journal, useNotes, length };
  return typedIdea ? startIdeaBook({ ...ctx, idea: typedIdea }) : startProjectBook(ctx);
}

/** Starts a book run in this project with a title and an idea (see startBook). */
export const startBookFromProject = (projectId: string, title?: string, idea?: string): Promise<{ message: string; runId?: string }> =>
  startBook(projectId, { title, idea });

/**
 * Starts (or carries on) the project's book from its chats and files, and starts writing at once. The project page and the chat menu both
 * call this, and it uses the same saved runs and runner as the Write a book card on the schedule screen. Returns what to tell the person.
 */
export async function startWritingBook(projectId: string, idea?: string, useNotes = true): Promise<string> {
  const started = await startBook(projectId, { idea, useNotes });
  if (!started.runId) return started.message;
  const driving = isBookDriving(started.runId);
  void runBook(started.runId).catch(() => undefined);
  const note = started.message.replace(PLAN_NOTE, '');
  return `${note} ${driving ? 'It is still being written' : 'Writing has started'}; progress shows in the Write a book card.`;
}
