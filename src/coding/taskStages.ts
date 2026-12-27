/**
 * The work stages for a sized coding job. Small jobs are written directly. Medium jobs get one review-and-fix pass. Large and
 * extra large jobs are planned, written step by step, then debugged (bug hunt, fix, retest) and improved (code quality, then
 * UI/UX). Stages are injected, so the order and the stop rules are tested without a model or a device.
 */
import { SIZE_PLAN, type TaskSize, type TaskSizeInfo } from './taskSize';

export interface StageReply { text: string; /** True when this pass found nothing left to change, so repeats can stop. */ clean?: boolean }
export interface StageHooks {
  /** A short plan of step titles. May return an empty list when the model cannot plan. */
  plan: (task: string, size: TaskSize) => Promise<string[]>;
  /** Writes code for one task. Throws when the write fails. */
  write: (task: string) => Promise<string>;
  /** Looks for bugs, fixes them and reruns checks. */
  debug: (task: string, round: number) => Promise<StageReply>;
  /** Improves one area: code quality, UI, or UX. */
  improve: (task: string, area: 'code' | 'ui' | 'ux', round: number) => Promise<StageReply>;
  /** Posts one line or block to the chat. */
  post: (text: string) => void;
}

export interface StagedOutcome { size: TaskSize; plan: string[]; received: string[]; stoppedEarly: boolean; reason?: string }

const ROUNDS: Record<TaskSize, { debug: number; code: number; ui: number; ux: number }> = {
  small: { debug: 0, code: 0, ui: 0, ux: 0 },
  medium: { debug: 1, code: 0, ui: 0, ux: 0 },
  large: { debug: 2, code: 1, ui: 1, ux: 1 },
  xlarge: { debug: 3, code: 2, ui: 2, ux: 2 },
};

/** Runs the passes for one area until clean or the round limit is reached. Returns the last reply text. */
async function runPasses(
  rounds: number,
  run: (round: number) => Promise<StageReply>,
  onFail: (round: number, message: string) => void,
): Promise<{ text: string; clean: boolean; failure?: string }> {
  let last = '';
  for (let round = 1; round <= rounds; round++) {
    try {
      const reply = await run(round);
      last = reply.text;
      if (reply.clean) return { text: last, clean: true };
    } catch (e) {
      const message = String((e as Error)?.message || e);
      onFail(round, message);
      return { text: last, clean: false, failure: message };
    }
  }
  return { text: last, clean: false };
}

/**
 * Runs the stages that match the task size. A failed write stops the run and reports which step failed; stages after it are
 * skipped so the person gets a truthful report instead of a loop that cannot recover.
 */
export async function runStagedTask(task: string, info: TaskSizeInfo, hooks: StageHooks): Promise<StagedOutcome> {
  const size = info.size;
  const outcome: StagedOutcome = { size, plan: [], received: [], stoppedEarly: false };
  hooks.post(`Task size: ${size}. ${SIZE_PLAN[size]}`);

  if (size === 'small') {
    outcome.received.push(await hooks.write(task));
    return outcome;
  }

  if (size === 'large' || size === 'xlarge') {
    let titles: string[] = [];
    try { titles = await hooks.plan(task, size); } catch { titles = []; }
    if (titles.length < 2) {
      hooks.post('No plan came back for this job, so it runs as one task.');
      outcome.received.push(await hooks.write(task));
    } else {
      outcome.plan = titles;
      hooks.post(`Plan (made with the step_plan tool):\n${titles.map((t, i) => `${i + 1}. ${t}`).join('\n')}`);
      for (const [i, title] of titles.entries()) {
        const stepTask = `${task}\n\nDo only step ${i + 1} of ${titles.length}: ${title}. The earlier steps are already written in the project.`;
        try {
          outcome.received.push(await hooks.write(stepTask));
          hooks.post(`Step ${i + 1} of ${titles.length} done: ${title}`);
        } catch (e) {
          outcome.stoppedEarly = true;
          outcome.reason = `Step ${i + 1} of ${titles.length} failed: ${title}`;
          hooks.post(`${outcome.reason}\n${String((e as Error)?.message || e)}\nThe steps before it are written. Fix the problem and ask for the rest.`);
          return outcome;
        }
      }
    }
  } else {
    outcome.received.push(await hooks.write(task));
  }

  const rounds = ROUNDS[size];
  const debug = await runPasses(rounds.debug, (r) => hooks.debug(task, r), (r, msg) => hooks.post(`Debug pass ${r} stopped: ${msg}`));
  if (debug.text) hooks.post(debug.text);

  for (const area of ['code', 'ui', 'ux'] as const) {
    const limit = area === 'code' ? rounds.code : area === 'ui' ? rounds.ui : rounds.ux;
    if (!limit) continue;
    const label = area === 'code' ? 'Code improvement' : area === 'ui' ? 'UI improvement' : 'UX improvement';
    const pass = await runPasses(limit, (r) => hooks.improve(task, area, r), (r, msg) => hooks.post(`${label} pass ${r} stopped: ${msg}`));
    if (pass.text) hooks.post(`${label}: ${pass.text}`);
  }

  hooks.post(`Finished the ${size} job: plan, build, debug and improve passes done.`);
  return outcome;
}
