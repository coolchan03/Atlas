/**
 * Tools that pause for the person or hand data to other apps: ask_person (waits for an answer), read_spreadsheet,
 * clipboard_copy and share_text. The question store is a thin projection for the chat UI; the answer resolves the
 * promise the tool loop is awaiting, so the model gets the answer as the tool result.
 */
import { create } from 'zustand';
import { Clipboard, Share } from 'react-native';
import * as DT from '../../atlasTools/deviceTools';
import { parseCsv } from '../rag/convert';
import { localUniqueId } from '../../utils/uniqueId';
import type { ToolCall } from './types';

export const PERSON_TOOL_NAMES = new Set(['ask_person', 'read_spreadsheet', 'clipboard_copy', 'share_text']);

export interface PersonQuestion { id: string; question: string; options: string[] }

/** Questions waiting for an answer. The chat UI reads this; it never decides anything. */
export const usePersonQuestions = create<{ questions: PersonQuestion[] }>(() => ({ questions: [] }));

const resolvers = new Map<string, (answer: string) => void>();

const dropQuestion = (id: string) => usePersonQuestions.setState((s) => ({ questions: s.questions.filter((q) => q.id !== id) }));

/** Pauses the calling tool until the person answers (or the call is cancelled). */
export function askPerson(question: string, options: string[], signal?: AbortSignal): Promise<string> {
  const id = localUniqueId('question');
  usePersonQuestions.setState((s) => ({ questions: [...s.questions, { id, question, options }] }));
  return new Promise((resolve) => {
    const onAbort = () => finish('The person did not answer, because the task was cancelled.');
    const finish = (text: string) => {
      signal?.removeEventListener('abort', onAbort); // a task that asks many questions would otherwise pile up one listener each
      resolvers.delete(id);
      dropQuestion(id);
      resolve(text);
    };
    resolvers.set(id, (answer) => finish(`The person answered: ${answer}`));
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Called by the chat UI when the person replies. Returns false if the question is no longer waiting. */
export function answerPersonQuestion(id: string, answer: string): boolean {
  const resolve = resolvers.get(id);
  const clean = answer.trim().slice(0, 1000);
  if (!resolve || !clean) return false;
  resolve(clean);
  return true;
}

/** The first rows of a CSV as lines of cells separated by |. */
export function formatSpreadsheetRows(text: string, maxRows = 50): string {
  const rows = parseCsv(text);
  const shown = rows.slice(0, Math.max(1, maxRows)).map((r) => r.join(' | '));
  const note = rows.length > shown.length ? `\n(Showing ${shown.length} of ${rows.length} rows.)` : '';
  return `${rows.length} rows.\n${shown.join('\n')}${note}`;
}

export async function runPersonTool(call: ToolCall): Promise<string> {
  const a = call.arguments ?? {};
  switch (call.name) {
    case 'ask_person': {
      const question = String(a.question ?? '').trim();
      if (!question) throw new Error('Missing required parameter: question');
      const options = String(a.options ?? '').split(',').map((o) => o.trim()).filter(Boolean).slice(0, 6);
      return askPerson(question, options, call.signal);
    }
    case 'read_spreadsheet': {
      const path = String(a.path ?? '');
      if (!path) throw new Error('Missing required parameter: path');
      return formatSpreadsheetRows(await DT.readSpreadsheetText(path), Number(a.max_rows) || 50);
    }
    case 'clipboard_copy': {
      const text = String(a.text ?? '');
      if (!text.trim()) throw new Error('Missing required parameter: text');
      Clipboard.setString(text);
      return 'Copied to the clipboard. Nothing was sent anywhere.';
    }
    case 'share_text': {
      const message = String(a.text ?? '');
      if (!message.trim()) throw new Error('Missing required parameter: text');
      const result = await Share.share({ message, title: String(a.title ?? 'Atlantis') });
      return result.action === Share.dismissedAction
        ? 'The share sheet was closed without sharing.'
        : 'Opened the share sheet. Nothing is shared until the person picks an app there.';
    }
    default:
      throw new Error(`Unknown person tool: ${call.name}`);
  }
}
