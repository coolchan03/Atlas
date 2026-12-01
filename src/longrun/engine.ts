/**
 * Runs a long job. Pure apart from the model and the document reader it is given, so it is tested without a device.
 *
 * One document at a time, in order. A document too long for one prompt is read in parts first (workflows/longText.ts: every part is read,
 * the notes are checked by code). The summary is then written from the document, and code checks it: a figure the document does not contain
 * is listed for the person to check, because a wrong number in a summary of a law is worse than no summary. A document that fails (the model
 * gave nothing, the file is empty) is recorded with a plain reason and the run carries on, so one bad file does not stop a night's work.
 * After the last document, one more call writes a short overview of all the summaries.
 */
import { digestText } from '../workflows/longText';
import { fitPrompt } from '../services/llmJobQueue';
import { STEP_SYSTEM } from '../workflows/stepPrompt';
import type { LongJob, LongUnit, RunDeps, UnitResult } from './types';

const UNIT_SYSTEM = `${STEP_SYSTEM} You write for a reader with no legal training: plain words, short sentences, no jargon. Keep every name, number, date and deadline exactly as written. Quote a key phrase in "quotation marks" when the exact wording matters.`;
const OVERVIEW_SYSTEM = `${STEP_SYSTEM} You are given short summaries of several documents. Write a brief overview: what they cover together, how they relate, and anything that conflicts or repeats. Mention a document by its name.`;
/** A summary shorter than this is treated as no answer. */
const MIN_SUMMARY = 20;
/** Tries per document before it is recorded as failed. */
const ATTEMPTS = 2;

/** Numbers of two or more digits (with their separators) in a text, without trailing punctuation. Pure. */
const figuresOf = (text: string): string[] => (text.match(/\d[\d.,/:-]*\d/g) ?? []).map((n) => n.replace(/[.,:-]+$/, ''));

/** Figures a summary states that the document does not contain, ignoring thousands separators. Pure. */
export function unverifiedFigures(summary: string, source: string): string[] {
  const flat = (s: string) => s.replace(/(?<=\d),(?=\d{3}\b)/g, '');
  const where = flat(source);
  return [...new Set(figuresOf(summary))].filter((n) => !where.includes(flat(n)));
}

async function summariseUnit(job: LongJob, at: { unit: LongUnit; index: number }, deps: RunDeps): Promise<UnitResult> {
  const { unit, index } = at;
  const source = (await deps.readText(unit)).trim();
  if (source.length < 40) return { error: 'There is hardly any text in this document.' };
  const where = `${index + 1} of ${job.units.length}`;
  const material = await digestText(job.instruction, source, { budget: deps.budget, ask: (s, u, label) => deps.ask(s, u, `${unit.name}: ${label}`) });
  const user = `Instruction: ${job.instruction.slice(0, 600)}\n\nDocument: ${unit.name}\n\n${material.length < source.length ? 'Notes taken from the whole document:\n' : 'Text:\n'}${fitPrompt(material, Math.round(deps.budget * 0.8))}\n\nWrite the result now.`;
  let last = 'The AI gave no answer.';
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    if (deps.shouldStop()) throw new Error('stopped');
    try {
      const summary = (await deps.ask(UNIT_SYSTEM, user, `Document ${where}: ${unit.name}`)).trim();
      if (summary.length >= MIN_SUMMARY) {
        const odd = unverifiedFigures(summary, source);
        return odd.length ? { summary, unverified: odd } : { summary };
      }
    } catch (e) {
      if (deps.shouldStop()) throw e;
      last = e instanceof Error ? e.message : String(e);
    }
  }
  return { error: last.slice(0, 200) };
}

/** The overview of every finished summary, or undefined when there is nothing to put together or the AI could not. */
async function overviewOf(job: LongJob, deps: RunDeps): Promise<string | undefined> {
  const done = job.units.filter((u) => job.results[u.id]?.summary);
  if (done.length < 2) return undefined;
  const all = done.map((u) => `${u.name}:\n${job.results[u.id].summary}`).join('\n\n');
  let material = all;
  try { material = await digestText('an overview of these summaries', all, { budget: deps.budget, ask: (s, u, l) => deps.ask(s, u, `Overview: ${l}`) }); } catch { material = fitPrompt(all, Math.round(deps.budget * 0.8)); }
  try {
    const reply = (await deps.ask(OVERVIEW_SYSTEM, `Instruction: ${job.instruction.slice(0, 400)}\n\nSummaries:\n${fitPrompt(material, Math.round(deps.budget * 0.8))}\n\nWrite the overview now.`, 'Writing the overview')).trim();
    return reply.length >= MIN_SUMMARY ? reply : undefined;
  } catch { return undefined; }
}

/**
 * Carries a job on from where it stopped: documents with a result are skipped. Returns the job as it stands, `paused` when `shouldStop` said so
 * (the caller turns that into a cancel when it was one), `done` after the overview. Never throws.
 */
export async function runLongJob(start: LongJob, deps: RunDeps): Promise<LongJob> {
  let job: LongJob = { ...start, status: 'running', note: undefined };
  deps.save(job);
  for (let i = 0; i < job.units.length; i += 1) {
    const unit = job.units[i];
    if (job.results[unit.id]) continue;
    if (deps.shouldStop()) return finish(job, deps, 'paused');
    let result: UnitResult;
    try { result = await summariseUnit(job, { unit, index: i }, deps); } catch (e) {
      if (deps.shouldStop()) return finish(job, deps, 'paused');
      result = { error: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
    }
    job = { ...job, results: { ...job.results, [unit.id]: result } };
    deps.save(job);
  }
  if (deps.shouldStop()) return finish(job, deps, 'paused');
  if (job.overview === undefined) job = { ...job, overview: await overviewOf(job, deps) };
  return finish(job, deps, 'done');
}

function finish(job: LongJob, deps: RunDeps, status: 'paused' | 'done'): LongJob {
  const next = { ...job, status };
  deps.save(next);
  return next;
}
