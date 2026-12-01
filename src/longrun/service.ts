/**
 * Owns every long run: starts it, drives the engine one document at a time, keeps the chat up to date, and pauses, resumes, cancels, steers
 * (changes the instruction mid-run, skips a document), reviews finished summaries against their documents and redoes documents.
 * Screens only show `useLongRuns` and `useLongActivity` and call these functions. The model is reached through the background job queue,
 * one call at a time, so a chat reply the person asks for in the middle goes first and the run carries on after it.
 */
import { useChatStore, useAppStore } from '../stores';
import { currentStepBudget } from '../workflows/stepPrompt';
import { documentService } from '../services/documentService';
import { localUniqueId } from '../utils/uniqueId';
import { reviewLongJob, runLongJob } from './engine';
import { useLongActivity } from './activity';
import { model } from './model';
import { readUnitText, removeRunFiles, writeUnitText } from './files';
import { EXTRAS, progressText, unitMessage } from './format';
import { saveReport } from './report';
import { useLongRuns } from './store';
import type { LongJob, RunDeps } from './types';

export { exportLongRun, saveReport } from './report';

/** The most characters read from one document (about 140 pages). A longer one is cut at this point. */
export const MAX_DOC_CHARS = 280000;

/** A change of course the person asked for while the run was going. It is applied when the current step has finished. */
export interface Steer { instruction?: string; /** With a new instruction: do the finished documents again too. */ redoDone?: boolean; skipCurrent?: boolean }

interface Flags { stop: boolean; cancel: boolean; steer?: Steer }
/** Runs being driven right now (the engine is alive in this app session), with what the person asked of them. */
const driving = new Map<string, Flags>();
const PASS_KEYS = ['overview', 'conflicts', 'glossary'];

/** Writes the progress message and any finished documents not yet in the chat. */
function syncChat(job: LongJob): LongJob {
  const chat = useChatStore.getState();
  chat.updateMessageContent(job.conversationId, job.progressMessageId, progressText(job));
  const fresh = job.units.filter((u) => job.results[u.id] && !job.posted.includes(u.id));
  for (const u of fresh) chat.addMessage(job.conversationId, { role: 'assistant', content: unitMessage(job, u.id) });
  let next = fresh.length ? { ...job, posted: [...job.posted, ...fresh.map((u) => u.id)] } : job;
  if (next.status !== 'done') return next;
  for (const [key, title] of EXTRAS) {
    if (!next[key] || next.posted.includes(key)) continue;
    chat.addMessage(next.conversationId, { role: 'assistant', content: `${title}\n${next[key]}` });
    next = { ...next, posted: [...next.posted, key] };
  }
  return next;
}

const put = (job: LongJob) => useLongRuns.getState().put(job);
const find = (id: string) => useLongRuns.getState().jobs.find((j) => j.id === id);
const note = (job: LongJob, content: string) => useChatStore.getState().addMessage(job.conversationId, { role: 'assistant', content, isSystemInfo: true } as any);

/** What the engine is given: the model (with what it is doing shown on the screen), the files, and where to save. `latest` is the run as the service last saw it. */
function depsFor(id: string, flags: Flags, state: { latest: LongJob }): RunDeps {
  const act = useLongActivity.getState();
  return {
    ask: async (system, user, label) => {
      act.say(id, label);
      const reply = await model(system, user, label);
      act.reply(id, reply);
      return reply;
    },
    readText: (u) => u.origin === 'file' ? documentService.textFromPicked(u.path, u.name.slice(u.name.lastIndexOf('/') + 1), MAX_DOC_CHARS) : readUnitText(u.path),
    shouldStop: () => flags.stop,
    budget: currentStepBudget(),
    onActivity: (text, unitId) => act.say(id, text, unitId),
    // The engine knows nothing of the chat: `posted` is owned here, so a copy the engine carries is replaced by the real one.
    save: (job) => { state.latest = syncChat({ ...job, posted: state.latest.posted }); put(state.latest); },
  };
}

/** The run with a change of course applied: the instruction, finished documents redone, the current document skipped. Pure apart from the clock. */
export function applySteer(job: LongJob, steer: Steer): LongJob {
  let next = { ...job };
  const current = next.units.find((u) => !next.results[u.id]);
  if (steer.skipCurrent && current) next = { ...next, results: { ...next.results, [current.id]: { error: 'Skipped by you.' } } };
  const instruction = steer.instruction?.trim();
  if (instruction && instruction !== next.instruction) {
    next = { ...next, instruction, history: [...(next.history ?? []), { at: Date.now(), text: instruction }] };
    if (steer.redoDone) next = { ...next, results: {}, posted: next.posted.filter((k) => PASS_KEYS.includes(k) ? false : !next.units.some((u) => u.id === k)) };
    next = { ...next, overview: undefined, conflicts: undefined, glossary: undefined, posted: next.posted.filter((k) => !PASS_KEYS.includes(k)) };
  }
  return next;
}

async function drive(id: string): Promise<void> {
  const flags = driving.get(id);
  const start = find(id);
  if (!flags || !start) return;
  const state = { latest: start };
  useLongActivity.getState().say(id, 'Starting', undefined);
  let restart = false;
  try {
    const end = await runLongJob(start, depsFor(id, flags, state));
    const status = flags.cancel ? 'cancelled' : end.status;
    let final = syncChat({ ...state.latest, ...end, posted: state.latest.posted, status, note: undefined });
    if (status === 'paused' && flags.steer) {
      final = applySteer(final, flags.steer);
      note(final, `Changed course. ${flags.steer.instruction?.trim() ? `New instruction: ${flags.steer.instruction.trim()}` : ''}${flags.steer.skipCurrent ? ' Skipped the document it was on.' : ''}`.trim());
      restart = true;
    }
    put(final);
    if (status === 'done') {
      const reportPath = await saveReport(final);
      if (reportPath) { put({ ...final, reportPath }); syncChat({ ...final, reportPath }); }
    }
    if (status !== 'paused') await removeRunFiles(id);
    if (status !== 'paused' || !restart) useLongActivity.getState().say(id, status === 'done' ? 'Finished' : status === 'cancelled' ? 'Cancelled' : 'Paused');
  } catch (e) {
    // The engine does not throw; this is a failure outside it (the chat store, the disk). The run stays resumable.
    put({ ...state.latest, status: 'paused', note: `Stopped: ${String((e as Error)?.message ?? e).slice(0, 160)}. Tap Resume to try again.` });
  } finally { driving.delete(id); useLongActivity.getState().stopping(id, undefined); }
  if (restart) resumeLongRun(id);
}

/** A document of a run: its text (saved with the run), or the path of a file in a folder (opened when its turn comes). */
export type LongDoc = { name: string; text: string } | { name: string; path: string; size: number };

/** Starts a run over the given documents. Says where its progress is shown. Throws a plain sentence when it cannot start. */
export async function startLongRun(instruction: string, docs: LongDoc[], folder?: string): Promise<{ jobId: string; conversationId: string }> {
  if (!instruction.trim()) throw new Error('Say what to do with the documents.');
  if (!docs.length) throw new Error('Choose at least one document.');
  const app = useAppStore.getState();
  const modelId = app.activeModelId || app.downloadedModels[0]?.id;
  if (!modelId) throw new Error('Set up an AI model first, then start a long run.');
  const jobId = localUniqueId('lr');
  const units = [] as LongJob['units'];
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const id = `u${i}`;
    units.push('path' in doc ? { id, name: doc.name, path: doc.path, chars: doc.size, origin: 'file' } : { id, name: doc.name, path: await writeUnitText(jobId, id, doc.text), chars: doc.text.length });
  }
  const chat = useChatStore.getState();
  const conversationId = chat.createConversation(modelId, `Long run: ${instruction.trim().slice(0, 40)}`);
  const where = folder ? ` from ${folder}` : '';
  chat.addMessage(conversationId, { role: 'user', content: `${instruction.trim()}\n\n${docs.length} documents${where}: ${docs.slice(0, 8).map((d) => d.name).join(', ')}${docs.length > 8 ? ', ...' : ''}` });
  const progress = chat.addMessage(conversationId, { role: 'assistant', content: 'Starting the long run...' });
  const job: LongJob = { id: jobId, instruction: instruction.trim(), units, results: {}, posted: [], status: 'running', conversationId, progressMessageId: progress.id, startedAt: Date.now(), ...(folder ? { folder } : {}) };
  put(job);
  driving.set(jobId, { stop: false, cancel: false });
  void drive(jobId);
  return { jobId, conversationId };
}

/** Carries on a paused run (the person paused it, or the app was closed). */
export function resumeLongRun(id: string): void {
  const job = find(id);
  if (!job || job.status !== 'paused' || driving.has(id)) return;
  const unreadable = new Set(job.units.filter((u) => job.results[u.id]?.unreadable).map((u) => u.id));
  put({ ...job, status: 'running', note: undefined, results: Object.fromEntries(Object.entries(job.results).filter(([k]) => !unreadable.has(k))), posted: job.posted.filter((k) => !unreadable.has(k)) });
  driving.set(id, { stop: false, cancel: false });
  void drive(id);
}

/**
 * Does the given documents again (a failed one, or one the person is not happy with), then rewrites the overview, conflicts and glossary.
 * Works on a finished or paused run, so a folder of hundreds of files does not need starting over for a few.
 */
export function redoDocuments(id: string, unitIds: string[]): void {
  const job = find(id);
  if (!job || (job.status !== 'done' && job.status !== 'paused') || driving.has(id)) return;
  const redo = new Set(unitIds);
  if (!redo.size) return;
  put({ ...job, status: 'paused', note: undefined, results: Object.fromEntries(Object.entries(job.results).filter(([k]) => !redo.has(k))), posted: job.posted.filter((k) => !redo.has(k) && !PASS_KEYS.includes(k)), overview: undefined, conflicts: undefined, glossary: undefined });
  resumeLongRun(id);
}

/** Tries again every document that failed. */
export function retryFailedLongRun(id: string): void {
  const job = find(id);
  if (job) redoDocuments(id, job.units.filter((u) => job.results[u.id]?.error).map((u) => u.id));
}

/**
 * Changes course. While the run is going it finishes the step it is on, then applies the change (a new instruction for what is left, and for
 * the finished ones too when asked; skipping the document it was on) and carries on. A paused or finished run applies it at once.
 */
export function steerLongRun(id: string, steer: Steer): void {
  const job = find(id);
  if (!job || job.status === 'cancelled') return;
  const flags = driving.get(id);
  if (flags) {
    flags.stop = true;
    flags.steer = { ...flags.steer, ...steer };
    useLongActivity.getState().stopping(id, 'Finishing the step it is on, then changing course...');
    return;
  }
  const next = applySteer(job, steer);
  note(next, `Changed course. ${steer.instruction?.trim() ? `New instruction: ${steer.instruction.trim()}` : ''}`.trim());
  put({ ...next, status: 'paused', note: undefined });
  resumeLongRun(id);
}

/** Which finished documents a review covers: the newest few, or all. */
export const reviewTargets = (job: LongJob, which: 'last5' | 'all' | string[]): string[] => {
  const done = job.units.filter((u) => job.results[u.id]?.summary).map((u) => u.id);
  return Array.isArray(which) ? which.filter((x) => done.includes(x)) : which === 'all' ? done : done.slice(-5);
};

/**
 * Checks finished summaries against their documents (the AI lists what the document does not support). Nothing is rewritten: the verdicts are
 * shown on each document, and a summary that needs attention can be redone. The run's state is put back as it was when the check ends.
 */
export function reviewLongRun(id: string, which: 'last5' | 'all' | string[]): void {
  const job = find(id);
  if (!job || (job.status !== 'done' && job.status !== 'paused') || driving.has(id)) return;
  const ids = reviewTargets(job, which);
  if (!ids.length) return;
  const flags: Flags = { stop: false, cancel: false };
  driving.set(id, flags);
  void (async () => {
    const state = { latest: { ...job, status: 'running' as const, note: `Reviewing its own work: ${ids.length} summar${ids.length === 1 ? 'y' : 'ies'} to check against the documents` } };
    put(state.latest);
    try {
      const end = await reviewLongJob(state.latest, ids, depsFor(id, flags, state));
      const bad = ids.filter((u) => end.results[u]?.review && !end.results[u].review!.ok);
      const checked = ids.filter((u) => end.results[u]?.review).length;
      const lines = bad.map((u) => `- ${job.units.find((x) => x.id === u)?.name}: ${end.results[u].review!.note.split('\n')[0]}`).join('\n');
      note(job, `Review finished: ${checked} checked, ${bad.length} need attention.${lines ? `\n${lines}` : ''}`);
      put({ ...end, status: job.status, note: undefined, posted: state.latest.posted });
    } catch (e) {
      put({ ...job, note: `The review stopped: ${String((e as Error)?.message ?? e).slice(0, 160)}` });
    } finally { driving.delete(id); useLongActivity.getState().say(id, 'Review finished'); }
  })();
}

/** Stops after the step being done; everything done so far is kept. */
export function pauseLongRun(id: string): void {
  const f = driving.get(id);
  if (!f) return;
  f.stop = true;
  useLongActivity.getState().stopping(id, 'Finishing the step it is on, then pausing...');
}

/** Stops for good. A run that is not being driven (paused earlier) is cancelled at once. */
export function cancelLongRun(id: string): void {
  const f = driving.get(id);
  if (f) { f.stop = true; f.cancel = true; useLongActivity.getState().stopping(id, 'Finishing the step it is on, then cancelling...'); return; }
  const job = find(id);
  if (!job || job.status === 'done' || job.status === 'cancelled') return;
  put(syncChat({ ...job, status: 'cancelled', note: undefined }));
  void removeRunFiles(id);
}

export function removeLongRun(id: string): void { cancelLongRun(id); useLongRuns.getState().remove(id); useLongActivity.getState().clear(id); void removeRunFiles(id); }

/** The documents of a Knowledge base project (name and text each), so a run can start from what is already stored. Empty while a protected project is locked. */
export async function projectDocuments(projectId: string): Promise<Array<{ name: string; text: string }>> {
  const { ragService } = require('../services/rag');
  const docs = (await ragService.getDocumentsByProject(projectId)).filter((d: { enabled?: number }) => d.enabled !== 0);
  const out: Array<{ name: string; text: string }> = [];
  for (const d of docs) out.push({ name: d.name, text: await ragService.readDocumentText(projectId, d.id) });
  return out;
}

const SUMMARIES_PER_QUESTION = 4;

/**
 * A question about a run's results, answered from the summaries closest to it (by shared words) and nothing else, with the documents named.
 * The question and the answer are written into the run's chat, so the conversation stays in one place. Returns the answer.
 */
export async function askLongRun(id: string, question: string): Promise<string> {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  const q = question.trim();
  if (!job || !q) return '';
  const chunks = job.units.flatMap((u, position) => job.results[u.id]?.summary ? [{ doc_id: position, name: u.name, content: job.results[u.id].summary as string, position, score: 0 }] : []);
  const chat = useChatStore.getState();
  chat.addMessage(job.conversationId, { role: 'user', content: q });
  const near = require('../services/rag/lexicalRank').lexicalRank(q, chunks, SUMMARIES_PER_QUESTION) as typeof chunks;
  let answer: string;
  if (!near.length) answer = 'I could not find anything about that in the summaries of this run.';
  else {
    const evidence = near.map((c) => `${c.name}:\n${c.content}`).join('\n\n');
    try {
      answer = (await model('Answer using ONLY the summaries given. Name the document each fact comes from. If they do not cover the question, say so. Never invent facts.', `${evidence}\n\nQuestion: ${q}`, 'Answering from the run')).trim();
    } catch (e) { answer = `The AI could not answer: ${String((e as Error)?.message ?? e).slice(0, 160)}`; }
  }
  chat.addMessage(job.conversationId, { role: 'assistant', content: answer });
  return answer;
}
