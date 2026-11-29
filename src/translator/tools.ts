/**
 * The AI's document translation tools. Start a job from a document (or text), translate a few pieces per step (the model repeats the step
 * until it says finished; a stopped job resumes), then finish to get the translated document. Headings and list markers are kept by code.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { searchLanguages } from './languages';
import { assemble, progress, splitForTranslation, splitMarker, type DocJob } from './docJob';
import { translator } from './net';

const find = (id: unknown): { art: Artifact; job: DocJob } => {
  const art = useArtifacts.getState().get(String(id ?? ''));
  if (!art || art.kind !== 'other' || !art.title.startsWith('Translation: ')) throw new Error(`There is no translation job with the id "${String(id)}".`);
  return { art, job: JSON.parse(art.data) as DocJob };
};
const language = (q: unknown): string => {
  const hit = searchLanguages(String(q ?? ''))[0];
  if (!hit) throw new Error(`I do not know the language "${String(q)}". Try its English name, such as Spanish or Japanese.`);
  return hit.name;
};
// A step stops starting new pieces after this long. One piece on a phone can take many seconds, so the step may run a little over.
const STEP_BUDGET_MS = 20_000;

export const TRANSLATE_TOOLS: ToolSpec[] = [
  { name: 'translate_start', description: 'Start translating a document or long text into another language. Then call translate_step until it says finished, and translate_finish. Works for texts too long for one reply, and resumes if stopped.', tags: ['translate', 'translation', 'translator', 'language', 'spanish', 'french', 'german', 'japanese', 'chinese', 'document translation', 'localize'],
    input: { to: { type: 'string', description: 'Target language, such as Spanish', required: true }, from: { type: 'string', description: 'Source language (blank to detect)' }, documentId: { type: 'string', description: 'Id of a document to translate' }, text: { type: 'string', description: 'Or the text itself', maxLength: 200_000 }, title: { type: 'string', description: 'Name for the result', maxLength: 80 } },
    output: 'The job id and how many pieces there are.', permissions: ['compute'],
    run: (a) => {
      let source = typeof a.text === 'string' ? a.text : '';
      let title = String(a.title ?? 'Translation');
      if (a.documentId) { const d = useArtifacts.getState().get(String(a.documentId)); if (!d || d.kind !== 'document') throw new Error('There is no document with that id.'); source = (JSON.parse(d.data) as { text: string }).text; title = a.title ?? d.title; }
      if (!source.trim()) throw new Error('Give a documentId or some text to translate.');
      const pieces = splitForTranslation(source);
      if ('error' in pieces) throw new Error(pieces.error);
      const job: DocJob = { title, from: a.from ? language(a.from) : null, to: language(a.to), pieces };
      const art = useArtifacts.getState().create({ kind: 'other', title: `Translation: ${title.slice(0, 50)} (${job.to})`, data: JSON.stringify(job) });
      return { id: art.id, pieces: pieces.length, to: job.to };
    } },
  { name: 'translate_step', description: 'Translate the next few pieces of a translation job (about twenty seconds of work). Call again until finished is true.', tags: ['translate', 'continue translation'], timeoutMs: 5 * 60_000,
    input: { id: { type: 'string', description: 'The job id', required: true } }, output: 'Progress: done, total, finished.', permissions: ['compute'],
    run: async (a) => {
      const { art, job } = find(a.id);
      const t0 = Date.now();
      const translate = translator();
      const pieces = job.pieces.map((p) => ({ ...p }));
      for (const p of pieces) {
        if (p.done !== undefined || p.keep) continue;
        if (Date.now() - t0 > STEP_BUDGET_MS) break;
        const { marker, text } = splitMarker(p.source);
        if (!text.trim()) { p.done = p.source; continue; } // nothing to translate (a bare marker)
        const out = (await translate(text, job.from, job.to)).trim();
        if (!out) throw new Error('The model gave an empty translation. Try again.');
        p.done = `${marker}${out}`;
        // Write into the CURRENT job (a repeated call may have finished other pieces meanwhile), never over it with this call's older copy.
        const now = find(a.id).job;
        const at = pieces.indexOf(p);
        if (now.pieces[at] && now.pieces[at].done === undefined) now.pieces[at] = { ...now.pieces[at], done: p.done };
        useArtifacts.getState().update(art.id, { data: JSON.stringify(now) });
      }
      return progress(find(a.id).job);
    } },
  { name: 'translate_finish', description: 'Save the translated text of a finished (or partly finished) translation job as a document in My items. Untranslated pieces are marked.', tags: ['translate', 'translation', 'finish'],
    input: { id: { type: 'string', description: 'The job id', required: true } }, output: 'The document id and progress.', permissions: ['compute'],
    run: (a) => {
      const { job } = find(a.id);
      const text = assemble(job, true);
      const doc = useArtifacts.getState().create({ kind: 'document', title: `${job.title} (${job.to})`, data: JSON.stringify({ text }) });
      const copied = job.pieces.filter((p) => p.keep).length;
      return { documentId: doc.id, ...progress(job), ...(copied ? { note: `${copied} code or table line${copied === 1 ? ' was' : 's were'} copied as they are, not translated.` } : {}) };
    } },
];
