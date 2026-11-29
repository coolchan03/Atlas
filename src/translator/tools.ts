/**
 * The AI's document translation tools. Start a job from a document (or text), translate a few pieces per step (the model repeats the step
 * until it says finished; a stopped job resumes), then finish to get the translated document. Headings and list markers are kept by code.
 */
import type { ToolSpec } from '../aitools/types';
import { searchLanguages } from './languages';
import { finishJob, startJob, stepJob } from './docService';
import { translator } from './net';

const language = (q: unknown): string => {
  const hit = searchLanguages(String(q ?? ''))[0];
  if (!hit) throw new Error(`I do not know the language "${String(q)}". Try its English name, such as Spanish or Japanese.`);
  return hit.name;
};

export const TRANSLATE_TOOLS: ToolSpec[] = [
  { name: 'translate_start', description: 'Start translating a document or long text into another language. Then call translate_step until it says finished, and translate_finish. Works for texts too long for one reply, and resumes if stopped.', tags: ['translate', 'translation', 'translator', 'language', 'spanish', 'french', 'german', 'japanese', 'chinese', 'document translation', 'localize'],
    input: { to: { type: 'string', description: 'Target language, such as Spanish', required: true }, from: { type: 'string', description: 'Source language (blank to detect)' }, documentId: { type: 'string', description: 'Id of a document to translate' }, text: { type: 'string', description: 'Or the text itself', maxLength: 200_000 }, title: { type: 'string', description: 'Name for the result', maxLength: 80 } },
    output: 'The job id and how many pieces there are.', permissions: ['compute'],
    run: (a) => startJob({ documentId: a.documentId ? String(a.documentId) : undefined, text: a.text, title: a.title, from: a.from ? language(a.from) : null, to: language(a.to) }) },
  { name: 'translate_step', description: 'Translate the next few pieces of a translation job (about twenty seconds of work). Call again until finished is true.', tags: ['translate', 'continue translation'], timeoutMs: 5 * 60_000,
    input: { id: { type: 'string', description: 'The job id', required: true } }, output: 'Progress: done, total, finished.', permissions: ['compute'],
    run: (a) => stepJob(String(a.id), translator()) },
  { name: 'translate_finish', description: 'Save the translated text of a finished (or partly finished) translation job as a document in My items. Untranslated pieces are marked.', tags: ['translate', 'translation', 'finish'],
    input: { id: { type: 'string', description: 'The job id', required: true } }, output: 'The document id and progress.', permissions: ['compute'],
    run: (a) => {
      const r = finishJob(String(a.id));
      return { documentId: r.documentId, ...r.progress, ...(r.copied ? { note: `${r.copied} code or table line${r.copied === 1 ? ' was' : 's were'} copied as they are, not translated.` } : {}) };
    } },
];
