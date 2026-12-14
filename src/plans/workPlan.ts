/**
 * A written plan for a long task, one per chat. The model sets the goal and steps, ticks steps off, and notes findings
 * and decisions as it goes. The plan is kept outside the conversation and added to the system prompt on every turn,
 * so it is never lost when old messages drop out of a long chat. In a project chat it is also saved as the project
 * document "Plan", so every chat in the project can read it.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ToolDefinition } from '../services/tools/types';

export interface PlanStep { text: string; done: boolean }
export interface WorkPlan { goal: string; steps: PlanStep[]; notes: string[]; updatedAt: number }

const MAX_STEPS = 25;
const MAX_NOTES = 30;
const MAX_PLANS = 40;
const LINE = 240;

interface PlanStore {
  plans: Record<string, WorkPlan>;
  save: (chatId: string, plan: WorkPlan | null) => void;
}

export const usePlanStore = create<PlanStore>()(persist((set) => ({
  plans: {},
  save: (chatId, plan) => set((s) => {
    const plans = { ...s.plans };
    if (plan) plans[chatId] = plan; else delete plans[chatId];
    const keep = Object.entries(plans).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, MAX_PLANS);
    return { plans: Object.fromEntries(keep) };
  }),
}), { name: 'atlas-work-plans', version: 1, storage: createJSONStorage(() => AsyncStorage) }));

const clean = (x: unknown): string => (typeof x === 'string' ? x.replace(/^\s*(?:[-*]|\d+[.)]|\[[ xX]\])\s*/, '').trim().slice(0, LINE) : '');

function lines(x: unknown): string[] {
  const raw: unknown[] = Array.isArray(x) ? x : typeof x === 'string' ? x.split('\n') : [];
  return raw.map(clean).filter(Boolean);
}

/** The plan as a short Markdown document. */
export function planText(p: WorkPlan): string {
  const done = p.steps.filter((s) => s.done).length;
  const out = [`Goal: ${p.goal || '(not set)'}`, '', `Steps (${done} of ${p.steps.length} done):`];
  p.steps.forEach((s, i) => out.push(`${s.done ? '[x]' : '[ ]'} ${i + 1}. ${s.text}`));
  if (p.notes.length) out.push('', 'Notes and decisions:', ...p.notes.map((n) => `- ${n}`));
  return out.join('\n');
}

function stepIndex(p: WorkPlan, step: unknown): number {
  const n = Number(step);
  if (!Number.isInteger(n) || n < 1 || n > p.steps.length) throw new Error(`There is no step ${String(step ?? '')}. The plan has ${p.steps.length} steps.`);
  return n - 1;
}

const EMPTY: WorkPlan = { goal: '', steps: [], notes: [], updatedAt: 0 };

/** Applies one action. Pure, so tests need no store. Returns null when the plan is cleared. Throws a plain sentence on a bad call. */
export function applyPlanAction(plan: WorkPlan | undefined, args: Record<string, unknown>, now = Date.now()): WorkPlan | null {
  const p = plan ?? EMPTY;
  const action = String(args.action ?? 'show');
  const stamp = (next: Omit<WorkPlan, 'updatedAt'>): WorkPlan => ({ ...next, updatedAt: now });
  switch (action) {
    case 'show':
      if (!plan) throw new Error('There is no plan in this chat yet. Use set with a goal and steps.');
      return plan;
    case 'set': {
      const steps = lines(args.steps).slice(0, MAX_STEPS).map((text) => ({ text, done: false }));
      const goal = clean(args.goal) || p.goal;
      if (!goal) throw new Error('Say the goal in one line.');
      if (!steps.length) throw new Error('Give the steps, one short line each.');
      return stamp({ goal, steps, notes: plan ? p.notes : [] });
    }
    case 'add': {
      const text = clean(args.text);
      if (!text) throw new Error('Say what the new step is.');
      if (p.steps.length >= MAX_STEPS) throw new Error(`A plan holds at most ${MAX_STEPS} steps.`);
      return stamp({ ...p, steps: [...p.steps, { text, done: false }] });
    }
    case 'done': case 'undo': {
      const i = stepIndex(p, args.step);
      return stamp({ ...p, steps: p.steps.map((s, j) => (j === i ? { ...s, done: action === 'done' } : s)) });
    }
    case 'note': {
      const text = clean(args.text);
      if (!text) throw new Error('Say what to note.');
      return stamp({ ...p, notes: [...p.notes, text].slice(-MAX_NOTES) });
    }
    case 'clear': return null;
    default: throw new Error(`Unknown action "${action}". Use set, add, done, undo, note, show or clear.`);
  }
}

/** The note added to the system prompt while a chat has a plan. */
export function planPromptNote(chatId: string | undefined): string {
  const plan = chatId ? usePlanStore.getState().plans[chatId] : undefined;
  if (!plan) return '';
  const open = plan.steps.findIndex((s) => !s.done);
  const next = open < 0 ? 'Every step is done: check the goal is met, then tell the user and clear the plan.' : `Work on step ${open + 1} next unless the user says otherwise.`;
  return `\n\nWORK PLAN (kept outside the chat, so it is current even when early messages are gone; update it with work_plan):\n${planText(plan)}\n${next}`;
}

async function mirrorToProject(projectId: string, plan: WorkPlan | null): Promise<void> {
  const { ragService } = require('../services/rag') as typeof import('../services/rag');
  await ragService.saveProjectNote({ projectId, name: 'Plan', text: plan ? planText(plan) : 'No plan is open.', mode: 'replace' });
}

export async function runWorkPlanTool(args: Record<string, unknown>, context?: { projectId?: string; conversationId?: string }): Promise<string> {
  const id = context?.conversationId || 'no-chat';
  const store = usePlanStore.getState();
  const next = applyPlanAction(store.plans[id], args);
  if (String(args.action) === 'show') return planText(next!);
  store.save(id, next);
  // A written plan counts as the plan a big coding job needs first, so coding_task does not ask for step_plan as well.
  if (String(args.action) === 'set' && context?.conversationId) (require('../coding/bigTaskPlan') as typeof import('../coding/bigTaskPlan')).markPlanned(context.conversationId);
  let saved = '';
  if (context?.projectId) {
    try { await mirrorToProject(context.projectId, next); saved = '\nSaved to the project document "Plan".'; } catch { saved = '\nThe project document "Plan" could not be updated; the plan is still kept for this chat.'; }
  }
  return (next ? planText(next) : 'The plan is cleared.') + saved;
}

export const WORK_PLAN_TOOL_SPECS: ToolDefinition[] = [{
  id: 'work_plan',
  name: 'work_plan',
  displayName: 'Work plan',
  description: 'Keep a written plan for a long task in this chat, so nothing is lost when the chat gets long. Use set at the start of any task with three or more steps (a goal and the steps), done as each step finishes, note for findings and decisions worth keeping, and clear when the goal is met. The plan is shown to you on every turn.',
  icon: 'clipboard',
  parameters: {
    action: { type: 'string', description: 'set, add, done, undo, note, show or clear', enum: ['set', 'add', 'done', 'undo', 'note', 'show', 'clear'], required: true },
    goal: { type: 'string', description: 'For set: the goal in one line' },
    steps: { type: 'string', description: 'For set: the steps, one short line each' },
    text: { type: 'string', description: 'For add: the new step. For note: the finding or decision' },
    step: { type: 'number', description: 'For done and undo: the step number, from 1' },
  },
}];
