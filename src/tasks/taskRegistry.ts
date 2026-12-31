/**
 * One list of long-running work (imports, ZIP extraction, indexing, transcription, audio preparation, downloads, learning jobs).
 * It records what each job is doing so it can be seen, cancelled and retried in one place. It does not run the work itself:
 * the code that does the work reports to it and checks `isCancelled` at a safe point.
 *
 * Honest by design: progress is only a percentage when the total is known; a job that was running when Android ended the app is
 * shown as interrupted (never as still running); failed jobs stay until the person dismisses them.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import { loadedModelName } from './aiStatus';

export type TaskType = 'import' | 'zip' | 'index' | 'transcribe' | 'audio' | 'download' | 'learning' | 'other';
type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';
/** A place a task can open: a route with its params and the words on the button. */
export interface TaskLink { label: string; route: string; params?: Record<string, unknown> }

export interface Task {
  id: string; type: TaskType; title: string;
  /** Shown instead of a private project or chat name when that item is protected. */
  scopeLabel?: string; protectedScope?: boolean;
  /** Live in this session only; private-chat task details must never enter persistent history. */
  sessionOnly?: boolean;
  status: TaskStatus; stage?: string;
  /** Only when the total is known; otherwise the screen shows the stage and no percentage. */
  completed?: number; total?: number;
  /** Where to continue from, set by the work when it reaches a safe point. */
  checkpoint?: string;
  error?: string; retryable?: boolean;
  startedAt: number; updatedAt: number;
  cancelRequested?: boolean;
  /** The model that was loaded when a job that uses the AI started. */
  model?: string;
  /** Where the work belongs (its chat, project or artifact), so the Task Center can open it. */
  link?: TaskLink;
}

/** Jobs that need a lot of memory never run together. Other types may run alongside one of these. */
const HEAVY_TYPES: TaskType[] = ['zip', 'index', 'audio', 'transcribe'];
const MAX_HEAVY_AT_ONCE = 1;
const ACTIVE: TaskStatus[] = ['queued', 'running'];

interface State {
  tasks: Task[];
  start: (t: { type: TaskType; title: string; scopeLabel?: string; protectedScope?: boolean; sessionOnly?: boolean; retryable?: boolean; link?: TaskLink }) => string;
  update: (id: string, patch: Partial<Pick<Task, 'stage' | 'completed' | 'total' | 'checkpoint'>>) => void;
  finish: (id: string) => void;
  fail: (id: string, error: string, retryable?: boolean) => void;
  cancel: (id: string) => void;
  dismiss: (id: string) => void;
  /** Removes finished and cancelled jobs in one go. Failed ones stay, because they say what went wrong. */
  clearFinished: () => void;
  /** Called when the app starts: anything still marked running was cut off by the system. */
  markInterrupted: () => void;
  /** Runs a failed or cancelled job again, but only while the code that started it is still alive (see `trackTask`); false otherwise. */
  retry: (id: string) => boolean;
}

export function progressPercent(t: Pick<Task, 'completed' | 'total'>): number | null {
  if (typeof t.total !== 'number' || !Number.isFinite(t.total) || t.total <= 0) return null;
  if (typeof t.completed !== 'number' || !Number.isFinite(t.completed)) return null;
  return Math.max(0, Math.min(100, Math.round((t.completed / t.total) * 100)));
}

/** The title to show: a protected project's name is never shown, in the list or in a notification. */
export const displayTitle = (t: Pick<Task, 'title' | 'protectedScope'>): string => (t.protectedScope ? 'Protected item' : t.title);

/** Whether a new job of this type may start now; heavy ones wait while another heavy one is running. */
export function canStartNow(tasks: Task[], type: TaskType): boolean {
  if (!HEAVY_TYPES.includes(type)) return true;
  return tasks.filter((t) => t.status === 'running' && HEAVY_TYPES.includes(t.type)).length < MAX_HEAVY_AT_ONCE;
}

export const isActive = (t: Task): boolean => ACTIVE.includes(t.status);
/** Ended with nothing left to read: done or cancelled. */
export const isFinished = (t: Task): boolean => t.status === 'done' || t.status === 'cancelled';
const touch = (t: Task, patch: Partial<Task>): Task => ({ ...t, ...patch, updatedAt: Date.now() });

/** Private-session jobs remain visible while the app is open but are never serialized to device storage. */
export function persistedTasks(tasks: Task[]): Task[] {
  return tasks.filter((task) => !task.sessionOnly).map(portableTask);
}

/** Remove old step-task entries created before private chats marked their progress as session-only. */
export function migrateTaskState(persisted: unknown, version = 0): Pick<State, 'tasks'> {
  const tasks = (persisted as { tasks?: Task[] } | null)?.tasks;
  if (!Array.isArray(tasks)) return { tasks: [] };
  return {
    tasks: tasks
      .filter((task) => !task.sessionOnly && !(version === 0 && task.title === 'Working through steps'))
      .map(portableTask),
  };
}

const INTERRUPTED_MESSAGE = 'Android ended Atlantis while this was running. Start it again from where you began it: items already added are kept and not duplicated.';
const interrupted = (t: Task): Task => (isActive(t) ? touch(t, { status: 'interrupted', error: INTERRUPTED_MESSAGE, retryable: false }) : t);

/**
 * Loading the saved list. Saved jobs that were queued or running belong to a run of the app that has ended, so they load as
 * interrupted (never as still running, which could not be dismissed). Jobs this run started before the saved list finished loading
 * are kept, and win over a saved copy with the same id, instead of being replaced by the saved list.
 */
export function mergeTaskState(persisted: unknown, current: State): State {
  const saved = (persisted as { tasks?: unknown } | null)?.tasks;
  if (!Array.isArray(saved)) return current;
  const live = new Set(current.tasks.map((t) => t.id));
  const restored = (saved as Task[]).filter((t) => !!t && typeof t === 'object' && !live.has(t.id)).map(interrupted);
  return { ...current, tasks: [...current.tasks, ...restored] };
}

/** Work that can be run again, by task id. Lives in memory only: after the app is killed a job has to be started again by the person. */
const runners = new Map<string, () => void>();

export const useTasks = create<State>()(persist((set, get) => ({
  tasks: [],
  start: (t) => {
    const id = localUniqueId('task');
    const now = Date.now();
    const status: TaskStatus = canStartNow(get().tasks, t.type) ? 'running' : 'queued';
    // Jobs that use the AI say which model they started with (others, such as an import, do not use the chat model).
    const model = t.type === 'learning' || t.type === 'other' ? loadedModelName() : undefined;
    set((s) => ({ tasks: [{ id, ...t, ...(model ? { model } : {}), status, startedAt: now, updatedAt: now }, ...s.tasks] }));
    return id;
  },
  update: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id && isActive(t) ? touch(t, patch) : t)) })),
  finish: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id && isActive(t) ? touch(t, { status: 'done', stage: undefined, ...(t.total ? { completed: t.total } : {}) }) : t)) })),
  fail: (id, error, retryable = false) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? touch(t, { status: 'failed', error: error.slice(0, 300), retryable }) : t)) })),
  cancel: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id && isActive(t) ? touch(t, { cancelRequested: true, status: t.status === 'queued' ? 'cancelled' : t.status }) : t)) })),
  dismiss: (id) => {
    const task = get().tasks.find(t => t.id === id);
    if (!task || isActive(task)) return;
    runners.delete(id);
    set(s => ({ tasks: s.tasks.filter(t => t.id !== id) }));
  },
  clearFinished: () => get().tasks.filter(isFinished).forEach((t) => get().dismiss(t.id)),
  markInterrupted: () => set((s) => ({ tasks: s.tasks.map(interrupted) })),
  retry: (id) => {
    const t = get().tasks.find((x) => x.id === id);
    const rerun = runners.get(id);
    if (!t || !rerun || !['failed', 'cancelled'].includes(t.status)) return false;
    set((s) => ({ tasks: s.tasks.map((x) => (x.id === id ? touch(x, { status: canStartNow(s.tasks, x.type) ? 'running' : 'queued', error: undefined, cancelRequested: false }) : x)) }));
    rerun();
    return true;
  },
}), {
  name: 'atlas-tasks',
  storage: createJSONStorage(() => AsyncStorage),
  version: 1,
  migrate: (persisted, version) => migrateTaskState(persisted, version),
  merge: mergeTaskState,
  // Save the merged list once it has loaded: a job started before loading finished may already have written a list without the saved ones.
  onRehydrateStorage: () => (state, error) => { if (state && !error) useTasks.setState((s) => ({ tasks: s.tasks })); },
  partialize: (s) => ({ tasks: persistedTasks(s.tasks).slice(0, 100) }),
}));

/** Do not persist private task titles, paths, checkpoint values, or error messages. */
export function portableTask(t: Task): Task {
  if (!t.protectedScope) return t;
  return { ...t, title: 'Protected item', scopeLabel: undefined, stage: undefined, checkpoint: undefined, error: undefined, model: undefined };
}

/** Only tracked queued tasks are admitted here; external callers own their own execution. */
const waiting = new Set<string>();
function awaitTaskTurn(id: string): Promise<boolean> {
  waiting.add(id);
  return new Promise(resolve => {
    let unsub: () => void;
    let settled = false;
    const done = (run: boolean) => {
      if (settled) return;
      settled = true;
      waiting.delete(id);
      unsub();
      resolve(run);
    };
    const check = () => {
      if (settled) return;
      const tasks = useTasks.getState().tasks;
      const task = tasks.find(t => t.id === id);
      if (!task || !isActive(task) || task.cancelRequested) { done(false); return; }
      if (task.status === 'running') { done(true); return; }
      if (!canStartNow(tasks, task.type)) return;
      const oldest = [...tasks].reverse().find(t => t.status === 'queued' && waiting.has(t.id) && HEAVY_TYPES.includes(t.type));
      if (oldest && oldest.id !== id) return;
      done(true);
      useTasks.setState(s => ({ tasks: s.tasks.map(t => t.id === id ? touch(t, { status: 'running' }) : t) }));
    };
    unsub = useTasks.subscribe(check);
    check();
  });
}
function markCancelled(id: string): void {
  useTasks.setState(s => ({ tasks: s.tasks.map(t => t.id === id ? touch(t, { status: 'cancelled' }) : t) }));
}

/** Safe boundary check for the work: true once the person asked to cancel, so it can stop and clean up. */
const isCancelled = (id: string): boolean => !!useTasks.getState().tasks.find((t) => t.id === id)?.cancelRequested;

type Control = { id: string; progress: (p: { stage?: string; completed?: number; total?: number; checkpoint?: string }) => void; cancelled: () => boolean };

/**
 * Runs `work` as a tracked job. The work reports progress and checks `cancelled()`; a throw becomes a failed job. When `retryable`,
 * Retry runs the same work again while the app is alive. A cancelled job is never marked done.
 */
export async function trackTask<T>(
  meta: { type: TaskType; title: string; scopeLabel?: string; protectedScope?: boolean; sessionOnly?: boolean; retryable?: boolean; link?: TaskLink },
  work: (ctl: Control) => Promise<T>,
): Promise<T | undefined> {
  const id = useTasks.getState().start(meta);
  const ctl: Control = { id, progress: (p) => useTasks.getState().update(id, p), cancelled: () => isCancelled(id) };
  const run = async (): Promise<T | undefined> => {
    try {
      if (useTasks.getState().tasks.find(t => t.id === id)?.status !== 'running' && !await awaitTaskTurn(id)) return undefined;
      const result = await work(ctl);
      if (isCancelled(id)) { markCancelled(id); return undefined; }
      useTasks.getState().finish(id); runners.delete(id);
      return result;
    } catch (e) {
      if (isCancelled(id)) { markCancelled(id); return undefined; }
      useTasks.getState().fail(id, String((e as Error)?.message ?? e), !!meta.retryable);
      throw e;
    }
  };
  if (meta.retryable) runners.set(id, () => { void run().catch(() => undefined); });
  return run();
}
