/**
 * Owns every long run: starts it, drives the engine one document at a time, keeps the chat up to date, and pauses, resumes or cancels it.
 * Screens only show `useLongRuns` and call these functions. The model is reached through the background job queue, one call at a time, so a
 * chat reply the person asks for in the middle goes first and the run carries on after it.
 */
import { useChatStore, useAppStore } from '../stores';
import { runBackgroundJob } from '../services/llmJobQueue';
import { currentStepBudget } from '../workflows/stepPrompt';
import { localUniqueId } from '../utils/uniqueId';
import { runLongJob } from './engine';
import { readUnitText, removeRunFiles, writeUnitText } from './files';
import { progressText, unitMessage } from './format';
import { useLongRuns } from './store';
import type { LongJob, RunDeps } from './types';

/** Runs being driven right now (the engine is alive in this app session), with whether the person asked it to stop. */
const driving = new Map<string, { stop: boolean; cancel: boolean }>();

const model = (system: string, user: string, label: string): Promise<string> =>
  runBackgroundJob(() => require('../study/engine').askShaped(system, user, { label, maxTokens: 700 }), { label, maxWaitMs: 10 * 60_000 });

/** Writes the progress message and any finished documents not yet in the chat. */
function syncChat(job: LongJob): LongJob {
  const chat = useChatStore.getState();
  chat.updateMessageContent(job.conversationId, job.progressMessageId, progressText(job));
  const fresh = job.units.filter((u) => job.results[u.id] && !job.posted.includes(u.id));
  for (const u of fresh) chat.addMessage(job.conversationId, { role: 'assistant', content: unitMessage(job, u.id) });
  let next = fresh.length ? { ...job, posted: [...job.posted, ...fresh.map((u) => u.id)] } : job;
  if (next.status === 'done' && next.overview && !next.posted.includes('overview')) {
    chat.addMessage(next.conversationId, { role: 'assistant', content: `Overview\n${next.overview}` });
    next = { ...next, posted: [...next.posted, 'overview'] };
  }
  return next;
}

const put = (job: LongJob) => useLongRuns.getState().put(job);

async function drive(id: string): Promise<void> {
  const flags = driving.get(id);
  const start = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!flags || !start) return;
  let latest = start;
  const deps: RunDeps = {
    ask: model,
    readText: (u) => readUnitText(u.path),
    shouldStop: () => flags.stop,
    budget: currentStepBudget(),
    // The engine knows nothing of the chat: `posted` is owned here, so a copy the engine carries is replaced by the real one.
    save: (job) => { latest = syncChat({ ...job, posted: latest.posted }); put(latest); },
  };
  try {
    const end = await runLongJob(start, deps);
    const status = flags.cancel ? 'cancelled' : end.status;
    const final = syncChat({ ...latest, ...end, posted: latest.posted, status, note: undefined });
    put(final);
    if (status !== 'paused') await removeRunFiles(id);
  } catch (e) {
    // The engine does not throw; this is a failure outside it (the chat store, the disk). The run stays resumable.
    put({ ...latest, status: 'paused', note: `Stopped: ${String((e as Error)?.message ?? e).slice(0, 160)}. Tap Resume to try again.` });
  } finally { driving.delete(id); }
}

/** Starts a run over the given documents (name and text each). Says where its progress is shown. Throws a plain sentence when it cannot start. */
export async function startLongRun(instruction: string, docs: Array<{ name: string; text: string }>): Promise<{ jobId: string; conversationId: string }> {
  if (!instruction.trim()) throw new Error('Say what to do with the documents.');
  if (!docs.length) throw new Error('Choose at least one document.');
  const app = useAppStore.getState();
  const modelId = app.activeModelId || app.downloadedModels[0]?.id;
  if (!modelId) throw new Error('Set up an AI model first, then start a long run.');
  const jobId = localUniqueId('lr');
  const units = [] as LongJob['units'];
  for (let i = 0; i < docs.length; i += 1) {
    const id = `u${i}`;
    units.push({ id, name: docs[i].name, path: await writeUnitText(jobId, id, docs[i].text), chars: docs[i].text.length });
  }
  const chat = useChatStore.getState();
  const conversationId = chat.createConversation(modelId, `Long run: ${instruction.trim().slice(0, 40)}`);
  chat.addMessage(conversationId, { role: 'user', content: `${instruction.trim()}\n\n${docs.length} documents: ${docs.map((d) => d.name).join(', ').slice(0, 300)}` });
  const progress = chat.addMessage(conversationId, { role: 'assistant', content: 'Starting the long run...' });
  const job: LongJob = { id: jobId, instruction: instruction.trim(), units, results: {}, posted: [], status: 'running', conversationId, progressMessageId: progress.id, startedAt: Date.now() };
  put(job);
  driving.set(jobId, { stop: false, cancel: false });
  void drive(jobId);
  return { jobId, conversationId };
}

/** Carries on a paused run (the person paused it, or the app was closed). */
export function resumeLongRun(id: string): void {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || job.status !== 'paused' || driving.has(id)) return;
  put({ ...job, status: 'running', note: undefined });
  driving.set(id, { stop: false, cancel: false });
  void drive(id);
}

/** Stops after the document being read; everything done so far is kept. */
export function pauseLongRun(id: string): void { const f = driving.get(id); if (f) f.stop = true; }

/** Stops for good. A run that is not being driven (paused earlier) is cancelled at once. */
export function cancelLongRun(id: string): void {
  const f = driving.get(id);
  if (f) { f.stop = true; f.cancel = true; return; }
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || job.status === 'done' || job.status === 'cancelled') return;
  put(syncChat({ ...job, status: 'cancelled', note: undefined }));
  void removeRunFiles(id);
}

export function removeLongRun(id: string): void { cancelLongRun(id); useLongRuns.getState().remove(id); void removeRunFiles(id); }
