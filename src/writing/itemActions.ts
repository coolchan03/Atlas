/**
 * The project actions for one document or one chat: summarise it, write a fuller version, or start a book from it. Results are
 * saved as new documents in the project ("Summary of ...", "Elaboration of ..."), and the item itself is never changed.
 */
import { completeSmallTask } from '../services/engines';
import { useBookRuns } from '../book/bookRun';
import { ELABORATION_DOC, SUMMARY_DOC } from './projectActions';

const BUSY = 'The model is busy writing a chat answer. Try again when it is free.';
const LIMIT = 12000;
const NAME_MAX = 60;

export interface WorkItem { projectId: string; name: string; text: string }
export interface ChatLike { title: string; projectId?: string; pinVerifier?: string; messages: Array<{ role: string; content: string }> }

const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `item-action-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY);
const shortName = (name: string): string => (name.trim() || 'Untitled').slice(0, NAME_MAX);
const trimmed = (text: string): { text: string; cut: boolean } => ({ text: text.slice(0, LIMIT), cut: text.length > LIMIT });
const cutNote = (cut: boolean): string => (cut ? ' Only the first part was read, because the rest was too long for the model.' : '');

/** What was said in a chat, as "Me:" and "Atlas:" lines. Empty for a locked chat. */
export function chatTranscript(chat: ChatLike): string {
  if (chat.pinVerifier) return '';
  return chat.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .map((m) => `${m.role === 'user' ? 'Me' : 'Atlantis'}: ${m.content.trim()}`)
    .join('\n');
}

/** The chat as a work item, or the reason it cannot be one. */
export function chatItem(chat: ChatLike): WorkItem | string {
  if (chat.pinVerifier) return 'Unlock the chat first.';
  if (!chat.projectId) return 'Move the chat into a project first, so the result has somewhere to be saved.';
  const text = chatTranscript(chat);
  return text ? { projectId: chat.projectId, name: `chat ${shortName(chat.title)}`, text } : 'The chat has nothing in it yet.';
}

async function save(projectId: string, name: string, text: string): Promise<void> {
  const { ragService } = require('../services/rag');
  await ragService.saveProjectNote({ projectId, name, text, mode: 'replace' });
}

export async function summarizeItem(item: WorkItem): Promise<string> {
  const source = trimmed(item.text);
  if (!source.text.trim()) return 'There is nothing to read yet.';
  const summary = (await ask(`Summarise the following. Keep the names, places, dates and decisions. Write plain paragraphs, no more than 300 words.\n\n${source.text}`)).trim();
  if (!summary) return 'The model gave no summary. Try again.';
  const name = `${SUMMARY_DOC} of ${shortName(item.name)}`;
  await save(item.projectId, name, summary);
  return `Saved the summary as "${name}".${cutNote(source.cut)}`;
}

export async function elaborateItem(item: WorkItem): Promise<string> {
  const source = trimmed(item.text);
  if (!source.text.trim()) return 'There is nothing to read yet.';
  const fuller = (await ask(`Write a fuller version of the following material. Keep everything already decided, fill gaps with specific detail, and mark anything you invented with [new].\n\n${source.text}`)).trim();
  if (!fuller) return 'The model gave nothing back. Try again.';
  const name = `${ELABORATION_DOC} of ${shortName(item.name)}`;
  await save(item.projectId, name, fuller);
  return `Saved the fuller version as "${name}". The original was not changed.${cutNote(source.cut)}`;
}

/** Starts a book run in the item's project, with the item as the idea. It can then go into the overnight plan. */
export function startBookFromItem(item: WorkItem): string {
  const source = trimmed(item.text);
  if (!source.text.trim()) return 'There is nothing to read yet.';
  const title = shortName(item.name.replace(/^chat /, ''));
  useBookRuns.getState().add({ projectId: item.projectId, title, premise: `From ${item.name}:\n${source.text.slice(0, 8000)}` });
  return `Started the book "${title}". Add it to the overnight plan to have it written overnight.${cutNote(item.text.length > 8000)}`;
}
