/**
 * Getting work done: talk a problem through to the next step, and plan a working day. The AI thinks; code checks
 * the shape, keeps the day inside the hours the person has, and the person approves before a note is made.
 */
import { extractJson, type Ask, type Workflow } from './engine';
import { list, text } from './helpers';

async function askJson(ask: Ask, system: string, user: string): Promise<Record<string, any>> {
  const parsed = extractJson(await ask(system, user.slice(0, 6000)));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The AI did not answer in the expected form. Try again, or use a larger model.');
  return parsed as Record<string, any>;
}
const texts = (v: unknown, max: number): string[] => list(v, (x) => text(x, 200) || null, max);
const bullets = (items: string[]): string => items.map((i) => `- ${i}`).join('\n') || '- None';

// ------------------------------------------------------------------ problem solver
interface Fix { name: string; steps: string[]; risk: string }
export interface ProblemCtx { problem: string; goal?: string; causes?: string[]; unknowns?: string[]; fixes?: Fix[]; next?: string; note?: string }

const problemNote = (c: ProblemCtx): string => [
  `# Problem: ${c.problem.slice(0, 80)}`,
  `## Done looks like\n${c.goal}`,
  `## Likely causes\n${bullets(c.causes ?? [])}`,
  `## Find out\n${bullets(c.unknowns ?? [])}`,
  ...(c.fixes ?? []).map((f) => `## Option: ${f.name}\n${bullets(f.steps)}\nRisk: ${f.risk || 'not stated'}`),
  `## Next step\n- [ ] ${c.next}`,
].join('\n\n');

export const problemSolver: Workflow<ProblemCtx> = {
  id: 'problem-solver',
  title: 'Solve a problem',
  summary: 'Describe what is stuck. You get what done looks like, likely causes, what to find out, options with their risks, and one next step.',
  input: { help: 'Say what is wrong, what you tried and what you need, for example: "A client has not sent bank statements and the filing is due Friday".', minChars: 20, make: (t) => ({ problem: t }) },
  steps: [
    { kind: 'model', id: 'work', title: 'Work the problem', run: async (ctx, ask) => {
      const j = await askJson(ask, 'You are a practical problem solver. Reply with JSON only: {"goal":"what done looks like","causes":[""],"unknowns":["a question to answer before acting"],"options":[{"name":"","steps":[""],"risk":""}],"next":"one action that can be started today"}. Give 2 or 3 options with up to 5 steps each. Use only what the person said; put anything you would have to guess under unknowns.', ctx.problem);
      const fixes = list(j.options, (o): Fix | null => (text(o?.name, 80) ? { name: text(o.name, 80), steps: texts(o?.steps, 5), risk: text(o?.risk, 200) } : null), 3);
      const next = text(j.next, 200);
      if (!fixes.length || !next) throw new Error('The AI gave no option or next step. Add more detail and try again.');
      return { goal: text(j.goal, 300), causes: texts(j.causes, 5), unknowns: texts(j.unknowns, 5), fixes, next };
    } },
    { kind: 'confirm', id: 'review', title: 'Review', summary: problemNote },
    { kind: 'code', id: 'note', title: 'Make the note', run: (ctx) => ({ note: problemNote(ctx) }) },
  ],
};

// ------------------------------------------------------------------ day planner
export interface Task { name: string; minutes: number; priority: number }
export interface DayCtx { tasks: string; minutes: number; today?: Task[]; later?: Task[]; note?: string }

/** Most important first, shorter first among equals; a task goes in today only while it still fits. Pure. */
export function fitDay(tasks: Task[], minutes: number): { today: Task[]; later: Task[] } {
  let left = minutes;
  const today: Task[] = [];
  const later: Task[] = [];
  for (const task of [...tasks].sort((a, b) => a.priority - b.priority || a.minutes - b.minutes)) {
    if (task.minutes <= left) { today.push(task); left -= task.minutes; } else later.push(task);
  }
  return { today, later };
}

const line = (t: Task): string => `- [ ] ${t.name} (${t.minutes} min)`;
const dayNote = (c: DayCtx): string =>
  `# Plan for today\n\n${(c.today ?? []).map(line).join('\n') || '- Nothing fits in the time given'}\n\n## Another day\n${(c.later ?? []).map(line).join('\n') || '- None'}\n`;

export const dayPlan: Workflow<DayCtx> = {
  id: 'day-plan',
  title: 'Plan my work day',
  summary: 'List what is on your plate. The AI estimates and ranks each job; code fits the most important ones into the hours you have.',
  input: { help: 'One task per line. Say how many hours you have.', minChars: 10,
    fields: [{ id: 'hours', label: 'Hours available', placeholder: '6' }],
    make: (t, fields) => ({ tasks: t, minutes: Math.round(Math.min(16, Math.max(0.5, Number(fields.hours) || 6)) * 60) }) },
  steps: [
    { kind: 'model', id: 'rank', title: 'Estimate and rank', run: async (ctx, ask) => {
      const j = await askJson(ask, 'You plan a working day. Reply with JSON only: {"tasks":[{"name":"","minutes":30,"priority":1}]}. Keep every task the person listed, in their words. priority 1 means due now or blocking others, 3 means can wait.', ctx.tasks);
      const tasks = list(j.tasks, (t): Task | null => (text(t?.name, 120)
        ? { name: text(t.name, 120), minutes: Math.min(480, Math.max(5, Math.round(Number(t?.minutes) || 30))), priority: Math.min(3, Math.max(1, Math.round(Number(t?.priority) || 2))) }
        : null), 30);
      if (!tasks.length) throw new Error('No tasks were found. Write one per line.');
      return fitDay(tasks, ctx.minutes);
    } },
    { kind: 'confirm', id: 'review', title: 'Review', summary: dayNote },
    { kind: 'code', id: 'note', title: 'Make the note', run: (ctx) => ({ note: dayNote(ctx) }) },
  ],
};
