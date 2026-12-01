/**
 * Runs a long job. Pure apart from the model and the document reader it is given, so it is tested without a device.
 *
 * One document at a time, in order. A document too long for one prompt is read in parts first (workflows/longText.ts: every part is read,
 * the notes are checked by code). The summary is then written from the document, and code checks it: a figure the document does not contain
 * is listed for the person to check, because a wrong number in a summary of a law is worse than no summary. A document that fails (the model
 * gave nothing, the file is empty) is recorded with a plain reason and the run carries on, so one bad file does not stop a night's work.
 * After the last document, closing passes write an overview, a list of conflicts between the documents, and a glossary. Quotes are checked word for word against the document, and the documents a document names are found by code.
 */
import { digestText } from '../workflows/longText';
import { fitPrompt } from '../services/llmJobQueue';
import { STEP_SYSTEM } from '../workflows/stepPrompt';
import type { LongJob, LongUnit, RunDeps, UnitResult } from './types';

const UNIT_SYSTEM = `${STEP_SYSTEM} You write for a reader with no legal training: plain words, short sentences, no jargon. Keep every name, number, date and deadline exactly as written. Support each key point with a short exact quote from the document in "quotation marks". Only quote words that are in the document.`;
/** The passes written after the last document, each from the summaries of all of them. */
const PASSES = [
  { key: 'overview', label: 'Writing the overview', task: 'Write a brief overview: what the documents cover together and how they relate.' },
  { key: 'conflicts', label: 'Checking the documents against each other', task: 'List where the documents disagree, repeat each other, or depend on each other. Name each document involved. If there is nothing, write: No conflicts found.' },
  { key: 'glossary', label: 'Writing the glossary', task: 'List the hard terms used, one per line as "term: plain-English meaning". Only terms that appear in the summaries.' },
] as const;
const PASS_SYSTEM = `${STEP_SYSTEM} You are given short summaries of several documents. Mention a document by its name.`;
/** A summary shorter than this is treated as no answer. */
const MIN_SUMMARY = 20;
/** Tries per document before it is recorded as failed. */
const ATTEMPTS = 2;

/** Numbers of two or more digits (with their separators) in a text, without trailing punctuation. Pure. */
const figuresOf = (text: string): string[] => (text.match(/\d[\d.,/:-]*\d/g) ?? []).map((n) => n.replace(/[.,:-]+$/, ''));

const normalise = (s: string): string => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();

/** Takes out every quoted phrase of a summary that is not word for word in the document: a made-up quote of a law is worse than none. Pure. */
export function checkQuotes(summary: string, source: string): { text: string; dropped: number } {
  const where = normalise(source);
  let dropped = 0;
  const text = summary.replace(/["\u201c]([^"\u201d\n]{8,300})["\u201d]/g, (all, quote: string) => {
    if (where.includes(normalise(quote).replace(/[.,;:]+$/, ''))) return all;
    dropped += 1;
    return '[quote removed: not found in the document]';
  });
  return { text, dropped };
}

/** The other documents of the run that this document names, by their file names without the extension (at least 4 letters). Pure. */
export function citedDocuments(self: LongUnit, source: string, units: LongUnit[]): string[] {
  const where = normalise(source);
  return units.filter((u) => u.id !== self.id).map((u) => u.name).filter((name) => {
    const base = normalise(name.slice(name.lastIndexOf('/') + 1).replace(/\.[a-z0-9]{2,5}$/i, ''));
    return base.length >= 4 && where.includes(base);
  });
}

/** Figures a summary states that the document does not contain, ignoring thousands separators. Pure. */
export function unverifiedFigures(summary: string, source: string): string[] {
  const flat = (s: string) => s.replace(/(?<=\d),(?=\d{3}\b)/g, '');
  const where = flat(source);
  return [...new Set(figuresOf(summary))].filter((n) => !where.includes(flat(n)));
}

async function summariseUnit(job: LongJob, at: { unit: LongUnit; index: number }, deps: RunDeps): Promise<UnitResult> {
  const { unit, index } = at;
  let source: string;
  try { source = (await deps.readText(unit)).trim(); } catch (e) { return { error: `Could not open this file: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`, unreadable: true }; }
  if (source.length < 40) return { error: 'There is hardly any text in this document.' };
  const where = `${index + 1} of ${job.units.length}`;
  deps.onActivity?.(`Reading ${unit.name}`, unit.id);
  const material = await digestText(job.instruction, source, { budget: deps.budget, ask: (s, u, label) => deps.ask(s, u, `${unit.name}: ${label}`) });
  const user = `Instruction: ${job.instruction.slice(0, 600)}\n\nDocument: ${unit.name}\n\n${material.length < source.length ? 'Notes taken from the whole document:\n' : 'Text:\n'}${fitPrompt(material, Math.round(deps.budget * 0.8))}\n\nWrite the result now.`;
  let last = 'The AI gave no answer.';
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    if (deps.shouldStop()) throw new Error('stopped');
    try {
      const summary = (await deps.ask(UNIT_SYSTEM, user, `Document ${where}: ${unit.name}`)).trim();
      if (summary.length >= MIN_SUMMARY) {
        deps.onActivity?.(`Checking the quotes and figures in the summary of ${unit.name}`, unit.id);
        const quoted = checkQuotes(summary, source);
        const odd = unverifiedFigures(quoted.text, source);
        const cites = citedDocuments(unit, source, job.units);
        return { summary: quoted.text, ...(odd.length ? { unverified: odd } : {}), ...(quoted.dropped ? { droppedQuotes: quoted.dropped } : {}), ...(cites.length ? { cites } : {}) };
      }
    } catch (e) {
      if (deps.shouldStop()) throw e;
      last = e instanceof Error ? e.message : String(e);
    }
  }
  return { error: last.slice(0, 200) };
}

/** One closing pass over every finished summary, or undefined when there is nothing to put together or the AI could not. */
async function finalPass(job: LongJob, deps: RunDeps, pass: typeof PASSES[number]): Promise<string | undefined> {
  const done = job.units.filter((u) => job.results[u.id]?.summary);
  if (done.length < 2) return undefined;
  const all = done.map((u) => `${u.name}:\n${job.results[u.id].summary}`).join('\n\n');
  let material = all;
  try { material = await digestText(pass.task, all, { budget: deps.budget, ask: (s, u, l) => deps.ask(s, u, `${pass.label}: ${l}`) }); } catch { material = fitPrompt(all, Math.round(deps.budget * 0.8)); }
  try {
    const reply = (await deps.ask(PASS_SYSTEM, `Instruction: ${job.instruction.slice(0, 400)}\n\nSummaries:\n${fitPrompt(material, Math.round(deps.budget * 0.8))}\n\n${pass.task}`, pass.label)).trim();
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
    const began = Date.now();
    deps.onActivity?.(`Starting document ${i + 1} of ${job.units.length}: ${unit.name}`, unit.id);
    try { result = await summariseUnit(job, { unit, index: i }, deps); } catch (e) {
      if (deps.shouldStop()) return finish(job, deps, 'paused');
      result = { error: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
    }
    job = { ...job, results: { ...job.results, [unit.id]: { ...result, ms: Date.now() - began } } };
    deps.save(job);
  }
  if (deps.shouldStop()) return finish(job, deps, 'paused');
  for (const pass of PASSES) {
    if (job[pass.key] !== undefined) continue;
    if (deps.shouldStop()) return finish(job, deps, 'paused');
    job = { ...job, [pass.key]: await finalPass(job, deps, pass) };
    deps.save(job);
  }
  return finish(job, deps, 'done');
}

const REVIEW_SYSTEM = `${STEP_SYSTEM} You check a summary against the document it was written from. List every statement in the summary that the document does not support or that changes its meaning, one per line, starting each line with "- ". If every statement is supported, write only: All supported.`;

/** Checks the summaries of the given documents against their documents. Each result gets a `review`; nothing else changes. Never throws. */
export async function reviewLongJob(start: LongJob, unitIds: string[], deps: RunDeps): Promise<LongJob> {
  let job: LongJob = start;
  for (const id of unitIds) {
    const unit = job.units.find((u) => u.id === id);
    const result = job.results[id];
    if (!unit || !result?.summary) continue;
    if (deps.shouldStop()) break;
    deps.onActivity?.(`Checking the summary of ${unit.name} against the document`, id);
    let review: NonNullable<UnitResult['review']>;
    try {
      const source = (await deps.readText(unit)).trim();
      const material = await digestText('check this summary against the document', source, { budget: deps.budget, ask: (s, u, l) => deps.ask(s, u, `${unit.name}: ${l}`) });
      const reply = (await deps.ask(REVIEW_SYSTEM, `Document: ${unit.name}\n\nDocument text:\n${fitPrompt(material, Math.round(deps.budget * 0.6))}\n\nSummary to check:\n${result.summary}\n\nList the unsupported statements now.`, `Checking ${unit.name}`)).trim();
      review = /^all supported\.?$/i.test(reply) ? { ok: true, note: 'Every statement is supported by the document.' } : { ok: false, note: reply.slice(0, 600) || 'The AI gave no answer.' };
    } catch (e) {
      if (deps.shouldStop()) break;
      review = { ok: false, note: `Could not be checked: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}` };
    }
    job = { ...job, results: { ...job.results, [id]: { ...result, review } } };
    deps.save(job);
  }
  return job;
}

function finish(job: LongJob, deps: RunDeps, status: 'paused' | 'done'): LongJob {
  const next = { ...job, status };
  deps.save(next);
  return next;
}
