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
  | { kind: 'compact' });

export type StepState = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
export type RunState = 'idle' | 'running' | 'stopping' | 'done' | 'stopped';

export interface StepView { id: string; label: string; state: StepState; detail: string }
export interface OvernightView { status: RunState; plan: OvernightStep[]; steps: StepView[] }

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
  partialize: (s) => ({ status: s.status, plan: s.plan, steps: s.steps }),
  // A run that was still going when the app closed has no driver now: it comes back stopped, and the step that was running is waiting again.
  merge: (saved, current) => {
    const p = saved as Partial<OvernightView> | undefined;
    const wasRunning = p?.status === 'running' || p?.status === 'stopping';
    return {
      ...current,
      plan: p?.plan ?? [],
      status: wasRunning ? 'stopped' : (p?.status ?? 'idle'),
      steps: (p?.steps ?? []).map((s) => (s.state === 'running' ? { ...s, state: 'waiting' as const, detail: 'The app closed during this step.' } : s)),
    };
  },
}));

let stopRequested = false;
let current: OvernightStep | null = null;
let running = false;

const project = (status: RunState, steps: StepView[]) => useOvernight.setState({ status, steps });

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
  const unfinished = plan.filter((s) => before.find((v) => v.id === s.id)?.state !== 'done');
  const ids = new Set(unfinished.map((s) => s.id));
  const views = before.map((v) => (ids.has(v.id) ? { ...v, state: 'waiting' as const, detail: '' } : v));
  return drive(unfinished, views, actions);
}

/** Whether the last plan has steps that have not finished (so Resume has something to do). */
export function hasUnfinishedSteps(view: OvernightView): boolean {
  return view.plan.some((s) => view.steps.find((v) => v.id === s.id)?.state !== 'done');
}

async function drive(steps: OvernightStep[], initial: StepView[], actions: OvernightActions): Promise<void> {
  if (running) return;
  running = true;
  stopRequested = false;
  // The screen stays on for the whole run, so a plan left open all night is not suspended between its steps.
  holdScreenAwake('overnight-plan');
  let views = initial;
  project('running', views);
  live.beginRun(OVERNIGHT_PROGRESS, 'Starting the plan');
  try {
    for (const step of steps) {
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
      views = setStep(views, step.id, { state: 'running', detail: '' });
      project('running', views);
      const stepId = live.startStep(OVERNIGHT_PROGRESS, step.label);
      try {
        const detail = await runStep(step, actions);
        views = setStep(views, step.id, { state: 'done', detail });
        live.endStep(OVERNIGHT_PROGRESS, stepId, { ok: true, why: detail.split('\n')[0].slice(0, 160) });
      } catch (e) {
        views = setStep(views, step.id, { state: 'failed', detail: describeFailure(e) });
        live.endStep(OVERNIGHT_PROGRESS, stepId, { ok: false, why: describeFailure(e).split('\n')[0].slice(0, 160) });
      }
      current = null;
      project(stopRequested ? 'stopping' : 'running', views);
    }
  } finally {
    releaseScreenAwake('overnight-plan');
    live.endRun(OVERNIGHT_PROGRESS, {
      left: views.filter((v) => v.state !== 'done').map((v) => v.label),
      ...(stopRequested ? { stopped: 'The run was stopped.' } : {}),
    });
    current = null;
    running = false;
    project(stopRequested ? 'stopped' : 'done', views);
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

/** The steps whose action says what it made in words: a coding task and a mini-app. */
function textStep(step: Extract<OvernightStep, { kind: 'code' | 'miniapp' }>, actions: OvernightActions): Promise<string> {
  if (step.kind === 'miniapp') return actions.miniapp(step);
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
  if (step.kind === 'code' || step.kind === 'miniapp') return (await textStep(step, actions)).split('\n')[0];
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
