/**
 * Translating a whole document, step by step, on top of the saved job (see docJob.ts). The AI's tools and the Translator's Document tab both
 * use these, so there is one way to start, continue and finish a job. The translate function is passed in, so this file depends on no model.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import { assemble, progress, splitForTranslation, splitMarker, type DocJob } from './docJob';

export type TranslateFn = (text: string, from: string | null, to: string) => Promise<string>;
export type Progress = ReturnType<typeof progress>;

// A step stops starting new pieces after this long. One piece on a phone can take many seconds, so the step may run a little over.
const STEP_BUDGET_MS = 20_000;

export function findJob(id: unknown): { art: Artifact; job: DocJob } {
  const art = useArtifacts.getState().get(String(id ?? ''));
  if (!art || art.kind !== 'other' || !art.title.startsWith('Translation: ')) throw new Error(`There is no translation job with the id "${String(id)}".`);
  return { art, job: JSON.parse(art.data) as DocJob };
}

/** Starts a job from a document in My items or from text. Languages are English names such as "Spanish". */
export function startJob(o: { documentId?: string; text?: string; title?: string; from: string | null; to: string }): { id: string; pieces: number; to: string } {
  let source = typeof o.text === 'string' ? o.text : '';
  let title = o.title ?? 'Translation';
  if (o.documentId) {
    const d = useArtifacts.getState().get(o.documentId);
    if (!d || d.kind !== 'document') throw new Error('There is no document with that id.');
    source = (JSON.parse(d.data) as { text: string }).text;
    title = o.title ?? d.title;
  }
  if (!source.trim()) throw new Error('Give a documentId or some text to translate.');
  const pieces = splitForTranslation(source);
  if ('error' in pieces) throw new Error(pieces.error);
  const job: DocJob = { title, from: o.from, to: o.to, pieces };
  const art = useArtifacts.getState().create({ kind: 'other', title: `Translation: ${title.slice(0, 50)} (${job.to})`, data: JSON.stringify(job) });
  return { id: art.id, pieces: pieces.length, to: job.to };
}

/** Translates the next pieces (about twenty seconds of work, or until `cancelled`). Pieces already done are kept if a step is repeated. */
export async function stepJob(id: string, translate: TranslateFn, cancelled?: () => boolean): Promise<Progress> {
  const { art, job } = findJob(id);
  const t0 = Date.now();
  const pieces = job.pieces.map((p) => ({ ...p }));
  for (const p of pieces) {
    if (p.done !== undefined || p.keep) continue;
    if (Date.now() - t0 > STEP_BUDGET_MS || cancelled?.()) break;
    const { marker, text } = splitMarker(p.source);
    if (!text.trim()) { p.done = p.source; continue; } // nothing to translate (a bare marker)
    const out = (await translate(text, job.from, job.to)).trim();
    if (!out) throw new Error('The model gave an empty translation. Try again.');
    p.done = `${marker}${out}`;
    // Write into the CURRENT job (a repeated call may have finished other pieces meanwhile), never over it with this call's older copy.
    const now = findJob(id).job;
    const at = pieces.indexOf(p);
    if (now.pieces[at] && now.pieces[at].done === undefined) now.pieces[at] = { ...now.pieces[at], done: p.done };
    useArtifacts.getState().update(art.id, { data: JSON.stringify(now) });
  }
  return progress(findJob(id).job);
}

/** Steps until the job is finished or stopped (a stopped job keeps what is done and can be run again). */
export async function runJob(id: string, translate: TranslateFn, hooks: { onProgress?: (p: Progress) => void; cancelled?: () => boolean }): Promise<Progress> {
  let p = progress(findJob(id).job);
  while (!p.finished && !hooks.cancelled?.()) {
    p = await stepJob(id, translate, hooks.cancelled);
    hooks.onProgress?.(p);
  }
  return p;
}

/** Saves the translated text (pieces not done are marked) as a document in My items. */
export function finishJob(id: string): { documentId: string; progress: Progress; copied: number } {
  const { job } = findJob(id);
  const doc = useArtifacts.getState().create({ kind: 'document', title: `${job.title} (${job.to})`, data: JSON.stringify({ text: assemble(job, true) }) });
  return { documentId: doc.id, progress: progress(job), copied: job.pieces.filter((p) => p.keep).length };
}
