import { logIgnored } from '../utils/logIgnored';
/**
 * A small engine for multi-step jobs. A workflow is a fixed list of steps; the person sees each step and approves
 * the ones that matter. Four kinds of step:
 *   code     plain deterministic work (parsing, arithmetic, writing a file)
 *   model    ask the AI; its answer is checked by code before it is used
 *   ask      stop and ask the person something, then carry on with the answers
 *   confirm  show the result and wait for approval
 * The state of a run is plain data, saved after every step, so a run survives the app being closed. The engine
 * holds no screen code; a screen shows `waiting` and sends the person's answers back.
 *
 * Every pause pins the workflow definition revision, the waiting step id and a hash of the waiting content. A changed
 * helper cannot use an old approval or old answers: the stale reply is refused and the current review is opened again.
 * A stop request is honoured at every await and invalidates the run generation so late output is never saved.
 */
export interface Question { id: string; text: string; options?: string[]; answer?: string }
type Step<C> = (
  | { kind: 'code'; id: string; title: string; run: (ctx: C) => Partial<C> | Promise<Partial<C>> }
  | { kind: 'model'; id: string; title: string; run: (ctx: C, ask: Ask) => Partial<C> | Promise<Partial<C>> }
  | { kind: 'ask'; id: string; title: string; questions: (ctx: C) => Question[]; apply: (ctx: C, answers: Record<string, string>) => Partial<C> }
  | { kind: 'confirm'; id: string; title: string; summary: (ctx: C) => string }) & { when?: (ctx: C) => boolean };
export type Ask = (system: string, user: string) => Promise<string>;
/** What a run needs from outside: the model, and where to save the state after each step. */
export interface Deps<C> {
  ask: Ask;
  save?: (r: Run<C>) => void;
  /** True once the person pressed Stop, or the run was cancelled elsewhere. Checked at every await. */
  shouldStop?: () => boolean;
  signal?: AbortSignal;
}
/** One extra thing a job asks for before it starts: a few choices, or a line of text. */
export interface InputField { id: string; label: string; options?: string[]; placeholder?: string }
/** What a job asks the person for, and how that becomes the starting state of a run. */
interface WorkflowInput<C> {
  help: string;
  placeholder?: string;
  /** Shortest text worth starting with. */
  minChars: number;
  fields?: InputField[];
  /** Offer the person's finished recordings as the source of the text. */
  fromRecording?: boolean;
  /** Offer to fill the text from a photo: `read` turns the picture into the text (a list of what it shows). */
  fromPhoto?: { label: string; read: (uri: string, mime: string | undefined) => Promise<string>; /** The id of the extra field the reading goes into, when it is not the main text. */ field?: string; /** Join separate photo records without changing their boundaries. */ separator?: string };
  make: (text: string, fields: Record<string, string>) => C;
}
export interface WorkflowStepPreview { index: number; label: string; kind: string; tools?: string[]; textOnly?: boolean }
export interface WorkflowPreview {
  steps: WorkflowStepPreview[];
  /** True when every model step is plain text guidance with no app tool. */
  textOnly?: boolean;
  tools?: string[];
  /** True when the helper has many or long steps and needs a preview before it starts. */
  ambiguous?: boolean;
  note?: string;
}
export interface Workflow<C> {
  id: string; title: string; summary: string; input: WorkflowInput<C>; steps: Step<C>[];
  /** Everything that defines the instructions, so an edit gets a new definition revision. Built-in jobs may omit it. */
  source?: string;
  /** Stop after this many finished steps and keep the saved cursor, so a long job runs in bounded batches. */
  batchSize?: number;
  preview?: WorkflowPreview;
}

type RunStatus = 'running' | 'waiting' | 'done' | 'failed' | 'cancelled';
export interface Waiting {
  kind: 'ask' | 'confirm'; stepId: string; title: string; questions?: Question[]; summary?: string;
  /** The workflow definition revision when this pause opened. */
  definitionRevision?: string;
  /** Hash of the run content when this pause opened. */
  contentRevision?: string;
}
export interface Run<C> {
  id: string;
  workflowId: string;
  ctx: C;
  /** Index of the step to run next. */
  step: number;
  status: RunStatus;
  waiting?: Waiting;
  error?: string;
  /** One line per finished step, for the screen. */
  log: string[];
  startedAt: number;
  /** Bumped on stop; earlier in-flight work is stale and is not saved. */
  generation?: number;
  /** The pinned workflow definition revision. */
  definitionRevision?: string;
  /** A plain message for the person, such as a reopened review. */
  notice?: string;
  /** Set when accounting category rules were saved (or why they were not). */
  rulesSaved?: boolean;
  rulesError?: string;
}

/** A short stable fingerprint (two 32-bit hashes plus the length). Enough to detect edits, not a security hash. */
function hashText(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}-${text.length}`;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, stableValue(record[key])]));
  }
  return typeof value === 'function' ? '[function]' : value;
}

/** The revision of a workflow definition: its id, title, input fields, step ids/kinds/titles and source. Pure. */
export function workflowRevision<C>(workflow: Workflow<C>): string {
  return hashText(JSON.stringify({
    id: workflow.id,
    title: workflow.title,
    fields: (workflow.input.fields ?? []).map((field) => ({ id: field.id, label: field.label, options: field.options ?? [] })),
    steps: workflow.steps.map((step) => ({ id: step.id, kind: step.kind, title: step.title })),
    source: workflow.source ?? '',
  }));
}

/** A revision of the run's current step and content. Pure. */
function contentRevisionFor<C>(run: Run<C>, definitionRevision: string): string {
  return hashText(JSON.stringify(stableValue({ step: run.step, definitionRevision, ctx: run.ctx })));
}

function sealWaiting<C>(workflow: Workflow<C>, run: Run<C>, base: Waiting): Waiting {
  const definitionRevision = workflowRevision(workflow);
  return { ...base, definitionRevision, contentRevision: contentRevisionFor({ ...run, definitionRevision }, definitionRevision) };
}

function waitingFromStep<C>(workflow: Workflow<C>, run: Run<C>, step: Step<C>): Waiting | null {
  if (step.kind === 'confirm') {
    const base: Waiting = { kind: 'confirm', stepId: step.id, title: step.title, summary: step.summary(run.ctx) };
    return sealWaiting(workflow, run, base);
  }
  if (step.kind === 'ask') {
    const questions = step.questions(run.ctx);
    if (!questions.length) return null;
    const base: Waiting = { kind: 'ask', stepId: step.id, title: step.title, questions };
    return sealWaiting(workflow, run, base);
  }
  return null;
}

/** Why a waiting reply is stale, or null when it still matches the pinned definition, step and content. Pure. */
function staleReason<C>(input: { workflow: Workflow<C>; run: Run<C>; step: Step<C>; kind: 'ask' | 'confirm' }): string | null {
  const { workflow, run, step, kind } = input;
  if (!run.waiting || run.waiting.kind !== kind) return 'The waiting state is missing.';
  const revision = workflowRevision(workflow);
  if (run.definitionRevision && run.definitionRevision !== revision) return 'The helper was edited while it was waiting.';
  if (run.waiting.stepId !== step.id) return 'The waiting step changed.';
  if (run.waiting.contentRevision) {
    const current = contentRevisionFor({ ...run, definitionRevision: revision }, revision);
    if (run.waiting.contentRevision !== current) return 'The waiting content changed.';
  }
  return null;
}

/** Refuses a stale reply: never advances, reopens the current review (or fails plainly when the steps moved). */
function reopenWaiting<C>(input: { workflow: Workflow<C>; run: Run<C>; deps: Deps<C>; reason: string; kind: 'ask' | 'confirm' }): Run<C> {
  const { workflow, run, deps, reason, kind } = input;
  const revision = workflowRevision(workflow);
  const step = workflow.steps[run.step];
  const waiting = step && step.kind === kind ? waitingFromStep(workflow, run, step) : null;
  const title = step?.title ?? 'Review';
  const log = [...run.log, `${title}: review reopened (${reason})`];
  if (!waiting) {
    const failed: Run<C> = {
      ...run, definitionRevision: revision, status: 'failed', waiting: undefined,
      error: 'This helper changed while it was waiting and its steps moved. Start it again to review the new version.',
      notice: undefined, log,
    };
    deps.save?.(failed);
    return failed;
  }
  const reopened: Run<C> = {
    ...run, definitionRevision: revision, status: 'waiting', waiting, error: undefined,
    notice: `${reason} Review the updated content before you continue.`, log,
  };
  deps.save?.(reopened);
  return reopened;
}

/** Rebuilds the waiting content and its revision after an intentional edit (for example an extraction fix). Pure. */
export function refreshWaitingRevision<C>(workflow: Workflow<C>, run: Run<C>): Run<C> {
  if (run.status !== 'waiting' || !run.waiting) return run;
  const step = workflow.steps[run.step];
  if (!step || step.kind !== run.waiting.kind) return run;
  const waiting = waitingFromStep(workflow, run, step);
  return waiting ? { ...run, definitionRevision: workflowRevision(workflow), waiting } : run;
}

export const newRun = <C>(workflow: Workflow<C>, id: string, ctx: C): Run<C> =>
  ({
    id, workflowId: workflow.id, ctx, step: 0, status: 'running', log: [], startedAt: Date.now(),
    generation: 1, definitionRevision: workflowRevision(workflow),
  });

const stoppedRun = <C>(run: Run<C>, definitionRevision: string): Run<C> =>
  ({ ...run, definitionRevision, status: 'cancelled', waiting: undefined, error: undefined });

/**
 * Runs steps until one needs the person, the job is done, a step fails, the person stops it, or the bounded batch
 * for this call is finished (the saved cursor lets the next call carry on). Returns the new state; never throws.
 */
// eslint-disable-next-line complexity -- one run loop handles steps, waits, stops, batches and failures in order.
export async function advance<C>(workflow: Workflow<C>, run: Run<C>, deps: Deps<C>): Promise<Run<C>> {
  const { ask } = deps;
  const save = deps.save ?? (() => undefined);
  const revision = workflowRevision(workflow);
  if (run.status === 'cancelled') return run;
  if (run.definitionRevision && run.definitionRevision !== revision) {
    const failed: Run<C> = {
      ...run, definitionRevision: revision, status: 'failed', waiting: undefined, notice: undefined,
      error: 'This helper changed since this run started. Start it again so the new steps are reviewed.',
    };
    save(failed);
    return failed;
  }
  const stopped = (): boolean => deps.shouldStop?.() === true || deps.signal?.aborted === true;
  let state: Run<C> = { ...run, definitionRevision: revision, status: 'running', waiting: undefined, error: undefined, notice: undefined };
  if (stopped()) { const end = stoppedRun(state, revision); save(end); return end; }
  save(state); // the run is on show as running, at the step about to start, before that step is done
  let finishedThisCall = 0;
  const batch = workflow.batchSize && workflow.batchSize > 0 ? workflow.batchSize : 0;
  while (state.step < workflow.steps.length) {
    if (stopped()) { const end = stoppedRun(state, revision); save(end); return end; }
    if (batch && finishedThisCall >= batch) return state;
    const step = workflow.steps[state.step];
    try {
      if (step.when && !step.when(state.ctx)) {
        state = { ...state, step: state.step + 1, log: [...state.log, `${step.title}: skipped (condition not met)`] };
        finishedThisCall += 1;
        save(state);
        continue;
      }
      if (step.kind === 'ask') {
        const questions = step.questions(state.ctx);
        if (questions.length) {
          const waiting = sealWaiting(workflow, state, { kind: 'ask', stepId: step.id, title: step.title, questions });
          state = { ...state, status: 'waiting', waiting };
          save(state);
          return state;
        }
        state = { ...state, step: state.step + 1, log: [...state.log, `${step.title}: nothing to ask`] };
      } else if (step.kind === 'confirm') {
        const waiting = sealWaiting(workflow, state, { kind: 'confirm', stepId: step.id, title: step.title, summary: step.summary(state.ctx) });
        state = { ...state, status: 'waiting', waiting };
        save(state);
        return state;
      } else {
        const patch = await step.run(state.ctx, ask);
        if (stopped()) { const end = stoppedRun(state, revision); save(end); return end; }
        state = { ...state, ctx: { ...state.ctx, ...patch }, step: state.step + 1, log: [...state.log, `${step.title}: done`] };
      }
      finishedThisCall += 1;
      save(state);
      if (stopped()) { const end = stoppedRun(state, revision); save(end); return end; }
    } catch (e) {
      if (stopped()) { const end = stoppedRun(state, revision); save(end); return end; }
      state = { ...state, status: 'failed', error: `${step.title}: ${e instanceof Error ? e.message : String(e)}` };
      save(state);
      return state;
    }
  }
  if (stopped()) { const end = stoppedRun(state, revision); save(end); return end; }
  state = { ...state, status: 'done', waiting: undefined };
  save(state);
  return state;
}

/** Gives the person's answers to the waiting `ask` step and carries on. Stale answers are refused and the review reopened. */
export function answer<C>(workflow: Workflow<C>, run: Run<C>, input: { answers: Record<string, string>; deps: Deps<C> }): Promise<Run<C>> {
  const step = workflow.steps[run.step];
  if (run.status !== 'waiting' || step?.kind !== 'ask' || !run.waiting) return Promise.resolve(run);
  const reason = staleReason({ workflow, run, step, kind: 'ask' });
  if (reason) return Promise.resolve(reopenWaiting({ workflow, run, deps: input.deps, reason, kind: 'ask' }));
  const patch = step.apply(run.ctx, input.answers);
  return advance(workflow, { ...run, ctx: { ...run.ctx, ...patch }, step: run.step + 1, log: [...run.log, `${step.title}: answered`] }, input.deps);
}

/** Approves the waiting `confirm` step and carries on. Stale approvals are refused and the review reopened. */
export function approve<C>(workflow: Workflow<C>, run: Run<C>, deps: Deps<C>): Promise<Run<C>> {
  const step = workflow.steps[run.step];
  if (run.status !== 'waiting' || step?.kind !== 'confirm' || !run.waiting) return Promise.resolve(run);
  const reason = staleReason({ workflow, run, step, kind: 'confirm' });
  if (reason) return Promise.resolve(reopenWaiting({ workflow, run, deps, reason, kind: 'confirm' }));
  return advance(workflow, { ...run, step: run.step + 1, log: [...run.log, `${step.title}: approved`] }, deps);
}

/** Stops a run and bumps its generation, so work that finishes later is stale and is not saved. */
export const cancel = <C>(run: Run<C>): Run<C> => ({
  ...run, generation: (run.generation ?? 1) + 1, status: 'cancelled', waiting: undefined, error: undefined,
  notice: 'Stopped. The saved work is kept.', log: [...run.log, 'Stopped'],
});

/** The first JSON object or array in a model's reply, or null. Models wrap JSON in prose and code fences. */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const starts = ['{', '['].map((open) => ({ open, at: cleaned.indexOf(open) })).filter((m) => m.at >= 0).sort((x, y) => x.at - y.at);
  for (const { open, at } of starts) {
    const close = open === '{' ? '}' : ']';
    for (let end = cleaned.lastIndexOf(close); end > at; end = cleaned.lastIndexOf(close, end - 1)) {
      try { return JSON.parse(cleaned.slice(at, end + 1)); } catch (skippedError) { /* try a shorter slice */ logIgnored('engine.ts line 118')(skippedError); }
    }
  }
  return null;
}
