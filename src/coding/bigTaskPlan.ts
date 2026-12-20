/**
 * Big coding jobs are planned before any code is written. In coding mode the typed job is split into steps with the step_plan
 * tool, the plan is posted to the chat, and then each step runs as its own coding task. When the model gives no usable plan, the
 * job runs as one task, so a weak model never blocks the person. Tool calls from the model follow the same rule: coding_task
 * refuses a big job in a chat that has no plan yet (see handlers.ts).
 */
import { completeSmallTask } from '../services/engines';
import { runDraftingTool } from '../services/tools/draftingTools';
import { runCodingTask } from './codingTool';
import { parsePlanTitles, planPrompt } from './codingChat';
import { classifyTaskSize } from './taskSize';
import { runStagedTask, type StageHooks } from './taskStages';

const planned = new Set<string>();
/** Notes that this chat has a plan, so a later big coding_task call in it goes through. */
export const markPlanned = (conversationId: string | undefined): void => { if (conversationId) planned.add(conversationId); };
/**
 * True when this chat has a plan: one made this run, or a saved work plan with steps still open. The saved plan outlives a restart,
 * so a big job planned yesterday is not asked for a plan again today.
 */
export function hasPlan(conversationId: string): boolean {
  if (planned.has(conversationId)) return true;
  const { usePlanStore } = require('../plans/workPlan') as typeof import('../plans/workPlan');
  const plan = usePlanStore.getState().plans[conversationId];
  return !!plan && plan.steps.some((s) => !s.done);
}

export const PLAN_FIRST_MESSAGE =
  'This is a big job, so it needs a plan first. Call step_plan with the steps as a JSON array of short titles (for example ["Page structure","Styling","Features"]), then call coding_task once for each step, in order.';

/** Asks the model for the steps of a job. Empty when the reply has no usable list. */
export async function planCodingSteps(task: string): Promise<string[]> {
  const reply = await completeSmallTask(
    [{ id: `plan-${Date.now()}`, role: 'user', content: planPrompt(task), timestamp: Date.now() }],
    'The model is busy writing a chat answer. Try the coding task again when it finishes.',
  );
  return parsePlanTitles(reply);
}

/**
 * Plans a big job, then runs each step. `post` receives each piece of text for the chat, in order. A step that fails stops the run and
 * says which step failed, so the person can fix it and ask for the rest.
 */
export async function runPlannedCoding(job: { task: string; projectId?: string; conversationId?: string }, post: (text: string) => void): Promise<void> {
  const { task, projectId, conversationId } = job;
  const titles = await planCodingSteps(task);
  if (titles.length < 2) {
    post('No plan came back for this job, so it runs as one task.');
    post(await runCodingTask(task, { projectId, conversationId }));
    return;
  }
  markPlanned(conversationId);
  post(`Plan (made with the step_plan tool):\n${runDraftingTool('step_plan', { titles: JSON.stringify(titles) })}`);
  const done: number[] = [];
  for (const [i, title] of titles.entries()) {
    try {
      const lines = await runCodingTask(`${task}\n\nDo only step ${i + 1} of ${titles.length}: ${title}. The earlier steps are already written in the project.`, { projectId, conversationId });
      done.push(i + 1);
      post(`Step ${i + 1} of ${titles.length} done: ${title}\n${lines}`);
    } catch (e) {
      post(`Step ${i + 1} of ${titles.length} failed: ${title}\n${String((e as Error)?.message || e)}\nThe steps before it are written. Fix the problem and ask for the rest.`);
      post(runDraftingTool('step_plan', { titles: JSON.stringify(titles), done: JSON.stringify(done) }));
      return;
    }
  }
  post(runDraftingTool('step_plan', { titles: JSON.stringify(titles), done: JSON.stringify(done) }));
}

/** The extra instruction for an improvement pass on one area. Pure, so tests can check each stage prompt. */
export function improveTaskFor(task: string, area: 'code' | 'ui' | 'ux', round: number): string {
  const head = `Improve pass (${area}, round ${round}) for this job: ${task}\n`;
  if (area === 'code') {
    return `${head}Improve the code quality without changing what it does: clear names, small functions, no repeated blocks, input checks, error handling, and no unused code. Read the files before editing. Run the tests or checks again and report what you changed and what passed. If the code is already good, say "No changes needed" and stop.`;
  }
  if (area === 'ui') {
    return `${head}Improve the UI of what you built: layout, spacing and alignment, a clear type scale, contrast and readable colors, consistent corners and buttons, empty and error states, focus and hover states, and a layout that works on small and wide screens. Keep the existing look and framework. Use check_page or a preview when you can, and report what you changed. If the UI is already good, say "No changes needed" and stop.`;
  }
  return `${head}Improve the UX of what you built: clear labels and screen titles, fewer steps for the main task, good defaults, helpful error messages, loading and empty states, keyboard and screen-reader labels, and one obvious primary action. Do not add new features. Report what you changed. If the UX is already good, say "No changes needed" and stop.`;
}

/**
 * Runs a coding job with the stages its size needs: small is written directly; medium gets a build and one review pass; large and
 * extra large are planned, written step by step, debugged and improved (code, then UI and UX). Used by the direct coding runner
 * for models that cannot call tools; the Coder agent follows the same stages through its prompt and tool loop.
 */
export async function runStagedCoding(
  job: { task: string; projectId?: string; conversationId?: string },
  post: (text: string) => void,
): Promise<void> {
  const { task, projectId, conversationId } = job;
  const info = classifyTaskSize(task);
  const hooks: StageHooks = {
    plan: (jobTask) => planCodingSteps(jobTask),
    write: (jobTask) => runCodingTask(jobTask, { projectId, conversationId }),
    debug: async (jobTask, round) => {
      const text = await runCodingTask(
        `Debug pass (round ${round}) for this job: ${jobTask}\nReview every file you wrote. Hunt for bugs, crashes, edge cases and missing pieces. Reproduce with tests when you can (run_code, run_checks, or the project's test command). Fix what you find, then test again. Do not add new features in this pass. Report what you fixed and what you tested.`,
        { projectId, conversationId, review: true },
      );
      return { text, clean: /no (bugs|problems|issues) found|nothing to fix/i.test(text) };
    },
    improve: async (jobTask, area, round) => {
      const text = await runCodingTask(improveTaskFor(jobTask, area, round), { projectId, conversationId });
      return { text, clean: /no changes needed|nothing to improve/i.test(text) };
    },
    post,
  };
  await runStagedTask(task, info, hooks);
}
