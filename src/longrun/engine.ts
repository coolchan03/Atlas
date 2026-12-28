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
import type { LongContextState, LongJob, LongMilestone, LongUnit, RunDeps, UnitResult } from './types';
import { splitWithOffsets } from './largeDocument';
import { longRunStepReceipt } from './toolReceipts';
import {
  addMilestone, appendContextCheckpoint, boundedClosingContext, chargeCompletion, chargeModelCall, checkpointForUnit,
  initialContextState,
} from './contextBudget';

const UNIT_SYSTEM = `${STEP_SYSTEM} You write for a reader with no legal training: plain words, short sentences, no jargon. Keep every name, number, date and deadline exactly as written. Support each key point with a short exact quote from the document in "quotation marks". Only quote words that are in the document.`;
/** The passes written after the last document, each from the summaries of all of them. */
const PASSES = [
  { key: 'overview', label: 'Writing the overview', task: 'Write a brief overview: what the documents cover together and how they relate.' },
  { key: 'conflicts', label: 'Checking the documents against each other', task: 'List where the documents disagree, repeat each other, or depend on each other. Name each document involved. If there is nothing, write: No conflicts found.' },
  { key: 'glossary', label: 'Writing the glossary', task: 'List the hard terms used, one per line as "term: plain-English meaning". Only terms that appear in the summaries.' },
] as const;
const PASS_SYSTEM = `${STEP_SYSTEM} You are given short summaries of several documents. Mention a document by its name. If a result was produced under earlier instructions, distinguish that scope from the current task; do not claim it answered the new task.`;
/** A summary shorter than this is treated as no answer. */
const MIN_SUMMARY = 20;
/** Tries per document before it is recorded as failed. */
const ATTEMPTS = 2;

/** Thrown when a run would exceed its token, work or model-call budget. The run pauses with a plain note. */
export class LongRunBudgetExhausted extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'LongRunBudgetExhausted';
  }
}

interface BudgetState {
  context: LongContextState;
  rawAsk: RunDeps['ask'];
}

/** Wraps the model call so token, work and call budgets are charged before and after every real call. */
function makeBudgetedAsk(state: BudgetState): RunDeps['ask'] {
  return async (system, user, label) => {
    const charge = chargeModelCall(state.context, system.length + user.length);
    if (!charge.ok) throw new LongRunBudgetExhausted(charge.reason ?? 'The run reached its context budget.');
    state.context = charge.context;
    const reply = await state.rawAsk(system, user, label);
    state.context = chargeCompletion(state.context, reply.length);
    return reply;
  };
}

interface RunControl {
  state: BudgetState;
  deps: RunDeps;
  now: () => number;
}

function mark(control: RunControl, kind: LongMilestone['kind'], label: string): void {
  control.state.context = addMilestone(control.state.context, { at: control.now(), kind, label });
}

interface FinishOutcome {
  status: 'paused' | 'done';
  note?: string;
}

function finishWith(control: RunControl, base: LongJob, outcome: FinishOutcome): LongJob {
  const next = { ...base, status: outcome.status, activity: undefined, ...(outcome.note ? { note: outcome.note } : {}), context: control.state.context };
  control.deps.save(next);
  return next;
}

function stopPaused(control: RunControl, base: LongJob): LongJob {
  mark(control, 'paused', 'Run paused');
  return finishWith(control, base, { status: 'paused' });
}

function stopForBudget(control: RunControl, base: LongJob, reason: string): LongJob {
  mark(control, 'budget', reason);
  return finishWith(control, base, { status: 'paused', note: reason });
}

interface UnitAttempt {
  result?: UnitResult;
  budgetReason?: string;
  paused?: boolean;
}

async function attemptUnit(
  job: LongJob, at: { unit: LongUnit; index: number }, options: { runDeps: RunDeps; stopped: () => boolean },
): Promise<UnitAttempt> {
  try {
    return { result: await summariseUnit(job, at, options.runDeps) };
  } catch (e) {
    if (e instanceof LongRunBudgetExhausted) return { budgetReason: e.reason };
    if (options.stopped()) return { paused: true };
    return { result: { error: (e instanceof Error ? e.message : String(e)).slice(0, 200) } };
  }
}

function startMilestone(start: LongJob): string {
  return start.status === 'paused' && Object.keys(start.results).length ? 'Run resumed' : 'Run started';
}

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
  const known = new Set(figuresOf(flat(source)));
  return [...new Set(figuresOf(summary))].filter((n) => !known.has(flat(n)));
}

const MAX_DIGEST_PAGES = 80;

/** Reads one page of a long document into notes, keeping checkpoints separate per page. */
function pageCheckpoint(deps: RunDeps, unit: LongUnit, part: number) {
  const base = deps.checkpoint?.(unit.id);
  if (!base) return undefined;
  return {
    read: (key: string) => base.read(`p${part}-${key}`),
    write: (key: string, notes: string) => base.write(`p${part}-${key}`, notes),
    ...(base.restored ? { restored: base.restored } : {}),
  };
}

/**
 * Turns a whole document into notes that fit a prompt. A very long document is split into pages with exact
 * character ranges; every page is read and its notes are kept. When the joined notes are still too long they are
 * read again, so a page near the end is never silently cut off.
 */
async function digestSource(input: { job: LongJob; unit: LongUnit; source: string; deps: RunDeps }): Promise<string> {
  const { job, unit, source, deps } = input;
  const ask = (s: string, u: string, label: string) => deps.ask(s, u, `${unit.name}: ${label}`);
  const partChars = Math.max(800, Math.floor(deps.budget * 0.55));
  const pageChars = Math.max(4000, partChars * 120);
  if (source.length <= pageChars) {
    const checkpoint = pageCheckpoint(deps, unit, 1);
    return digestText(job.instruction, source, { budget: deps.budget, maxParts: 200, ...(checkpoint ? { checkpoint } : {}), ask });
  }
  const ranges = splitWithOffsets(source, pageChars);
  if (ranges.length > MAX_DIGEST_PAGES) throw new Error(`This document is too long to read in one go (${source.length} characters; the limit is ${MAX_DIGEST_PAGES * pageChars}). Split it into smaller documents.`);
  const notes: string[] = [];
  for (let i = 0; i < ranges.length; i += 1) {
    if (deps.shouldStop()) throw new Error('stopped');
    deps.activity?.(`Reading ${unit.name}: part ${i + 1} of ${ranges.length} (characters ${ranges[i].start}–${ranges[i].end})`);
    const checkpoint = pageCheckpoint(deps, unit, i + 1);
    const note = await digestText(`${job.instruction} (document part ${i + 1} of ${ranges.length})`, ranges[i].text, { budget: deps.budget, maxParts: 200, ...(checkpoint ? { checkpoint } : {}), ask });
    notes.push(`Part ${i + 1} of ${ranges.length} (characters ${ranges[i].start} to ${ranges[i].end}):\n${note}`);
  }
  const joined = notes.join('\n\n');
  const fit = Math.round(deps.budget * 0.7);
  if (joined.length <= fit) return joined;
  const merged = await digestText(`${job.instruction} (all document parts together)`, joined, { budget: deps.budget, maxParts: 200, ask });
  return merged.length <= fit ? merged : fitPrompt(merged, fit);
}

function steeringNote(job: LongJob): string {
  const notes = job.appliedSteering ?? [];
  return notes.length ? `\n\nNew steering instructions from the person (follow these now):\n- ${notes.join('\n- ')}` : '';
}

async function summariseUnit(job: LongJob, at: { unit: LongUnit; index: number }, deps: RunDeps): Promise<UnitResult> {
  const { unit, index } = at;
  deps.activity?.(`Opening ${unit.name}`);
  let source: string;
  const readStarted = Date.now();
  try { source = (await deps.readText(unit)).trim(); } catch (e) {
    const error = `Could not open this file: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`;
    deps.onReceipt?.(longRunStepReceipt({ tool: 'read_document', unitId: unit.id, ok: false, error, startedAt: readStarted, finishedAt: Date.now() }));
    return { error, unreadable: true };
  }
  deps.onReceipt?.(longRunStepReceipt({ tool: 'read_document', unitId: unit.id, ok: true, output: source, startedAt: readStarted, finishedAt: Date.now() }));
  if (source.length < 40) return { error: 'There is hardly any text in this document.' };
  try { await deps.onSource?.(unit, source); } catch { /* the searchable index is optional; it never stops the run */ }
  const where = `${index + 1} of ${job.units.length}`;
  const material = await digestSource({ job, unit, source, deps });
  const user = `Instruction: ${job.instruction.slice(0, 600)}${steeringNote(job)}\n\nDocument: ${unit.name}\n\n${material.length < source.length ? 'Notes taken from the whole document:\n' : 'Text:\n'}${fitPrompt(material, Math.round(deps.budget * 0.8))}\n\nWrite the result now.`;
  let last = 'The AI gave no answer.';
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    if (deps.shouldStop()) throw new Error('stopped');
    const askStarted = Date.now();
    try {
      const summary = (await deps.ask(UNIT_SYSTEM, user, `Document ${where}: ${unit.name}`)).trim();
      if (summary.length >= MIN_SUMMARY) {
        deps.onReceipt?.(longRunStepReceipt({ tool: 'model_summary', unitId: unit.id, ok: true, output: summary, startedAt: askStarted, finishedAt: Date.now() }));
        deps.activity?.(`Checking quotes and figures: ${unit.name}`);
        const quoted = checkQuotes(summary, source);
        const odd = unverifiedFigures(quoted.text, source);
        const cites = citedDocuments(unit, source, job.units);
        return { summary: quoted.text, ...(odd.length ? { unverified: odd } : {}), ...(quoted.dropped ? { droppedQuotes: quoted.dropped } : {}), ...(cites.length ? { cites } : {}) };
      }
      deps.onReceipt?.(longRunStepReceipt({ tool: 'model_summary', unitId: unit.id, ok: false, error: 'The AI reply was too short.', startedAt: askStarted, finishedAt: Date.now() }));
    } catch (e) {
      if (e instanceof LongRunBudgetExhausted) throw e;
      if (deps.shouldStop()) throw e;
      last = e instanceof Error ? e.message : String(e);
      deps.onReceipt?.(longRunStepReceipt({ tool: 'model_summary', unitId: unit.id, ok: false, error: last, startedAt: askStarted, finishedAt: Date.now() }));
    }
  }
  return { error: `${last.slice(0, 160)} (tried ${ATTEMPTS} times)` };
}

/** One closing pass over every finished summary, or undefined when there is nothing to put together or the AI could not. */
async function finalPass(job: LongJob, deps: RunDeps, pass: typeof PASSES[number]): Promise<string | undefined> {
  const done = job.units.filter((u) => job.results[u.id]?.summary);
  if (done.length < 2) return undefined;
  const bounded = boundedClosingContext(job, deps.budget);
  const all = bounded.material;
  let material = all;
  try { material = await digestText(pass.task, all, { budget: deps.budget, maxParts: 200, ask: (s, u, l) => deps.ask(s, u, `${pass.label}: ${l}`) }); } catch (e) {
    if (e instanceof LongRunBudgetExhausted) throw e;
    return 'This closing check could not process all document summaries. Review the individual results rather than treating a partial check as complete.';
  }
  const passStarted = Date.now();
  try {
    const reply = (await deps.ask(PASS_SYSTEM, `Instruction: ${job.instruction.slice(0, 400)}${steeringNote(job)}\n\nSummaries:\n${fitPrompt(material, Math.round(deps.budget * 0.8))}\n\n${pass.task}`, pass.label)).trim();
    const ok = reply.length >= MIN_SUMMARY;
    deps.onReceipt?.(longRunStepReceipt({ tool: 'model_closing_pass', unitId: pass.key, ok, output: reply, ...(ok ? {} : { error: 'The AI reply was too short.' }), startedAt: passStarted, finishedAt: Date.now() }));
    if (!ok) return undefined;
    const limitNote = bounded.omitted > 0
      ? `\n\nNote: this closing check used ${bounded.included} of ${bounded.included + bounded.omitted} document checkpoints to fit the model context. Review the other results in the run record.`
      : '';
    return `${reply}${limitNote}`;
  } catch (e) {
    if (e instanceof LongRunBudgetExhausted) throw e;
    deps.onReceipt?.(longRunStepReceipt({ tool: 'model_closing_pass', unitId: pass.key, ok: false, error: e instanceof Error ? e.message : String(e), startedAt: passStarted, finishedAt: Date.now() }));
    return undefined;
  }
}

/**
 * Carries a job on from where it stopped: documents with a result are skipped. Returns the job as it stands, `paused` when `shouldStop` said so
 * (the caller turns that into a cancel when it was one), `done` after the overview. Never throws.
 */
export async function runLongJob(start: LongJob, deps: RunDeps): Promise<LongJob> {
  const state: BudgetState = { context: initialContextState(start.context, deps.limits), rawAsk: deps.ask };
  const now = deps.now ?? Date.now;
  const control: RunControl = { state, deps, now };
  let job: LongJob = { ...start, status: 'running', note: undefined, receipts: [...(start.receipts ?? [])], context: state.context };
  const emit = (receipt: import('./toolReceipts').LongToolReceipt) => {
    job = { ...job, receipts: [...(job.receipts ?? []), receipt].slice(-200) };
    deps.onReceipt?.(receipt);
  };
  const runDeps: RunDeps = { ...deps, ask: makeBudgetedAsk(state), onReceipt: emit };
  mark(control, 'started', startMilestone(start));
  deps.save({ ...job, context: state.context });
  const applyPendingSteering = () => {
    const added = deps.takeSteering?.() ?? [];
    if (!added.length) return;
    job = { ...job, appliedSteering: [...(job.appliedSteering ?? []), ...added].slice(-20) };
    mark(control, 'steering', 'Applied new steering instructions');
    deps.save({ ...job, context: state.context });
  };
  for (let i = 0; i < job.units.length; i += 1) {
    const unit = job.units[i];
    if (job.results[unit.id]) continue;
    applyPendingSteering();
    if (runDeps.shouldStop()) return stopPaused(control, job);
    const started = Date.now();
    const attempt = await attemptUnit(job, { unit, index: i }, { runDeps, stopped: deps.shouldStop });
    if (attempt.paused) return stopPaused(control, job);
    if (attempt.budgetReason) return stopForBudget(control, job, attempt.budgetReason);
    const result = attempt.result ?? { error: 'The document could not be read.' };
    job = { ...job, results: { ...job.results, [unit.id]: { ...result, elapsedMs: Math.max(0, Date.now() - started) } } };
    if (result.summary) {
      const checkpoint = checkpointForUnit({ jobId: job.id, unit, result, budget: deps.budget, now: now() });
      if (checkpoint) state.context = appendContextCheckpoint(state.context, checkpoint);
      mark(control, 'unit-done', `Finished ${unit.name}`);
    } else {
      mark(control, 'unit-failed', `Could not finish ${unit.name}`);
    }
    deps.save({ ...job, context: state.context });
  }
  applyPendingSteering();
  if (runDeps.shouldStop()) return stopPaused(control, job);
  for (const pass of PASSES) {
    if (job[pass.key] !== undefined || job.closingPasses?.includes(pass.key)) continue;
    applyPendingSteering();
    if (runDeps.shouldStop()) return stopPaused(control, job);
    runDeps.activity?.(pass.label);
    let result: string | undefined;
    try { result = await finalPass(job, runDeps, pass); } catch (e) {
      if (e instanceof LongRunBudgetExhausted) return stopForBudget(control, job, e.reason);
      throw e;
    }
    if (runDeps.shouldStop()) return stopPaused(control, job);
    job = { ...job, [pass.key]: result, closingPasses: [...(job.closingPasses ?? []), pass.key] };
    mark(control, 'pass-done', `${pass.label} done`);
    deps.save({ ...job, context: state.context });
  }
  mark(control, 'done', 'Run finished');
  return finishWith(control, job, { status: 'done' });
}
