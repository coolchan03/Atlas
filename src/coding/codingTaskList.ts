/**
 * A short task list for coding work, one per chat. The model writes the steps when it starts a job, ticks them off as it
 * goes, and every call shows the whole list in the chat, so the person can see where the work stands.
 * Kept on the device (not backed up): the list only matters while the job runs.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolDefinition } from '../services/tools/types';

export type TaskState = 'todo' | 'doing' | 'done';
export interface CodingStep { text: string; state: TaskState }

const MAX_STEPS = 20;
const MAX_LISTS = 30;

interface TaskListStore {
  lists: Record<string, { steps: CodingStep[]; updatedAt: number }>;
  setSteps: (chatId: string, steps: CodingStep[]) => void;
  clear: (chatId: string) => void;
}

export const useCodingTaskLists = create<TaskListStore>()(persist((set) => ({
  lists: {},
  setSteps: (chatId, steps) => set((s) => {
    const lists = { ...s.lists, [chatId]: { steps, updatedAt: Date.now() } };
    // Keep only the most recent lists so old chats do not pile up.
    const keep = Object.entries(lists).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, MAX_LISTS);
    return { lists: Object.fromEntries(keep) };
  }),
  clear: (chatId) => set((s) => {
    const lists = { ...s.lists };
    delete lists[chatId];
    return { lists };
  }),
}), { name: 'atlas-coding-task-lists', version: 1, storage: createJSONStorage(() => AsyncStorage) }));

const MARK: Record<TaskState, string> = { todo: '[ ]', doing: '[>]', done: '[x]' };

export function formatSteps(steps: CodingStep[]): string {
  if (!steps.length) return 'The task list is empty.';
  const done = steps.filter((s) => s.state === 'done').length;
  return [`Task list (${done} of ${steps.length} done):`, ...steps.map((s, i) => `${MARK[s.state]} ${i + 1}. ${s.text}`)].join('\n');
}

/** Applies one action to a list. Pure, so tests need no store. Throws a plain sentence on a bad call. */
export function applyAction(steps: CodingStep[], args: Record<string, unknown>): CodingStep[] {
  const action = String(args.action ?? 'show');
  const n = Number(args.step);
  const at = (): number => {
    if (!Number.isInteger(n) || n < 1 || n > steps.length) throw new Error(`There is no step ${args.step ?? ''}. The list has ${steps.length} steps.`);
    return n - 1;
  };
  const mark = (state: TaskState) => {
    const i = at();
    return steps.map((s, j) => (j === i ? { ...s, state } : s.state === 'doing' && state === 'doing' ? { ...s, state: 'todo' as const } : s));
  };
  switch (action) {
    case 'show': return steps;
    case 'set': {
      const raw: unknown[] = Array.isArray(args.steps) ? args.steps : typeof args.steps === 'string' ? args.steps.split('\n') : [];
      const items = raw.filter((x): x is string => typeof x === 'string').map((x) => x.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
      if (!items.length) throw new Error('Give the steps, one short line each.');
      return items.slice(0, MAX_STEPS).map((text, i) => ({ text: text.trim().slice(0, 200), state: i === 0 ? 'doing' : 'todo' }));
    }
    case 'add': {
      const text = typeof args.text === 'string' ? args.text.trim() : '';
      if (!text) throw new Error('Say what the new step is.');
      if (steps.length >= MAX_STEPS) throw new Error(`The list holds at most ${MAX_STEPS} steps.`);
      return [...steps, { text: text.slice(0, 200), state: 'todo' }];
    }
    case 'start': return mark('doing');
    case 'done': {
      const next = mark('done');
      // Move on to the next open step, so the list always shows what is being worked on.
      const open = next.findIndex((s) => s.state === 'todo');
      return next.some((s) => s.state === 'doing') || open < 0 ? next : next.map((s, j) => (j === open ? { ...s, state: 'doing' } : s));
    }
    case 'clear': return [];
    default: throw new Error(`Unknown action "${action}". Use set, add, start, done, show or clear.`);
  }
}

export function runCodingTasksTool(args: Record<string, unknown>, chatId?: string): string {
  const id = chatId || 'no-chat';
  const store = useCodingTaskLists.getState();
  const steps = applyAction(store.lists[id]?.steps ?? [], args);
  if (steps.length) store.setSteps(id, steps); else store.clear(id);
  return formatSteps(steps);
}

export const CODING_TASKS_TOOL_SPECS: ToolDefinition[] = [{
  id: 'coding_tasks',
  name: 'coding_tasks',
  displayName: 'Task list',
  description: 'Keep a short task list for the coding job in this chat. Use set at the start of a job with several steps, done as each step finishes, and show to see it. The list is shown in the chat each time.',
  icon: 'check-square',
  parameters: {
    action: { type: 'string', description: 'set, add, start, done, show or clear', enum: ['set', 'add', 'start', 'done', 'show', 'clear'], required: true },
    steps: { type: 'string', description: 'For set: the steps, one short line each' },
    text: { type: 'string', description: 'For add: the new step' },
    step: { type: 'number', description: 'For start and done: the step number, from 1' },
  },
}];
