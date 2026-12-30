/**
 * Owns every workflow run: starts them, saves them after each step, and hands the person's answers back to the
 * engine. Screens only show `useWorkflowRuns` and call these functions; none of the logic lives in a screen.
 *
 * Runs are bounded: waiting and running jobs are kept before finished ones are pruned, session-only jobs never reach
 * disk, Stop takes an independent path even while a model call is active, and late output from a cancelled or
 * replaced run is rejected by its generation.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { workflowHistoryStorage } from './historyStorage';
import { accountingAvailable } from '../accounting/vault';
import { advance, answer, approve, cancel, newRun, refreshWaitingRevision, type Ask, type Deps, type Run, type Workflow } from './engine';
import { accountant } from './accountant';
import { structuredExtraction } from './structuredExtraction';
import { scenarioComparison } from './scenarios';
import { reviewExtraction, type ExtractionEdit } from './extractionReview';
import { extractionSummary } from './extraction';
import { rememberRules, scopeFor, type AccountingScope } from '../accounting/workspace';
import { bill, meeting } from './everyday';
import { contract, cook, explain, howItWorks, repair, writing } from './helperJobs';
import { budget, decision, mealWeek, studyPlan } from './moreJobs';
import { dayPlan, problemSolver } from './businessJobs';
import { toWorkflow, useCustomHelpers } from './customHelpers';
import { skillHelper } from '../skills/skillSteps';
import { useSkills } from '../skills/skillsStore';
import { skillActivationCheck } from '../skills/skillGate';
import { localUniqueId } from '../utils/uniqueId';
import { executeToolCall } from '../services/tools';
import { runGatedTool } from '../services/tools/toolGate';
import type { SkillToolCall } from './skillStepTools';
import { composeWorkflowInput, type WorkflowSource } from './sources';

const executeWorkflowTool = (call: SkillToolCall) => {
  const toolCall = { id: call.id, name: call.name, arguments: call.arguments };
  return runGatedTool(toolCall, undefined, () => executeToolCall(toolCall));
};

type AnyRun = Run<any>;
const WORKFLOWS: Record<string, Workflow<any>> = { accountant, meeting, bill, repair, cook, explain, writing, howitworks: howItWorks, contract, budget, studyplan: studyPlan, mealweek: mealWeek, decision, 'problem-solver': problemSolver, 'day-plan': dayPlan, 'structured-extraction': structuredExtraction, 'scenario-comparison': scenarioComparison };
/** Every helper: the built-in ones, then the ones the person wrote. */
export const workflowList = (): Array<Workflow<any>> => [...Object.values(WORKFLOWS), ...useCustomHelpers.getState().helpers.map((helper) => toWorkflow(helper, { executeTool: executeWorkflowTool }))];
const SKILL_PREFIX = 'custom-skill-';

/** Why a skill job cannot run right now, or null when it may run. The gate is checked on launch and on every resume. */
function skillGateError(id: string): string | null {
  if (!id.startsWith(SKILL_PREFIX)) return null;
  const name = id.slice(SKILL_PREFIX.length);
  const skill = useSkills.getState().skills.find((item) => item.name === name);
  if (!skill) return null;
  if (!skill.enabled) return 'This skill is switched off. Switch it on in Skills before running it.';
  const check = skillActivationCheck(skill);
  if (!check.allowed) return check.reason || 'This skill cannot run until its requirement is ready.';
  if (!skillHelper(skill)) return 'This skill is not written as steps, so it cannot be run step by step.';
  return null;
}

/** The installed skills that are written as steps and pass the activation gate, as jobs of their own. */
const skillWorkflows = (): Array<Workflow<any>> => useSkills.getState().skills.flatMap((s) => {
  if (!s.enabled || !skillActivationCheck(s).allowed) return [];
  const h = skillHelper(s);
  return h ? [toWorkflow(h, { executeTool: executeWorkflowTool })] : [];
});
export const workflowById = (id: string): Workflow<any> | undefined => WORKFLOWS[id] ?? workflowList().find((w) => w.id === id) ?? skillWorkflows().find((w) => w.id === id);

const sessionOnly = (id: string) => id === 'structured-extraction' || id === 'scenario-comparison';
/** Waiting and running jobs are kept first; up to this many may be open at once. */
export const MAX_OPEN_RUNS = 25;
/** Finished jobs kept after the open ones. */
export const MAX_FINISHED_RUNS = 10;
const isOpenRun = (run: AnyRun): boolean => run.status === 'waiting' || run.status === 'running';

interface RunsState { runs: AnyRun[]; rules: Record<string, string>; put: (r: AnyRun) => void; remove: (id: string) => void; setRules: (rules: Record<string, string>) => void }
export const useWorkflowRuns = create<RunsState>()(persist((set) => ({
  runs: [],
  rules: {},
  put: (r) => set((s) => {
    const next = [r, ...s.runs.filter((x) => x.id !== r.id)];
    const durable = next.filter((x) => !sessionOnly(x.workflowId));
    const open = durable.filter(isOpenRun).slice(0, MAX_OPEN_RUNS);
    const finished = durable.filter((x) => !isOpenRun(x)).slice(0, MAX_FINISHED_RUNS);
    const session = next.filter((x) => sessionOnly(x.workflowId)).slice(0, 3);
    const keep = new Set([...open, ...finished, ...session].map((x) => x.id));
    return { runs: next.filter((x) => keep.has(x.id)) };
  }),
  remove: (id) => set((s) => ({ runs: s.runs.filter((r) => r.id !== id) })),
  setRules: (rules) => set({ rules }),
}), { name: 'atlas-workflows', storage: createJSONStorage(() => workflowHistoryStorage), partialize: (s) => ({ runs: s.runs.filter((r) => !sessionOnly(r.workflowId)), rules: s.rules }) }));

/** One grounded model call, using whichever text model is loaded. */
const ask: Ask = async (system, user) => { await workflowHistoryStorage.flush(); return require('../study/engine').askModel(system, user); };
const localAsk = (label: string, maxTokens: number): Ask => async (system, user) => { await workflowHistoryStorage.flush(); return require('../study/engine').askShaped(system, user, { label, maxTokens }); };

const save = (r: AnyRun) => {
  useWorkflowRuns.getState().put(r);
  // Category rules the person taught are kept for the next statement.
  if (r.workflowId === 'accountant' && !r.ctx?.scope && r.ctx?.rules) useWorkflowRuns.getState().setRules(r.ctx.rules);
};

/**
 * The specialist whose built-in knowledge a built-in job works with: the repair job has the Repair Helper's safety facts, the dinner jobs the
 * Home Chef's food safety temperatures, the writing job the Writer's basics, the paperwork jobs the Paperwork Reader's care with exact words.
 * The specialist's prompt (and what it has learned) goes in front of each step's own instruction, so the facts are there at every step.
 */
const SPECIALIST: Record<string, string> = { repair: 'repair-helper', cook: 'home-chef', mealweek: 'home-chef', writing: 'writer', accountant: 'accountant', explain: 'paperwork-reader', contract: 'paperwork-reader', bill: 'paperwork-reader' };
function baseAskFor(wf: Workflow<any>, scope?: AccountingScope): Ask {
  if (wf.id === 'structured-extraction') return localAsk('Extract document locally', 900);
  if (wf.id === 'accountant' && scope) return localAsk('Categorize statement locally', 1400);
  const specialist = SPECIALIST[wf.id];
  if (!specialist) return ask;
  return (system, user) => {
    const agent = require('../stores/agentStore').useAgentStore.getState().getAgent(specialist);
    return ask(agent ? `${require('../stores/agentStore').agentPromptWithLessons(agent)}\n\n${system}` : system, user);
  };
}

/** Marks why a call was abandoned after Stop; the engine turns this into a cancelled run, never a failed one. */
class StoppedError extends Error { constructor() { super('Stopped'); this.name = 'StoppedError'; } }
interface ActiveOp { cancelled: boolean; generation: number }
const activeOps = new Map<string, ActiveOp>();

function storedRun(id: string): AnyRun | undefined {
  return useWorkflowRuns.getState().runs.find((r) => r.id === id);
}

function isGuardStopped(id: string, op: ActiveOp | undefined): boolean {
  if (op?.cancelled) return true;
  const stored = storedRun(id);
  if (!stored) return false;
  if (op && (stored.generation ?? 1) > op.generation) return true;
  return stored.status === 'cancelled';
}

interface Guard { runId: string; op?: ActiveOp; generation?: number; onCheckpoint?: (run: AnyRun) => void }

function depsFor(wf: Workflow<any>, scope?: AccountingScope, guard?: Guard): Deps<any> {
  const baseAsk = baseAskFor(wf, scope);
  if (!guard) return { ask: baseAsk, save };
  const { runId, op, onCheckpoint } = guard;
  const stopped = (): boolean => isGuardStopped(runId, op);
  const guardedAsk: Ask = async (system, user) => {
    if (stopped()) throw new StoppedError();
    const reply = await baseAsk(system, user);
    if (stopped()) throw new StoppedError();
    return reply;
  };
  let checkpointSent = false;
  const guardedSave = (r: AnyRun) => {
    if (stopped()) return;
    const stored = storedRun(r.id);
    if (stored && (stored.generation ?? 1) > (r.generation ?? 1)) return;
    if (stored?.status === 'cancelled' && r.status !== 'cancelled') return;
    save(r);
    if (!checkpointSent && onCheckpoint) {
      checkpointSent = true;
      // The draft may be cleared only after this first checkpoint has reached storage.
      void workflowHistoryStorage.flush().then(() => { if (!stopped()) onCheckpoint(r); }).catch(() => undefined);
    }
  };
  return { ask: guardedAsk, save: guardedSave, shouldStop: stopped };
}

/** Starts a job and says at once which run it is, so the screen can watch it. `done` settles when it needs the person or finishes a batch. */
async function ensureHistory(): Promise<void> {
  if (!useWorkflowRuns.persist.hasHydrated()) await useWorkflowRuns.persist.rehydrate();
  if (!useWorkflowRuns.persist.hasHydrated()) throw new Error('Workflow history is unavailable. Existing records have not been changed.');
  await workflowHistoryStorage.flush();
}

async function runOperation(
  id: string,
  work: (context: { op: ActiveOp; generation: number }) => Promise<AnyRun>,
  options: { generation?: number } = {},
): Promise<AnyRun> {
  if (activeOps.has(id)) throw new Error('This job is already running.');
  const stored = storedRun(id);
  const generation = options.generation ?? stored?.generation ?? 1;
  const op: ActiveOp = { cancelled: false, generation };
  activeOps.set(id, op);
  try {
    await ensureHistory();
    if (op.cancelled) { const cur = storedRun(id); if (cur) return cur; throw new StoppedError(); }
    const result = await work({ op, generation });
    if (op.cancelled) return storedRun(id) ?? result;
    await workflowHistoryStorage.flush();
    return result;
  } catch (error) {
    if (op.cancelled) { const cur = storedRun(id); if (cur) return cur; }
    throw error;
  } finally {
    if (activeOps.get(id) === op) activeOps.delete(id);
  }
}

function startingContext(wf: Workflow<any>, input: { text: string; fields: Record<string, string>; sources?: WorkflowSource[] }) {
  const { text, fields, sources = [] } = input;
  const id = wf.id;
  const ctx = wf.input.make(composeWorkflowInput(text, sources), fields);
  if (id === 'accountant') {
    if (fields.companyId) {
      if (!accountingAvailable()) throw new Error('Company statements require device encryption.');
      const scoped = scopeFor(fields.companyId, fields.accountId);
      if (scoped.scope.commodity !== 'CURRENCY:USD') throw new Error('The statement text converter currently supports USD accounts. GnuCash book reports preserve all imported currencies.');
      const year = fields.year === undefined ? new Date().getFullYear() : Number(fields.year);
      if (!Number.isInteger(year) || year < 1900 || year > 2100) throw new Error('Enter a statement year between 1900 and 2100.');
      Object.assign(ctx, scoped, { year });
    } else ctx.rules = useWorkflowRuns.getState().rules;
  }
  return ctx;
}

function workflowFor(run: AnyRun): Workflow<any> {
  const gate = skillGateError(run.workflowId);
  if (gate) throw new Error(gate);
  const wf = workflowById(run.workflowId);
  if (!wf) throw new Error('This job is not available any more.');
  return wf;
}

// eslint-disable-next-line max-params -- id, draft text, fields and the optional checkpoint hook are the public call shape.
export function beginWorkflow(id: string, text: string, fields: Record<string, string> = {}, options: { onCheckpoint?: (run: AnyRun) => void; sources?: WorkflowSource[] } = {}): { runId: string; done: Promise<AnyRun> } {
  const gate = skillGateError(id);
  if (gate) return { runId: '', done: Promise.reject(new Error(gate)) };
  const wf = workflowById(id);
  if (!wf) return { runId: '', done: Promise.reject(new Error('This job is not available any more.')) };
  let ctx: any;
  try {
    ctx = startingContext(wf, { text, fields, sources: options.sources ?? [] });
  } catch (e) {
    return { runId: '', done: Promise.reject(e instanceof Error ? e : new Error(String(e))) };
  }
  const runId = localUniqueId('wf');
  const done = runOperation(runId, ({ op, generation }) => advance(wf, newRun(wf, runId, ctx), depsFor(wf, ctx?.scope, { runId, op, generation, onCheckpoint: options.onCheckpoint })), { generation: 1 });
  return { runId, done };
}

/** The titles of a job's steps, in order (empty when the job is gone). */
export const stepTitles = (workflowId: string): string[] => workflowById(workflowId)?.steps.map((s) => s.title) ?? [];

function currentRun(run: AnyRun): AnyRun {
  const current = storedRun(run.id);
  if (!current || current.step !== run.step || current.status !== run.status || (current.generation ?? 1) !== (run.generation ?? 1)) {
    throw new Error('This job has changed. Open its current step and try again.');
  }
  return current;
}

export const answerRun = (run: AnyRun, answers: Record<string, string>): Promise<AnyRun> => runOperation(run.id, ({ op, generation }) => {
  const cur = currentRun(run);
  const wf = workflowFor(cur);
  return answer(wf, cur, { answers, deps: depsFor(wf, cur.ctx?.scope, { runId: run.id, op, generation }) });
});

async function saveAccountingRules(run: AnyRun): Promise<AnyRun> {
  try {
    await require('../accounting/workspace').loadAccounting();
    await rememberRules(run.ctx.scope, run.ctx.taughtRules);
    const next: AnyRun = { ...run, rulesSaved: true, rulesError: undefined };
    useWorkflowRuns.getState().put(next);
    return next;
  } catch (e) {
    // The statement itself is complete and saved. The rules failure is reported on the run and retried on its own.
    const next: AnyRun = { ...run, rulesSaved: false, rulesError: String((e as Error)?.message || e) };
    useWorkflowRuns.getState().put(next);
    return next;
  }
}

/** Retries only the category-rules save of a completed statement. It never runs the statement again. */
export async function retryRulesSave(run: AnyRun): Promise<AnyRun> {
  const cur = storedRun(run.id) ?? run;
  if (cur.workflowId !== 'accountant' || cur.status !== 'done' || !cur.ctx?.scope || !Object.keys(cur.ctx.taughtRules ?? {}).length) return cur;
  if (cur.rulesSaved) return cur;
  const next = await saveAccountingRules(cur);
  try { await workflowHistoryStorage.flush(); } catch { /* shown on the run as a rules error */ }
  return next;
}

export async function approveRun(run: AnyRun): Promise<AnyRun> {
  return runOperation(run.id, async ({ op, generation }) => {
    const cur = currentRun(run);
    const wf = workflowFor(cur);
    let result = await approve(wf, cur, depsFor(wf, cur.ctx?.scope, { runId: run.id, op, generation }));
    if (result.workflowId === 'accountant' && result.status === 'done' && result.ctx?.scope && Object.keys(result.ctx.taughtRules ?? {}).length) {
      result = await saveAccountingRules(result);
    }
    return result;
  });
}

/** Correct an extracted field before approval. No value outside the original record may enter the CSV. */
export function editExtractionRun(run: AnyRun, edit: ExtractionEdit): Promise<AnyRun> {
  return runOperation(run.id, async () => {
    const cur = currentRun(run);
    if (cur.workflowId !== 'structured-extraction' || cur.status !== 'waiting' || cur.waiting?.stepId !== 'review') throw new Error('Open an extraction awaiting review.');
    const wf = workflowFor(cur);
    const rows = reviewExtraction(cur.ctx, edit);
    const edited: AnyRun = { ...cur, ctx: { ...cur.ctx, rows }, waiting: { ...cur.waiting, summary: extractionSummary(rows) } };
    const next = refreshWaitingRevision(wf, edited);
    save(next);
    return next;
  });
}

/** Stops a run at once, even while a step is busy. The bumped generation rejects any output that arrives later. */
export async function cancelRun(run: AnyRun): Promise<AnyRun> {
  const stored = storedRun(run.id) ?? run;
  const op = activeOps.get(run.id);
  if (op) op.cancelled = true;
  const stopped = cancel(stored);
  useWorkflowRuns.getState().put(stopped);
  try { await workflowHistoryStorage.flush(); } catch { /* the in-memory stop and the cancelled generation still hold */ }
  return stopped;
}

/** Carries on a run left waiting, interrupted or between bounded batches. Rechecks the skill gate first. */
export function resumeRun(run: AnyRun): Promise<AnyRun> {
  const gate = skillGateError(run.workflowId);
  if (gate) return Promise.reject(new Error(gate));
  if (run.status === 'cancelled') return Promise.resolve(storedRun(run.id) ?? run);
  return runOperation(run.id, ({ op, generation }) => {
    const cur = currentRun(run);
    const wf = workflowFor(cur);
    if (cur.status === 'running' || cur.status === 'failed') {
      return advance(wf, cur, depsFor(wf, cur.ctx?.scope, { runId: run.id, op, generation }));
    }
    return Promise.resolve(cur);
  });
}
