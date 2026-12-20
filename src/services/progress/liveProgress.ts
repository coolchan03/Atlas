/**
 * What Atlas is doing right now in each chat, step by step, so the person can follow along: the line for the current step,
 * each finished step with whether it worked (and why not), notes such as "the first two files are done, now the tests",
 * and a checklist when the work has known steps. When the run ends, a short summary stays: how many steps worked, what
 * failed, which files changed and what is left. Kept for the last runs only, and never holds file contents or secrets.
 *
 * The tool loop, the coding tool, overnight runs and the Roundtable write here; the chat and the run screens read it.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ProgressItem } from '../../workflows/stepProgress';

export type StepOutcome = 'running' | 'ok' | 'failed' | 'note';

export interface LiveStep {
  id: string;
  text: string;
  outcome: StepOutcome;
  /** Why it failed, or what it found, in one short sentence. */
  why?: string;
  startedAt: number;
  endedAt?: number;
  /** A step inside another (a coding run's own steps sit under the coding call). */
  parent?: string;
  /** Live detail under a running step, such as "Writing src/app.ts · 1,240 characters". */
  detail?: string;
  /** When new output last arrived, to tell a slow step from a stuck one. */
  lastActivityAt?: number;
}

/** A running step with no new output for this long gets a plain warning under it. */
export const STUCK_AFTER_MS = 20_000;

export interface LiveChecklist { title: string; items: ProgressItem[] }

export interface LiveRun {
  key: string;
  startedAt: number;
  endedAt?: number;
  /** What it is doing at this moment, when no step is running: "Reading your message", "Writing the answer". */
  phase?: string;
  /** Live detail for the phase, such as "Writing · 1,240 characters". */
  detail?: string;
  /** When new output last arrived for the phase. */
  lastActivityAt?: number;
  steps: LiveStep[];
  checklist?: LiveChecklist;
  /** Files changed in the run, by path. */
  files: string[];
  /** What is still to do when the run ends, such as the open steps of the plan. */
  left: string[];
  stopped?: string;
}

const MAX_STEPS = 60;
const MAX_KEPT = 20;

interface LiveState {
  runs: Record<string, LiveRun>;
  put: (key: string, change: (run: LiveRun | undefined) => LiveRun | undefined) => void;
}

const empty = (key: string, now: number): LiveRun => ({ key, startedAt: now, lastActivityAt: now, steps: [], files: [], left: [] });

export const useLiveProgress = create<LiveState>()(persist((set) => ({
  runs: {},
  put: (key, change) => set((s) => {
    const next = change(s.runs[key]);
    const runs = { ...s.runs };
    if (next) runs[key] = next; else delete runs[key];
    const keep = Object.values(runs).sort((a, b) => b.startedAt - a.startedAt).slice(0, MAX_KEPT);
    return { runs: Object.fromEntries(keep.map((r) => [r.key, r])) };
  }),
}), {
  name: 'atlas-live-progress',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
  // A run that was still going when the app closed did not finish: say so instead of showing a spinner forever.
  partialize: (s) => ({ runs: Object.fromEntries(Object.entries(s.runs).map(([k, r]) => [k, r.endedAt ? r : closeRun(r, Date.now(), 'The app closed before this run finished.')])) }),
}));

let counter = 0;
const nextId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}`;

/** The run that a step without a key belongs to: the one started most recently and still going. */
export function currentRunKey(): string | undefined {
  const open = Object.values(useLiveProgress.getState().runs).filter((r) => !r.endedAt);
  return open.sort((a, b) => b.startedAt - a.startedAt)[0]?.key;
}

function closeRun(run: LiveRun, now: number, stopped?: string): LiveRun {
  const steps = run.steps.map((s) => (s.outcome === 'running' ? { ...s, outcome: 'failed' as const, why: stopped || 'It did not finish.', endedAt: now } : s));
  return { ...run, steps, endedAt: now, phase: undefined, detail: undefined, ...(stopped ? { stopped } : {}) };
}

/** Starts a fresh run for this chat (or overnight run, or Roundtable), dropping the last one's lines. */
export function beginRun(key: string, phase = 'Reading your message'): void {
  useLiveProgress.getState().put(key, () => ({ ...empty(key, Date.now()), phase }));
}

/** Says what the run is doing between steps: "Reading what the search found", "Writing the answer". */
export function setPhase(key: string, phase: string): void {
  const now = Date.now();
  useLiveProgress.getState().put(key, (r) => (r && !r.endedAt ? { ...r, phase, detail: undefined, lastActivityAt: now } : r));
}

/** Live detail while the model works: "Writing · 1,240 characters". New text also resets the quiet timer. */
export function setPhaseDetail(key: string, detail: string): void {
  const clean = detail.replace(/\s+/g, ' ').trim().slice(0, 180);
  const now = Date.now();
  useLiveProgress.getState().put(key, (r) => (r && !r.endedAt ? { ...r, detail: clean, lastActivityAt: now } : r));
}

function addStep(key: string, step: LiveStep): void {
  useLiveProgress.getState().put(key, (r) => {
    const run = r && !r.endedAt ? r : empty(key, step.startedAt);
    return { ...run, phase: undefined, detail: undefined, steps: [...run.steps, step].slice(-MAX_STEPS) };
  });
}

/** Starts a step and returns its id, for endStep. */
export function startStep(key: string, text: string, parent?: string): string {
  const id = nextId();
  const startedAt = Date.now();
  addStep(key, { id, text, outcome: 'running', startedAt, lastActivityAt: startedAt, ...(parent ? { parent } : {}) });
  return id;
}

/** Updates the detail under a running step and marks new output, so a slow model is not mistaken for a stuck one. */
export function setStepDetail(key: string, id: string, detail: string): void {
  const clean = detail.replace(/\s+/g, ' ').trim().slice(0, 180);
  const now = Date.now();
  useLiveProgress.getState().put(key, (r) => {
    if (!r || r.endedAt || !r.steps.some((s) => s.id === id && s.outcome === 'running')) return r;
    return { ...r, steps: r.steps.map((s) => (s.id === id ? { ...s, detail: clean, lastActivityAt: now } : s)) };
  });
}

/** Ends a step as worked or failed, with the reason or the finding, and a new text if the step's line should change. */
export function endStep(key: string, id: string, result: { ok: boolean; text?: string; why?: string }): void {
  useLiveProgress.getState().put(key, (r) => r && ({
    ...r,
    steps: r.steps.map((s) => (s.id === id ? { ...s, outcome: result.ok ? 'ok' : 'failed', text: result.text || s.text, ...(result.why ? { why: result.why } : {}), endedAt: Date.now() } : s)),
  }));
}

/** A line about how the work stands, such as "The first two files are written; now running the tests". */
export function note(key: string, text: string, parent?: string): void {
  const now = Date.now();
  addStep(key, { id: nextId(), text, outcome: 'note', startedAt: now, endedAt: now, ...(parent ? { parent } : {}) });
}

/** Shows a checklist for work with known steps; the first is running. */
export function setChecklist(key: string, title: string, labels: string[]): void {
  useLiveProgress.getState().put(key, (r) => {
    const run = r && !r.endedAt ? r : empty(key, Date.now());
    return { ...run, checklist: { title, items: labels.map((label, i) => ({ label, state: i === 0 ? 'running' as const : 'waiting' as const })) } };
  });
}

/** Marks one item of the checklist; marking an item done starts the next waiting one, unless `next` is false. */
export function markChecklist(key: string, index: number, opts: { state: ProgressItem['state']; note?: string; next?: boolean }): void {
  const { state } = opts;
  useLiveProgress.getState().put(key, (r) => {
    if (!r?.checklist || index < 0 || index >= r.checklist.items.length) return r;
    const items = r.checklist.items.map((item, i) => (i === index ? { ...item, state, note: opts.note } : item));
    if (state === 'done' && opts.next !== false) {
      const following = items.findIndex((item, i) => i > index && item.state === 'waiting');
      if (following >= 0) items[following] = { ...items[following], state: 'running' };
    }
    return { ...r, checklist: { ...r.checklist, items } };
  });
}

/** Records a changed file, for the summary at the end. */
export function fileChanged(key: string, path: string): void {
  useLiveProgress.getState().put(key, (r) => (r && !r.files.includes(path) ? { ...r, files: [...r.files, path].slice(-40) } : r));
}

/** Ends the run. `left` is what is still to do; `stopped` says why it ended early, when it did. */
export function endRun(key: string, opts: { left?: string[]; stopped?: string } = {}): LiveRun | undefined {
  useLiveProgress.getState().put(key, (r) => {
    if (!r || r.endedAt) return r;
    const closed = closeRun(r, Date.now(), opts.stopped);
    const fromChecklist = (r.checklist?.items ?? []).filter((i) => i.state !== 'done').map((i) => i.label);
    return { ...closed, left: [...new Set([...(opts.left ?? []), ...fromChecklist])].slice(0, 12) };
  });
  return useLiveProgress.getState().runs[key];
}

/** A short value that changes as the run shows progress, so a slow tool that keeps working is not stopped. */
export function progressMark(key: string): string {
  const run = useLiveProgress.getState().runs[key];
  if (!run) return '';
  const last = run.steps[run.steps.length - 1];
  const done = run.checklist?.items.filter((item) => item.state === 'done').length ?? 0;
  return `${run.steps.length}:${last?.startedAt ?? 0}:${last?.endedAt ?? 0}:${last?.lastActivityAt ?? 0}:${run.files.length}:${done}`;
}

/** Plain warning when a running step has sent no new output for a long time. Empty when it is still active. */
export function quietHint(startedAt: number, lastActivityAt: number | undefined, now = Date.now()): string {
  const idle = Math.max(0, now - (lastActivityAt ?? startedAt));
  if (idle < STUCK_AFTER_MS) return '';
  return `No new output for ${Math.round(idle / 1000)} s. Stop it if it stays like this.`;
}

/** Warning under a running step after a long quiet spell. */
export function stepStuckHint(step: Pick<LiveStep, 'outcome' | 'startedAt' | 'lastActivityAt'>, now = Date.now()): string {
  if (step.outcome !== 'running') return '';
  return quietHint(step.startedAt, step.lastActivityAt, now);
}

/** Warning under the run's current phase after a long quiet spell. */
export function phaseStuckHint(run: Pick<LiveRun, 'phase' | 'endedAt' | 'startedAt' | 'lastActivityAt'>, now = Date.now()): string {
  if (!run.phase || run.endedAt) return '';
  return quietHint(run.startedAt, run.lastActivityAt, now);
}

/** Steps that did something (notes and inner steps left out), for counts. */
const mainSteps = (run: LiveRun) => run.steps.filter((s) => s.outcome !== 'note' && !s.parent);

/** One line for the end of a run: "4 steps: 3 worked, 1 failed. Changed 2 files. 1 thing left." Empty when nothing ran. */
export function summaryLine(run: LiveRun): string {
  const steps = mainSteps(run);
  if (!steps.length && !run.files.length) return '';
  const failed = steps.filter((s) => s.outcome === 'failed').length;
  const parts = [steps.length ? `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${failed ? `: ${steps.length - failed} worked, ${failed} did not` : ', all worked'}` : ''];
  if (run.files.length) parts.push(`changed ${run.files.length} ${run.files.length === 1 ? 'file' : 'files'}`);
  if (run.left.length) parts.push(`${run.left.length} ${run.left.length === 1 ? 'thing' : 'things'} left`);
  if (run.stopped) parts.push('stopped early');
  const text = parts.filter(Boolean).join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** The whole summary as text: the line, each step that failed and why, the files and what is left. */
export function summaryText(run: LiveRun): string {
  const line = summaryLine(run);
  if (!line) return '';
  const out = [line];
  for (const s of run.steps.filter((x) => x.outcome === 'failed')) out.push(`Did not work: ${s.text}${s.why ? `. ${s.why}` : ''}`);
  if (run.stopped) out.push(`Stopped: ${run.stopped}`);
  if (run.files.length) out.push(`Files changed: ${run.files.join(', ')}`);
  if (run.left.length) out.push(`Left to do: ${run.left.join('; ')}`);
  return out.join('\n');
}

/** How long a step took, in words: "4 s", "2 min". */
export function tookText(s: Pick<LiveStep, 'startedAt' | 'endedAt'>, now = Date.now()): string {
  const sec = Math.max(0, Math.round(((s.endedAt ?? now) - s.startedAt) / 1000));
  return sec < 60 ? `${sec} s` : `${Math.round(sec / 60)} min`;
}
