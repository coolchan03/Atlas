import * as live from '../services/progress/liveProgress';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { holdScreenAwake, releaseScreenAwake } from '../atlasTools/runtimePower';
import { nextTimeOfDay } from '../schedule/due';
import type { Limit } from './plan';

/**
 * Overnight plan: an ordered list of work the app does while it stays open. The engine runs one step at a time and records what
 * finished. A step can wait for a time of day, and can stop at its time budget or level count. Stop ends the run after the step in
 * progress has been stopped; finished work is kept. The plan and each step's state are saved, so a plan survives a restart.
 * The engine owns the state; the store is a read-only projection of it for the screen.
 */
export interface Clock { hour: number; minute: number }

interface StepBase { id: string; label: string; limit?: Limit; notBefore?: Clock }

export type OvernightStep = StepBase & (
  | { kind: 'briefing' }
  | { kind: 'course'; courseId: string; keys: string[] }
  | { kind: 'longrun'; jobId: string }
  | { kind: 'summaries'; projectId: string }
  | { kind: 'book'; runId: string }
  | { kind: 'vacation'; language: string }
  | { kind: 'miniapp'; name: string; brief: string }
  | { kind: 'code'; task: string }
  | { kind: 'prompt'; name: string; instructions: string }
  | { kind: 'chat'; conversationId: string; instruction: string }
  | { kind: 'social'; name: string; brief: string; platforms?: string; weeks?: number; startDate?: string; projectId?: string }
  | { kind: 'compact' });

export type StepState = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
export type RunState = 'idle' | 'running' | 'stopping' | 'done' | 'stopped';

export interface StepView { id: string; label: string; state: StepState; detail: string; /** How many times this step was retried after a temporary model failure. */ retries?: number }
export interface OvernightView { status: RunState; plan: OvernightStep[]; steps: StepView[]; /** Why the whole plan could not start, such as the text model failing to load. */ error?: string }

/** Where an overnight run's live steps are kept, so the card can show what the running step is doing. */
export const OVERNIGHT_PROGRESS = 'overnight';

/** The work each step kind does. The real ones live in actions.ts; the screen's tests pass fakes for the model calls only. */
export interface OvernightActions {
  briefing(): Promise<void>;
  course(step: Extract<OvernightStep, { kind: 'course' }>): Promise<number>;
  longRun(step: Extract<OvernightStep, { kind: 'longrun' }>): Promise<'done' | 'paused' | 'cancelled'>;
  /** Summarises every document of a project, as one Long run. */
  summaries(step: Extract<OvernightStep, { kind: 'summaries' }>): Promise<'done' | 'paused' | 'cancelled'>;
  /** Writes or carries on writing a book. Resolves with how it ended. */
  book(step: Extract<OvernightStep, { kind: 'book' }>): Promise<'done' | 'paused' | 'failed'>;
  /** Writes the trip word list of a language, with the model. Returns how many words were new. */
  vacation(step: Extract<OvernightStep, { kind: 'vacation' }>): Promise<number>;
  /** Builds a mini-app page from its brief. Resolves with what to tell the person; rejects when no page was written. */
  miniapp(step: Extract<OvernightStep, { kind: 'miniapp' }>): Promise<string>;
  /** Runs a coding task with the coding agent and keeps the result as a chat. Resolves with its first line. Optional: older fakes leave it out. */
  code?(step: Extract<OvernightStep, { kind: 'code' }>): Promise<string>;
  /** Runs a free-text AI task and keeps its answer as a chat. Optional: older fakes leave it out. */
  prompt?(step: Extract<OvernightStep, { kind: 'prompt' }>): Promise<string>;
  /** Adds a follow-up instruction and answer to an existing chat. Optional: older fakes leave it out. */
  chat?(step: Extract<OvernightStep, { kind: 'chat' }>): Promise<string>;
  /** Builds a social media posting schedule and saves it as a project document or chat. Optional: older fakes leave it out. */
  social?(step: Extract<OvernightStep, { kind: 'social' }>): Promise<string>;
  /** Loads the text model once before the first step. Optional: older fakes leave it out. */
  prepare?(): Promise<void>;
  /** Suggests the chats to compact and keeps them for approval. Returns how many were suggested; compacts nothing. */
  compact(): Promise<number>;
  /** Stops whatever the step is doing. A briefing cannot be cut short, so it finishes before the run ends. */
  stopStep(step: OvernightStep): void;
}

const EMPTY: OvernightView = { status: 'idle', plan: [], steps: [] };

export const useOvernight = create<OvernightView>()(persist(() => EMPTY, {
  name: 'atlas-overnight-plan',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ status: s.status, plan: s.plan, steps: s.steps, ...(s.error ? { error: s.error } : {}) }),
  // A run that was still going when the app closed has no driver now: it comes back stopped, and the step that was running is waiting again.
  merge: (saved, current) => {
    const p = saved as Partial<OvernightView> | undefined;
    const wasRunning = p?.status === 'running' || p?.status === 'stopping';
    return {
      ...current,
      plan: p?.plan ?? [],
      ...(p?.error ? { error: p.error } : {}),
      status: wasRunning ? 'stopped' : (p?.status ?? 'idle'),
      steps: (p?.steps ?? []).map((s) => (s.state === 'running' ? { ...s, state: 'waiting' as const, detail: 'The app closed during this step.' } : s)),
    };
  },
}));

let stopRequested = false;
let current: OvernightStep | null = null;
let running = false;

const project = (status: RunState, steps: StepView[], error?: string) => useOvernight.setState({ status, steps, ...(error !== undefined ? { error } : {}) });

const setStep = (steps: StepView[], id: string, patch: Partial<StepView>): StepView[] =>
  steps.map((s) => (s.id === id ? { ...s, ...patch } : s));

const clockText = (c: Clock) => `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;

const WAIT_CHECK_MS = 15_000;

/**
 * Waits for the next time of day the clock reads (today if it is still ahead, otherwise tomorrow). Resolves true when the time comes,
 * or false as soon as the run is stopped.
 */
export async function waitUntil(clock: Clock, stopped: () => boolean): Promise<boolean> {
  const target = nextTimeOfDay(clock.hour, clock.minute, Date.now());
  while (Date.now() < target) {
    if (stopped()) return false;
    await new Promise((resolve) => setTimeout(resolve, Math.min(WAIT_CHECK_MS, target - Date.now())));
  }
  return !stopped();
}

function describeFailure(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'The step could not be finished.';
}

/** Starts a new plan: runs its steps in order. A failed step is recorded and the run goes on with the next one. */
export function runOvernight(steps: OvernightStep[], actions: OvernightActions): Promise<void> {
  useOvernight.setState({ plan: steps });
  const views: StepView[] = steps.map((s) => ({ id: s.id, label: s.label, state: 'waiting', detail: '' }));
  return drive(steps, views, actions);
}

/** Runs the steps of the last plan that did not finish (waiting, failed or skipped). Steps that finished stay as they were. */
export function resumeOvernight(actions: OvernightActions): Promise<void> {
  const { plan, steps: before } = useOvernight.getState();
  const previous = new Map(before.map((v) => [v.id, v]));
  const unfinished = plan.filter((s) => previous.get(s.id)?.state !== 'done');
  if (!unfinished.length) return Promise.resolve();
  const ids = new Set(unfinished.map((s) => s.id));
  // Rebuild the view from the saved plan, so a step saved without a view is run and shown too.
  const views: StepView[] = plan.map((s) => {
    const old = previous.get(s.id);
    if (!old) return { id: s.id, label: s.label, state: 'waiting', detail: '' };
    return ids.has(s.id) ? { ...old, state: 'waiting' as const, detail: '', retries: 0 } : old;
  });
  return drive(unfinished, views, actions);
}

/** Whether the last plan has steps that have not finished (so Resume has something to do). */
export function hasUnfinishedSteps(view: OvernightView): boolean {
  return view.plan.some((s) => view.steps.find((v) => v.id === s.id)?.state !== 'done');
}

/** Errors that mean the text model was not ready yet, rather than a bad job. */
const MODEL_FAILURE = /model.{0,40}(not loaded|not available|not ready|failed to load|could not be loaded|busy|loading)|no model (?:is )?loaded|load(?:ing)? (?:the )?model/i;

/** How many times one step may be retried after a temporary model failure. */
const MAX_TRANSIENT_RETRIES = 1;

/** Steps that change something the person sees (chats, documents, pages, runs). They must never run twice for one failure. */
const NON_RETRYABLE_KINDS: ReadonlySet<OvernightStep['kind']> = new Set(['chat', 'social', 'prompt', 'miniapp', 'longrun', 'summaries', 'book', 'code']);

/** True when an error is a temporary model problem that a reload can fix, not a permanent failure of the work itself. */
export function isTransientModelFailure(error: string): boolean {
  return MODEL_FAILURE.test(error);
}

/** Only a temporary model failure on a step that is safe to run again is retried. */
export function isRetryEligible(step: OvernightStep, error: string): boolean {
  return isTransientModelFailure(error) && !NON_RETRYABLE_KINDS.has(step.kind);
}

/** Note added to a failed step so the history shows whether it will be retried and why not. */
function failureDetail(step: OvernightStep, error: string, state: { retries: number; canRetry: boolean }): string {
  if (!isTransientModelFailure(error)) return error;
  if (NON_RETRYABLE_KINDS.has(step.kind)) return `${error} Not retried: this step must not run twice.`;
  if (state.retries >= MAX_TRANSIENT_RETRIES) return `${error} Failed again after ${state.retries} retr${state.retries === 1 ? 'y' : 'ies'}.`;
  return state.canRetry ? `${error} Will retry once after reloading the model.` : `${error} Not retried: the model cannot be reloaded here.`;
}

/** Loads the model once before the plan. Returns a clear plan-level error, or undefined when ready. */
async function prepareModel(actions: OvernightActions): Promise<string | undefined> {
  if (!actions.prepare) return undefined;
  try {
    await actions.prepare();
    return undefined;
  } catch (e) {
    const message = describeFailure(e);
    return /^the text model could not be loaded/i.test(message) ? message : `The text model could not be loaded: ${message}`;
  }
}

async function drive(steps: OvernightStep[], initial: StepView[], actions: OvernightActions): Promise<void> {
  if (running) return;
  running = true;
  stopRequested = false;
  // The screen stays on for the whole run, so a plan left open all night is not suspended between its steps.
  holdScreenAwake('overnight-plan');
  let views = initial;
  project('running', views, undefined);
  live.beginRun(OVERNIGHT_PROGRESS, 'Starting the plan');
  // Load the model once, before any step starts. If that fails, the plan stops with one clear reason and no step is marked failed.
  const preloadError = await prepareModel(actions);
  if (preloadError) {
    views = views.map((v) => (v.state === 'waiting' ? { ...v, state: 'waiting' as const, detail: 'Not started: the text model could not be loaded.' } : v));
    live.endRun(OVERNIGHT_PROGRESS, { left: views.filter((v) => v.state !== 'done').map((v) => v.label), stopped: preloadError });
    releaseScreenAwake('overnight-plan');
    current = null;
    running = false;
    project('stopped', views, preloadError);
    return;
  }
  try {
    // Errors of the first pass, by step index. Used to decide which steps may be retried.
    const failed = new Map<number, string>();
    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index];
      if (stopRequested) {
        views = setStep(views, step.id, { state: 'skipped', detail: 'Not started: the run was stopped.' });
        project('stopping', views);
        continue;
      }
      current = step;
      if (step.notBefore) {
        views = setStep(views, step.id, { state: 'waiting', detail: `Waiting until ${clockText(step.notBefore)}.` });
        project('running', views);
        if (!(await waitUntil(step.notBefore, () => stopRequested))) {
          views = setStep(views, step.id, { state: 'skipped', detail: 'Not started: the run was stopped.' });
          current = null;
          project('stopping', views);
          continue;
        }
      }
      const outcome = await runStepView(step, actions, { views, canRetry: !!actions.prepare });
      views = outcome.views;
      if (outcome.error) failed.set(index, outcome.error);
      current = null;
      project(stopRequested ? 'stopping' : 'running', views);
    }
    const retried = await retryTransientSteps({ steps, failed, views, actions });
    views = retried.views;
    if (retried.error) project('running', views, retried.error);
  } finally {
    releaseScreenAwake('overnight-plan');
    const state = useOvernight.getState();
    live.endRun(OVERNIGHT_PROGRESS, {
      left: views.filter((v) => v.state !== 'done').map((v) => v.label),
      ...(stopRequested ? { stopped: 'The run was stopped.' } : {}),
    });
    current = null;
    running = false;
    project(stopRequested ? 'stopped' : 'done', views, state.error);
  }
}

/**
 * Reloads the model and retries ONLY the steps whose failure was a temporary model problem and that are safe to run
 * again. Permanent failures and steps with side effects stay failed. Returns the updated views and a model error, if any.
 */
async function retryTransientSteps(input: { steps: OvernightStep[]; failed: Map<number, string>; views: StepView[]; actions: OvernightActions }): Promise<{ views: StepView[]; error?: string }> {
  const { steps, failed, actions } = input;
  let views = input.views;
  const retryable = [...failed.entries()]
    .filter(([index, error]) => isRetryEligible(steps[index], error) && (useOvernight.getState().steps.find((v) => v.id === steps[index].id)?.retries ?? 0) < MAX_TRANSIENT_RETRIES)
    .map(([index]) => index);
  if (!retryable.length || !actions.prepare || stopRequested) return { views };
  const retryError = await prepareModel(actions);
  if (retryError) {
    // The model could not be reloaded: keep the retryable steps failed and say why they were not retried.
    for (const index of retryable) {
      const step = steps[index];
      const previous = useOvernight.getState().steps.find((v) => v.id === step.id);
      if (previous?.state === 'failed') {
        views = setStep(views, step.id, { detail: `${previous.detail.replace(/ Will retry once after reloading the model\.$/, '')} Not retried: the model could not be reloaded.` });
      }
    }
    return { views, error: retryError };
  }
  for (const index of retryable) {
    if (stopRequested) break;
    const step = steps[index];
    const attempt = (useOvernight.getState().steps.find((v) => v.id === step.id)?.retries ?? 0) + 1;
    views = setStep(views, step.id, { state: 'running', detail: `Retrying after a model problem (retry ${attempt}).`, retries: attempt });
    project('running', views);
    current = step;
    const outcome = await runStepView(step, actions, { views, retries: attempt });
    views = outcome.views;
    current = null;
    project(stopRequested ? 'stopping' : 'running', views);
  }
  return { views };
}

interface StepRunState { views: StepView[]; retries?: number; canRetry?: boolean }

/** Runs one step and records its result in the views. Returns the error text too, so the caller can retry model failures. */
async function runStepView(step: OvernightStep, actions: OvernightActions, state: StepRunState): Promise<{ views: StepView[]; error?: string }> {
  const { retries = 0, canRetry = true } = state;
  let views = setStep(state.views, step.id, { state: 'running', detail: '', retries });
  project('running', views);
  const stepId = live.startStep(OVERNIGHT_PROGRESS, step.label);
  try {
    const raw = await runStep(step, actions);
    const detail = retries > 0 ? `${raw} (Succeeded after ${retries} retr${retries === 1 ? 'y' : 'ies'}.)` : raw;
    views = setStep(views, step.id, { state: 'done', detail, retries });
    live.endStep(OVERNIGHT_PROGRESS, stepId, { ok: true, why: raw.split('\n')[0].slice(0, 160) });
    return { views };
  } catch (e) {
    const error = describeFailure(e);
    views = setStep(views, step.id, { state: 'failed', detail: failureDetail(step, error, { retries, canRetry }), retries });
    live.endStep(OVERNIGHT_PROGRESS, stepId, { ok: false, why: error.split('\n')[0].slice(0, 160) });
    return { views, error };
  }
}

/** Runs one step. A time budget stops it when it runs out; that is a normal end, not a failure: finished work is kept and the rest waits. */
async function runStep(step: OvernightStep, actions: OvernightActions): Promise<string> {
  const minutes = step.limit?.minutes;
  let timedOut = false;
  const timer = minutes ? setTimeout(() => { timedOut = true; actions.stopStep(step); }, minutes * 60_000) : undefined;
  try {
    const detail = await doStep(step, actions);
    return timedOut ? `Time limit reached. ${detail}` : detail;
  } catch (e) {
    if (timedOut) return `Time limit reached (${minutes} min). It can be resumed later.`;
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type TextStep = Extract<OvernightStep, { kind: 'code' | 'miniapp' | 'prompt' | 'chat' | 'social' }>;
const TEXT_STEP_KINDS: ReadonlySet<OvernightStep['kind']> = new Set(['code', 'miniapp', 'prompt', 'chat', 'social']);
function isTextStep(step: OvernightStep): step is TextStep {
  return TEXT_STEP_KINDS.has(step.kind);
}

/** The steps whose action says what it made in words: a coding task, a prompt, a chat follow-up, a social schedule and a mini-app. */
function textStep(step: TextStep, actions: OvernightActions): Promise<string> {
  if (step.kind === 'miniapp') return actions.miniapp(step);
  if (step.kind === 'prompt') return actions.prompt ? actions.prompt(step) : Promise.reject(new Error('AI prompt steps are not available here.'));
  if (step.kind === 'chat') return actions.chat ? actions.chat(step) : Promise.reject(new Error('Continue-chat steps are not available here.'));
  if (step.kind === 'social') return actions.social ? actions.social(step) : Promise.reject(new Error('Social schedule steps are not available here.'));
  if (!actions.code) return Promise.reject(new Error('Coding steps are not available here.'));
  return actions.code(step);
}

async function doStep(step: OvernightStep, actions: OvernightActions): Promise<string> {
  if (step.kind === 'briefing') { await actions.briefing(); return 'Briefing ready.'; }
  if (step.kind === 'course') {
    const written = await actions.course({ ...step, keys: step.keys.slice(0, step.limit?.count ?? step.keys.length) });
    return `${written} level${written === 1 ? '' : 's'} written.`;
  }
  if (step.kind === 'compact') {
    const suggested = await actions.compact();
    return suggested ? `${suggested} chat${suggested === 1 ? '' : 's'} waiting for your approval.` : 'No chats need compacting.';
  }
  if (step.kind === 'book') {
    const ended = await actions.book(step);
    if (ended === 'done') return 'Book finished. The stages are saved as project documents.';
    throw new Error(ended === 'failed' ? 'The book stopped with an error. Open it to see why, then run it again.' : 'The book was paused. Run it again to carry on.');
  }
  if (isTextStep(step)) return (await textStep(step, actions)).split('\n')[0];
  if (step.kind === 'vacation') {
    const added = await actions.vacation(step);
    return added ? `${added} new word${added === 1 ? '' : 's'} saved.` : 'Already saved.';
  }
  const outcome = step.kind === 'summaries' ? await actions.summaries(step) : await actions.longRun(step);
  if (outcome === 'done') return step.kind === 'summaries' ? 'Document summaries finished.' : 'Long run finished.';
  if (outcome === 'cancelled') throw new Error('The Long run was cancelled.');
  throw new Error('The Long run was paused. Resume it to finish.');
}

/** Ends the run: the step in progress is stopped, and no further step starts. */
export function stopOvernight(actions: OvernightActions): void {
  if (!running) return;
  stopRequested = true;
  project('stopping', useOvernight.getState().steps);
  if (current) actions.stopStep(current);
}

/** Test-only: returns the engine to its idle state. */
export function resetOvernightForTests(): void {
  stopRequested = false;
  current = null;
  running = false;
  useOvernight.setState(EMPTY);
}
