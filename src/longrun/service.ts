/* eslint-disable max-lines -- long-run service keeps control bridge and driver together. */
import { logIgnored } from '../utils/logIgnored';
import { registerLongRunActions } from './serviceRefs';
/**
 * Owns every long run: starts it, drives the engine one document at a time, keeps the chat up to date, and pauses, resumes or cancels it.
 * Screens only show `useLongRuns` and call these functions. The model is reached through the background job queue, one call at a time, so a
 * chat reply the person asks for in the middle goes first and the run carries on after it.
 */
import { useChatStore, useAppStore, useRemoteServerStore } from '../stores';
import { useProjectStore } from '../stores/projectStore';
import { currentStepBudget } from '../workflows/stepPrompt';
import { documentService } from '../services/documentService';
import { localUniqueId } from '../utils/uniqueId';
import { runLongJob } from './engine';
import RNFS from 'react-native-fs';
import { REPORT_NAME } from './folder';
import { digestCheckpoint, readUnitText, removeRunFiles, writeUnitText } from './files';
import { EXTRAS, progressText, reportMarkdown, unitMessage } from './format';
import { MAX_LONG_RUNS, useLongRuns } from './store';
import { useLongRunDraft } from './liveDraft';
import type { LongJob, RunDeps } from './types';
import { flushLongRunStorage, longRunEncryptionAvailable } from './encryptedStorage';
import { currentPowerPause } from './powerPause';
import { assertRunnablePlan, reviseLongRunPlan, type LongRunPlanEdit } from './planEdits';
import { withLocalBackground } from '../services/backgroundWork';
import { applyLocalRoute, chooseJobRoute } from '../services/modelRouting';
import { useModelRouting } from '../stores/modelRoutingStore';
import { beginLongRunLedger, syncLongRunLedger } from './executionSync';
import { formatPassage, indexLongDocument, removeDocumentIndexes, retrieveDocumentPassages } from './largeDocument';
import { mirrorLongRunToAndroid, notifyLongRunProgress } from '../platform/androidWorkJob';
import { localDay } from '../utils/localDay';

/** Legacy display constant. Reads no longer cut a document at this length (audit A07). */
export const MAX_DOC_CHARS = 280000;
/** Passing this as the read limit asks the document reader for the whole text; the engine pages long documents. */
export const FULL_DOC_READ_CHARS = Number.MAX_SAFE_INTEGER;

const driving = new Map<string, { stop: boolean; cancel: boolean }>();
let starting = false;
const editing = new Set<string>();
let reportTail: Promise<unknown> = Promise.resolve();

/**
 * One model call. A server model chosen for chat writes the run when there is one (askModel tries it first and falls back to the phone);
 * otherwise the phone's model writes it with a length cap. Both already go through the background job queue, so a chat reply the person
 * asks for in the middle goes first: this must not queue again (a job waiting on its own queue never starts).
 */
const model = (system: string, user: string, options: { label: string; progress?: import('../study/engine').AskProgress; localOnly?: boolean; remoteAllowed?: boolean }): Promise<string> => {
  const { label, progress } = options;
  const engine = require('../study/engine');
  const app = useAppStore.getState();
  const selected = app.downloadedModels.find((m) => m.id === app.activeModelId);
  const call = () => !options.localOnly && (require('../study/remoteAsk').remoteActive() || selected?.engine === 'litert')
    ? engine.askModel(system, user, progress)
    : engine.askShaped(system, user, { label, maxTokens: 700, ...(progress ? { progress } : {}) });
  // A chat's hosted model is used only when routing chose it for this run (allowRemote on). Otherwise the call stays on the phone.
  return options.remoteAllowed ? call() : withLocalBackground(call);
};

/** Update a stable result message instead of duplicating it after a crash or retry. */
function postRunEntry(job: LongJob, key: string, content: string): void {
  const chat = useChatStore.getState();
  const identity = `${job.id}:${key}`;
  const old = chat.conversations.find(c => c.id === job.conversationId)?.messages.find(m => m.longRunEntry === identity);
  if (old) {
    if (old.content !== content) chat.updateMessageContent(job.conversationId, old.id, content);
  } else chat.addMessage(job.conversationId, { role: 'assistant', content, longRunEntry: identity });
}
function mayWriteRunChat(job: LongJob): boolean {
  if (job.privateRun || !job.conversationId) return false;
  const source = useChatStore.getState().conversations.find(c => c.id === job.conversationId);
  if (!source || source.isPrivate || source.pinVerifier || source.protectedBlob) return false;
  if (!source.projectId) return true;
  const project = useProjectStore.getState().projects.find(p => p.id === source.projectId);
  return !!project && !project.pinVerifier && !project.protectedBlob;
}
/** Writes the progress message and any finished documents not yet in the chat. */
function syncChat(job: LongJob): LongJob {
  if (!mayWriteRunChat(job)) return job;
  const chat = useChatStore.getState();
  chat.updateMessageContent(job.conversationId, job.progressMessageId, progressText(job));
  const fresh = job.units.filter((u) => job.results[u.id] && !job.posted.includes(u.id));
  for (const u of fresh) postRunEntry(job, u.id, unitMessage(job, u.id));
  let next = fresh.length ? { ...job, posted: [...job.posted, ...fresh.map((u) => u.id)] } : job;
  if (next.status !== 'done') return next;
  for (const [key, title] of EXTRAS) {
    if (!next[key] || next.posted.includes(key)) continue;
    postRunEntry(next, key, `${title}\n${next[key]}`);
    next = { ...next, posted: [...next.posted, key] };
  }
  return next;
}

const put = (job: LongJob) => { useLongRuns.getState().put(job); mirrorLongRunToAndroid(job); };

async function drive(id: string): Promise<void> {
  const flags = driving.get(id);
  const start = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!flags || !start) return;
  let latest = start;
  let pauseReason: string | undefined;
  await beginLongRunLedger({ ...start, status: 'running' });
  const shouldStop = () => {
    pauseReason = pauseReason ?? currentPowerPause(start.pauseOnPowerPressure);
    return flags.stop || !!pauseReason;
  };
  const updateActivity = (label: string) => {
    if (latest.activity === label) return;
    latest = syncChat({ ...latest, activity: label, activityLog: [...(latest.activityLog ?? []), label].slice(-40) });
    put(latest);
    notifyLongRunProgress(latest);
  };
  const deps: RunDeps = {
    activity: updateActivity,
    checkpoint: (unitId) => ({ ...digestCheckpoint(id, unitId, start.privateRun), restored: (label) => updateActivity(label) }),
    ask: async (system, user, label) => {
      if (shouldStop()) throw new Error('stopped');
      await flushLongRunStorage();
      updateActivity(`Waiting for AI: ${label}`);
      let active = true;
      let draft = '';
      let lastPaint = 0;
      const live = useLongRunDraft.getState();
      live.clearDraft(id);
      try {
        return await model(system, user, { label, localOnly: start.privateRun, remoteAllowed: !!start.routeRemote, progress: (event, chunk) => {
          if (!active) return;
          updateActivity(`${event === 'reading' ? 'AI reading' : 'AI writing'}: ${label}`);
          if (event === 'reading') { draft = ''; lastPaint = 0; live.clearDraft(id); return; }
          draft = (draft + chunk).slice(-1200);
          const now = Date.now();
          if (draft && (!lastPaint || now - lastPaint >= 350)) {
            lastPaint = now;
            live.setDraft(id, draft);
          }
        } });
      } finally { active = false; live.clearDraft(id); }
    },
    readText: (u) => u.origin === 'file' ? documentService.textFromPicked(u.path, u.name.slice(u.name.lastIndexOf('/') + 1), FULL_DOC_READ_CHARS) : readUnitText(u.path, start.privateRun),
    onSource: async (u, source) => { await indexLongDocument({ jobId: id, unit: { id: u.id, name: u.name }, text: source, privateRun: start.privateRun }); },
    shouldStop,
    takeSteering: () => {
      const stored = useLongRuns.getState().jobs.find((j) => j.id === id);
      const pending = stored?.steering ?? [];
      if (!pending.length) return [];
      latest = { ...latest, steering: [] };
      put(latest);
      return pending;
    },
    budget: currentStepBudget(),
    // The engine knows nothing of the chat: `posted` is owned here, so a copy the engine carries is replaced by the real one.
    save: (job) => {
      const stored = useLongRuns.getState().jobs.find((j) => j.id === id);
      latest = syncChat({
        ...job,
        steering: stored?.steering ?? job.steering ?? [],
        appliedSteering: [...new Set([...(job.appliedSteering ?? []), ...(latest.appliedSteering ?? [])])].slice(-20),
        posted: latest.posted,
        activity: job.status === 'running' ? latest.activity : undefined,
        activityLog: latest.activityLog,
      });
      put(latest);
      void syncLongRunLedger(latest);
    },
  };
  try {
    const end = await runLongJob(start, deps);
    const status = flags.cancel ? 'cancelled' : end.status;
    const final = syncChat({ ...latest, ...end, posted: latest.posted, status, activity: status === 'done' && !start.privateRun ? 'Saving report' : undefined, activityLog: latest.activityLog, note: status === 'paused' ? pauseReason : undefined });
    latest = final;
    put(final);
    await flushLongRunStorage();
    void syncLongRunLedger(final);
    if (status === 'done' && !start.privateRun) {
      const reportPath = await saveReport(final);
      latest = syncChat({ ...final, activity: undefined, ...(reportPath ? { reportPath } : { note: 'Could not save report. Tap Save as Word to retry.' }) });
      put(latest);
      await flushLongRunStorage();
      void syncLongRunLedger(latest);
    }
    // Failed copied inputs must stay on disk for Retry failed.
    if (status === 'cancelled' || (status === 'done' && !final.units.some((u) => final.results[u.id]?.error))) await removeRunFiles(id);
  } catch (e) {
    // The engine does not throw; this is a failure outside it (the chat store, the disk). The run stays resumable.
    const failedRun = { ...latest, status: 'paused' as const, activity: undefined, note: `Stopped: ${String((e as Error)?.message ?? e).slice(0, 160)}. Tap Resume to try again.` };
    put(failedRun);
    void syncLongRunLedger(failedRun);
  } finally { driving.delete(id); }
}

/** A document of a run: its text (saved with the run), or the path of a file in a folder (opened when its turn comes). */
export type LongDoc = { name: string; text: string; sourceProjectId?: string } | { name: string; path: string; size: number };

/** Starts a run over the given documents. Says where its progress is shown. Throws a plain sentence when it cannot start. */
interface StartOptions { folder?: string; privateRun?: boolean; pauseOnPowerPressure?: boolean; saveDraft?: boolean }
async function prepareStart(options: StartOptions): Promise<RunRoute | undefined> {
  if (!useLongRuns.persist.hasHydrated()) await useLongRuns.persist.rehydrate();
  if (!useLongRuns.persist.hasHydrated()) throw new Error('Long Run storage is unavailable. Existing records have not been changed.');
  if (useLongRuns.getState().jobs.length >= MAX_LONG_RUNS) throw new Error('You have 20 saved long runs. Remove a finished run before starting another.');
  if (options.privateRun && !longRunEncryptionAvailable()) throw new Error('Private runs require Android device encryption.');
  return options.saveDraft ? undefined : runRoute(options.privateRun);
}
interface RunRoute { modelId: string; remote: boolean }
/** Where a long run's model is: chooseJobRoute decides, and a hosted model is picked only when allowRemote is on. Private runs never leave the phone. */
async function runRoute(privateRun?: boolean): Promise<RunRoute> {
  if (privateRun && !longRunEncryptionAvailable()) throw new Error('Private runs require Android device encryption.');
  const app = useAppStore.getState();
  const remoteId = !privateRun && require('../study/remoteAsk').remoteActive() ? useRemoteServerStore.getState().activeRemoteTextModelId : null;
  const route = chooseJobRoute({ job: 'long', config: useModelRouting.getState(), currentId: app.activeModelId, installedIds: app.downloadedModels.map((m) => m.id), remoteId });
  if (route.kind === 'remote') return { modelId: route.modelId, remote: true };
  if (route.kind === 'local') {
    const candidate = app.downloadedModels.find((m) => m.id === route.modelId);
    if (candidate) {
      const { activeModelService } = require('../services/activeModelService') as typeof import('../services/activeModelService');
      const { isModelReady } = require('../services/engines') as typeof import('../services/engines');
      const outcome = await applyLocalRoute({
        load: () => activeModelService.loadTextModel(candidate.id, undefined, { preserveSelection: true }),
        stillCurrent: () => true,
        ready: () => isModelReady(candidate),
        select: () => useAppStore.getState().setActiveModelId(candidate.id),
      });
      if (outcome === 'switched') return { modelId: candidate.id, remote: false };
    }
  }
  const modelId = app.activeModelId || app.downloadedModels[0]?.id;
  if (!modelId) throw new Error('Set up an AI model first, then start a long run.');
  return { modelId, remote: false };
}

function assertSources(ids: string[]): void {
  if (ids.some(id => !useProjectStore.getState().projects.some(p => p.id === id && !p.pinVerifier && !p.protectedBlob))) {
    throw new Error('A source project is protected or no longer available. Choose unprotected documents again.');
  }
}

async function prepareUnits(jobId: string, docs: LongDoc[], options: { privateRun?: boolean; prefix?: string } = {}): Promise<LongJob['units']> {
  const { privateRun, prefix } = options;
  const units: LongJob['units'] = [];
  const seenText = new Map<string, string>();
  const seenPath = new Map<string, string>();
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const id = prefix ? `${prefix}-${i}` : `u${i}`;
    const seen = 'path' in doc ? seenPath : seenText;
    const input = 'path' in doc ? doc.path : doc.text;
    const duplicateOf = seen.get(input);
    if (!duplicateOf) seen.set(input, id);
    const duplicate = duplicateOf ? { duplicateOf } : {};
    units.push('path' in doc ? { id, name: doc.name, path: doc.path, chars: doc.size, origin: 'file', ...duplicate } : { id, name: doc.name, path: await writeUnitText(jobId, id, { text: doc.text, privateRun }), chars: doc.text.length, ...duplicate });
  }
  return units;
}

export async function startLongRun(instruction: string, docs: LongDoc[], folderOrOptions?: string | StartOptions): Promise<{ jobId: string; conversationId: string }> {
  const options = typeof folderOrOptions === 'string' ? { folder: folderOrOptions } : folderOrOptions ?? {};
  if (!options.saveDraft && !instruction.trim()) throw new Error('Say what to do with the documents.');
  if (!options.saveDraft && !docs.length) throw new Error('Choose at least one document.');
  if (options.saveDraft && !instruction.trim() && !docs.length) throw new Error('Enter an instruction or choose documents to save a draft.');
  if (starting) throw new Error('A long run is already being prepared.');
  const jobId = localUniqueId('lr');
  const sourceProjectIds = [...new Set(docs.flatMap(doc => 'sourceProjectId' in doc && doc.sourceProjectId ? [doc.sourceProjectId] : []))];
  starting = true;
  let inserted = false;
  try {
    const route = await prepareStart(options);
    assertSources(sourceProjectIds);
    const units = await prepareUnits(jobId, docs, { privateRun: options.privateRun });
    assertSources(sourceProjectIds);
    const { conversationId, progressMessageId } = options.privateRun || !route ? { conversationId: '', progressMessageId: '' } : openRunChat(route.modelId, instruction, { docs, folder: options.folder });
    const job: LongJob = { id: jobId, instruction: instruction.trim(), units, results: {}, posted: [], status: options.saveDraft ? 'paused' : 'running', savedDraft: options.saveDraft || undefined, note: options.saveDraft ? 'Saved draft. Start when ready.' : undefined, conversationId, progressMessageId, privateRun: options.privateRun, routeRemote: route?.remote || undefined, pauseOnPowerPressure: options.pauseOnPowerPressure, startedAt: Date.now(), sourceProjectIds, folder: options.folder };
    put(job);
    inserted = true;
    await flushLongRunStorage();
    if (!options.saveDraft) {
      driving.set(jobId, { stop: false, cancel: false });
      void drive(jobId);
    }
    return { jobId, conversationId };
  } catch (error) {
    if (inserted) useLongRuns.getState().remove(jobId);
    await removeRunFiles(jobId);
    throw error;
  } finally { starting = false; }
}

function openRunChat(modelId: string, instruction: string, { docs, folder }: { docs: readonly { name: string }[]; folder?: string }) {
  const chat = useChatStore.getState();
  const conversationId = chat.createConversation(modelId, `Long run: ${instruction.trim().slice(0, 40)}`);
  const where = folder ? ` from ${folder}` : '';
  chat.addMessage(conversationId, { role: 'user', content: `${instruction.trim()}\n\n${docs.length} documents${where}: ${docs.slice(0, 8).map(d => d.name).join(', ')}${docs.length > 8 ? ', ...' : ''}` });
  const progressMessageId = chat.addMessage(conversationId, { role: 'assistant', content: 'Starting the long run…' }).id;
  return { conversationId, progressMessageId };
}

/** A saved plan needs no model and creates no chat until the user starts it. */
export function saveLongRunDraft(instruction: string, docs: LongDoc[], options: StartOptions = {}) {
  return startLongRun(instruction, docs, { ...options, saveDraft: true });
}
/** Edit a paused plan without rewriting any completed document. */
export async function editLongRun(id: string, edit: LongRunPlanEdit, docs: LongDoc[] = []): Promise<void> {
  const job = useLongRuns.getState().jobs.find(j => j.id === id);
  if (!job || job.status !== 'paused' || driving.has(id) || editing.has(id)) throw new Error('Wait until the run is fully paused before editing.');
  if (!useLongRuns.persist.hasHydrated()) throw new Error('Long Run storage is still opening.');
  editing.add(id);
  let changed = false;
  try {
    const sourceProjectIds = [...new Set(docs.flatMap(doc => 'sourceProjectId' in doc && doc.sourceProjectId ? [doc.sourceProjectId] : []))];
    assertSources(sourceProjectIds);
    const units = await prepareUnits(id, docs, { privateRun: job.privateRun, prefix: localUniqueId('unit') });
    assertSources(sourceProjectIds);
    const next = reviseLongRunPlan(job, edit, { units, sourceProjectIds });
    changed = true;
    put(next);
    await flushLongRunStorage();
    put(syncChat(next));
    await flushLongRunStorage();
  } catch (error) {
    if (changed) { put(job); await flushLongRunStorage().catch(() => undefined); }
    throw error;
  } finally { editing.delete(id); }
}
async function beginSavedDraft(job: LongJob): Promise<void> {
  editing.add(job.id);
  let newChatId = '';
  try {
    assertRunnablePlan(job);
    assertSources(job.sourceProjectIds ?? []);
    const route = await runRoute(job.privateRun);
    await flushLongRunStorage();
    assertSources(job.sourceProjectIds ?? []);
    const chat = job.privateRun ? { conversationId: '', progressMessageId: '' } : openRunChat(route.modelId, job.instruction, { docs: job.units, folder: job.folder });
    newChatId = chat.conversationId;
    const next: LongJob = { ...job, ...chat, routeRemote: route.remote || undefined, savedDraft: undefined, status: 'running', note: undefined, startedAt: Date.now() };
    put(next);
    await flushLongRunStorage();
    driving.set(job.id, { stop: false, cancel: false });
    void drive(job.id);
  } catch (error) {
    if (newChatId) useChatStore.getState().deleteConversation(newChatId);
    put({ ...job, note: `Could not start: ${(error as Error).message}` });
    await flushLongRunStorage().catch(() => undefined);
  } finally { editing.delete(job.id); }
}
/** Remove only a still-pending document using the current saved instruction. */
export async function removePendingLongRunUnit(id: string, unitId: string): Promise<void> {
  const job = useLongRuns.getState().jobs.find(j => j.id === id);
  if (!job) throw new Error('This run is no longer available.');
  await editLongRun(id, { instruction: job.instruction, removeUnitIds: [unitId] });
}
/** Carries on a paused run (the person paused it, or the app was closed). */
export function resumeLongRun(id: string): void {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || job.status !== 'paused' || driving.has(id) || editing.has(id)) return;
  if (job.savedDraft) { void beginSavedDraft(job); return; }
  try {
    // The run keeps the route it was started with (job.routeRemote); it only needs a model on the phone or the hosted one it was given.
    const app = useAppStore.getState();
    if (!job.routeRemote && !app.activeModelId && !app.downloadedModels[0]) throw new Error('Set up an AI model first, then start a long run.');
    if (job.privateRun && !longRunEncryptionAvailable()) throw new Error('Private runs require Android device encryption.');
    assertSources(job.sourceProjectIds ?? []);
  } catch (error) { put({ ...job, note: (error as Error).message }); return; }
  const unreadable = new Set(job.units.filter((u) => job.results[u.id]?.unreadable).map((u) => u.id));
  put({ ...job, ...(unreadable.size ? { closingPasses: undefined, overview: undefined, conflicts: undefined, glossary: undefined, reportPath: undefined } : {}), status: 'running', note: undefined, results: Object.fromEntries(Object.entries(job.results).filter(([k]) => !unreadable.has(k))), posted: job.posted.filter((k) => !unreadable.has(k) && (!unreadable.size || !['overview', 'conflicts', 'glossary'].includes(k))) });
  driving.set(id, { stop: false, cancel: false });
  void drive(id);
}

/**
 * Tries again every document that failed (a file that could not be opened, an AI that gave no answer), then rewrites the overview, conflicts
 * and glossary. Works on a finished run, so a folder of hundreds of files does not need starting over for a few bad ones.
 */
export function retryFailedLongRun(id: string, onlyUnitId?: string): void {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || job.status !== 'done' || driving.has(id)) return;
  const bad = new Set(job.units.filter((u) => job.results[u.id]?.error && (!onlyUnitId || u.id === onlyUnitId)).map((u) => u.id));
  if (!bad.size) return;
  put({ ...job, status: 'paused', activity: undefined, closingPasses: undefined, reportPath: undefined, results: Object.fromEntries(Object.entries(job.results).filter(([k]) => !bad.has(k))), posted: job.posted.filter((k) => !bad.has(k) && !['overview', 'conflicts', 'glossary'].includes(k)), overview: undefined, conflicts: undefined, glossary: undefined });
  resumeLongRun(id);
}

/** Reorder only pending items of a paused run. Completed results retain their identity. */
export function movePendingLongRunUnit(id: string, unitId: string, direction: -1 | 1): void {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || job.status !== 'paused' || driving.has(id) || editing.has(id) || job.results[unitId]) return;
  const pending = job.units.filter((u) => !job.results[u.id]);
  const i = pending.findIndex((u) => u.id === unitId);
  const next = i + direction;
  if (i < 0 || next < 0 || next >= pending.length) return;
  [pending[i], pending[next]] = [pending[next], pending[i]];
  let p = 0;
  put({ ...job, units: job.units.map((u) => job.results[u.id] ? u : pending[p++]) });
}

/** Queues a steering instruction for the next safe checkpoint between documents or closing passes. */
export function steerLongRun(id: string, text: string): boolean {
  const clean = text.trim().slice(0, 600);
  if (!clean) return false;
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || (job.status !== 'running' && job.status !== 'paused')) return false;
  put({ ...job, steering: [...(job.steering ?? []), clean].slice(-10) });
  return true;
}

/** Stops after the document being read; everything done so far is kept. */
export function pauseLongRun(id: string): void { const f = driving.get(id); if (f) f.stop = true; }

/** Work center control bridge for a long run: pause, resume, stop or retry the real run, not only its ledger copy. */
export function runLongRunControl(id: string, kind: 'pause' | 'resume' | 'stop' | 'retry'): void {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job) return;
  if (kind === 'pause') { pauseLongRun(id); return; }
  if (kind === 'stop') { cancelLongRun(id); return; }
  if (kind === 'retry') { if (job.status === 'done') retryFailedLongRun(id); else resumeLongRun(id); return; }
  resumeLongRun(id);
}

/** Stops for good. A run that is not being driven (paused earlier) is cancelled at once. */
export function cancelLongRun(id: string): void {
  if (editing.has(id)) return;
  const f = driving.get(id);
  if (f) { f.stop = true; f.cancel = true; return; }
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job || job.status === 'done' || job.status === 'cancelled') return;
  const cancelled = syncChat({ ...job, status: 'cancelled', savedDraft: undefined, note: undefined });
  put(cancelled);
  void syncLongRunLedger(cancelled);
  void removeRunFiles(id);
}

export function removeLongRun(id: string): void {
  if (driving.has(id) || editing.has(id)) return;
  cancelLongRun(id); useLongRuns.getState().remove(id); void removeRunFiles(id); void removeDocumentIndexes(id);
}

/** Protected projects must not be copied into the unencrypted Long Run store. */
export async function projectDocuments(projectId: string): Promise<Array<{ name: string; text: string; sourceProjectId: string }>> {
  const checkProtection = () => {
    if (useProjectStore.getState().projects.some((p) => p.id === projectId && p.pinVerifier)) throw new Error('Long Run does not yet support PIN-protected projects. Use the protected project itself to keep its documents private.');
  };
  checkProtection();
  const { ragService } = require('../services/rag');
  const docs = (await ragService.getDocumentsByProject(projectId)).filter((d: { enabled?: number }) => d.enabled !== 0);
  const out: Array<{ name: string; text: string; sourceProjectId: string }> = [];
  for (const d of docs) { checkProtection(); out.push({ name: d.name, text: await ragService.readDocumentText(projectId, d.id), sourceProjectId: projectId }); }
  checkProtection();
  return out;
}

/** A file name in `dir` that is free: "Long run report 2026-12-01.docx", then "... (2).docx". */
async function freeName(dir: string, ext: string): Promise<string> {
  const day = localDay();
  for (let n = 1; ; n += 1) {
    const name = `${REPORT_NAME} ${day}${n > 1 ? ' ('.concat(String(n), ')') : ''}`;
    if (!(await RNFS.exists(`${dir}/${name}.${ext}`)) && !(await RNFS.exists(`${dir}/${name}.docx`))) return name;
  }
}

/** Writes the report as a Word file and a Markdown copy into `dir`. Returns the Word file's path. */
async function writeReport(job: LongJob, dir: string): Promise<string> {
  const name = await freeName(dir, 'docx');
  // A report is written by a background run, so it has no one to ask: it uses the professional look.
  const cached: string = await require('../services/docxExport').writeDocx(REPORT_NAME, reportMarkdown(job), 'professional');
  await RNFS.copyFile(cached, `${dir}/${name}.docx`);
  await RNFS.writeFile(`${dir}/${name}.md`, reportMarkdown(job), 'utf8');
  return `${dir}/${name}.docx`;
}

/**
 * Saves the run's report as a new file: in the folder the run read from, or in the Atlas folder when it read no folder or the folder cannot
 * be written to (a read-only share). Returns the path, or undefined with the run left as it was when neither can be written.
 */
export async function saveReport(job: LongJob): Promise<string | undefined> {
  const work = reportTail.then(() => saveReportOnce(job));
  reportTail = work.catch(() => undefined);
  return work;
}

async function saveReportOnce(job: LongJob): Promise<string | undefined> {
  const atlas = async () => require('../atlasTools/deviceTools').workspaceDir() as Promise<string>;
  if (job.folder) { try { return await writeReport(job, job.folder); } catch (skippedError) { /* the folder is read-only: the Atlas folder takes it */ logIgnored('service.ts line 393')(skippedError); } }
  try { return await writeReport(job, await atlas()); } catch { return undefined; }
}

/** Shares the saved report (writing it first when the run has none yet). Returns the file. */
export async function exportLongRun(id: string): Promise<string> {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job) throw new Error('This run is not available any more.');
  if (job.privateRun) throw new Error('Private runs do not export unencrypted reports. View the results inside Atlantis.');
  if (driving.has(id) || job.status !== 'done') throw new Error('Wait until the run has finished saving its report.');
  let file = job.reportPath;
  if (!file || !(await RNFS.exists(file))) {
    file = await saveReport(job);
    if (!file) throw new Error('There was nowhere to save the file.');
    put({ ...job, reportPath: file });
  }
  await require('../utils/shareItem').shareItem({ title: REPORT_NAME, file });
  return file;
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
  if (mayWriteRunChat(job)) chat.addMessage(job.conversationId, { role: 'user', content: q });
  const near = require('../services/rag/lexicalRank').lexicalRank(q, chunks, SUMMARIES_PER_QUESTION) as typeof chunks;
  // Long documents keep a durable chunk index with exact character ranges, so a fact near the end is found and cited.
  const passages = await retrieveDocumentPassages({ jobId: id, units: job.units, query: q, privateRun: !!job.privateRun });
  const parts = [...near.map((c) => `${c.name} (summary):\n${c.content}`), ...passages.map(formatPassage)];
  let answer: string;
  if (!parts.length) answer = 'I could not find anything about that in this run. Try words that appear in the document.';
  else {
    const evidence = parts.join('\n\n');
    try {
      answer = (await model('Answer using ONLY the evidence given. Name the document each fact comes from; for document passages give the part or character range too. If the evidence does not cover the question, say so. Never invent facts.', `${evidence}\n\nQuestion: ${q}`, { label: 'Answering from the run', localOnly: job.privateRun, remoteAllowed: !!job.routeRemote })).trim();
    } catch (e) { answer = `The AI could not answer: ${String((e as Error)?.message ?? e).slice(0, 160)}`; }
  }
  if (mayWriteRunChat(job)) chat.addMessage(job.conversationId, { role: 'assistant', content: answer });
  return answer;
}

// The tool layer reaches these through the leaf bridge, so importing tools never pulls the Long run engine into a cycle.
registerLongRunActions({ projectDocuments, startLongRun });
