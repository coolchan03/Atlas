/**
 * Phase-aware progress (audit H08). A long task says which stage it is in: loading the model, planning, using a
 * tool, editing, validating or committed output. It also shows when it last changed and warns when a running task
 * has made no progress. Progress is inferred from real job state; nothing is invented. Pure.
 */
import type { DurableJob } from '../execution/types';
import type { TeamPhase } from '../teams/types';

export type ProgressPhase =
  | 'model_loading' | 'planning' | 'tool_use' | 'editing' | 'validating' | 'committed'
  | 'waiting' | 'unknown';

export const PHASE_STEPS: Array<{ id: ProgressPhase; label: string }> = [
  { id: 'model_loading', label: 'Model loading' },
  { id: 'planning', label: 'Planning' },
  { id: 'tool_use', label: 'Tool use' },
  { id: 'editing', label: 'Editing' },
  { id: 'validating', label: 'Validation' },
  { id: 'committed', label: 'Committed output' },
];

const PHASE_LABEL: Record<ProgressPhase, string> = {
  model_loading: 'Loading the model',
  planning: 'Planning',
  tool_use: 'Using tools',
  editing: 'Editing files or documents',
  validating: 'Checking the result',
  committed: 'Committed output',
  waiting: 'Waiting',
  unknown: 'In progress',
};

const PHASE_INDEX: Partial<Record<ProgressPhase, number>> = {
  model_loading: 0, planning: 1, tool_use: 2, editing: 3, validating: 4, committed: 5, waiting: 2,
};

const EDIT_PATTERN = /write|edit|document|spreadsheet|presentation|pdf|coding_task|create_web_page|manage_document|save|update_project/i;
const VALIDATE_PATTERN = /test|check|validat|lint|verify|run_checks|debug_code/i;
const READ_PATTERN = /tool|search|read|browse|fetch|web|list|github_read|capture|inspect/i;
const MODEL_PATTERN = /model|load|think|generat|loading model|first token/i;
const PLAN_PATTERN = /plan|step|goal|outline|decompos/i;

export interface PhaseStepState {
  id: ProgressPhase;
  label: string;
  state: 'done' | 'current' | 'pending';
}

export interface ProgressReport {
  phase: ProgressPhase;
  phaseLabel: string;
  steps: PhaseStepState[];
  lastActivityAt: number;
  lastActivityLabel: string;
  stalled: boolean;
  stallNote?: string;
  /** How long since the last change, in plain words. */
  sinceLabel: string;
}

function phaseFromText(text: string): ProgressPhase | null {
  if (!text) return null;
  if (VALIDATE_PATTERN.test(text)) return 'validating';
  if (EDIT_PATTERN.test(text)) return 'editing';
  if (MODEL_PATTERN.test(text)) return 'model_loading';
  if (PLAN_PATTERN.test(text)) return 'planning';
  if (READ_PATTERN.test(text)) return 'tool_use';
  return null;
}

function phaseFromStep(step: DurableJob['steps'][number]): ProgressPhase | null {
  if (step.tool) {
    if (VALIDATE_PATTERN.test(step.tool)) return 'validating';
    if (EDIT_PATTERN.test(step.tool)) return 'editing';
    if (READ_PATTERN.test(step.tool)) return 'tool_use';
  }
  return phaseFromText(`${step.title} ${step.status}`);
}

/** Which phase a durable job is in, inferred from its status, running step and latest activity. Pure. */
export function inferJobPhase(job: DurableJob): ProgressPhase {
  if (job.status === 'waiting_approval') return 'waiting';
  if (job.status === 'done') return 'committed';
  if (job.status === 'queued') return 'planning';
  const runningStep = [...job.steps].reverse().find((step) => step.status === 'running');
  const fromStep = runningStep ? phaseFromStep(runningStep) : null;
  const fromActivity = phaseFromText(job.activity ?? '');
  if (fromStep === 'editing' || fromStep === 'validating') return fromStep;
  if (fromActivity) return fromActivity;
  return fromStep ?? (job.status === 'running' ? 'tool_use' : 'unknown');
}

export function sinceText(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return 'just now';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return seconds <= 5 ? 'just now' : `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `${Math.floor(hours / 24)} day${Math.floor(hours / 24) === 1 ? '' : 's'} ago`;
}

function stepsFor(phase: ProgressPhase): PhaseStepState[] {
  const current = PHASE_INDEX[phase];
  return PHASE_STEPS.map((step, index) => {
    if (current === undefined) return { ...step, state: 'pending' };
    if (index < current) return { ...step, state: 'done' };
    if (index === current) return { ...step, state: 'current' };
    return { ...step, state: 'pending' };
  });
}

export interface PhaseReportInput {
  phase: ProgressPhase;
  running: boolean;
  updatedAt: number;
  activity?: string;
  done?: boolean;
}

/** Build the phase list, last-activity line and stalled warning from real timestamps. Pure. */
export function phaseReport(input: PhaseReportInput, now: number = Date.now(), stallMs: number = 120_000): ProgressReport {
  const age = Math.max(0, now - input.updatedAt);
  const stalled = input.running && age > stallMs;
  const base: ProgressReport = {
    phase: input.phase,
    phaseLabel: PHASE_LABEL[input.phase],
    steps: stepsFor(input.phase),
    lastActivityAt: input.updatedAt,
    lastActivityLabel: input.activity?.trim() || (input.done ? 'Finished.' : 'No activity recorded yet.'),
    stalled,
    sinceLabel: input.done ? 'Finished' : sinceText(age),
  };
  if (!stalled) return base;
  return {
    ...base,
    stallNote: `No change for ${sinceText(age).replace(/ ago$/, '')}. The model or a tool may be waiting. You can stop it and retry.`,
  };
}

/** Progress report for a durable job. Pure. */
export function progressReport(job: DurableJob, now: number = Date.now(), stallMs: number = 120_000): ProgressReport {
  const phase = inferJobPhase(job);
  return phaseReport({
    phase,
    running: job.status === 'running',
    updatedAt: job.updatedAt,
    activity: job.activity ?? job.note,
    done: job.status === 'done',
  }, now, stallMs);
}

/** Map a team phase to the same six-stage scale. Pure. */
export function phaseFromTeamPhase(phase?: TeamPhase): ProgressPhase {
  if (phase === 'awaiting_permission') return 'waiting';
  if (phase === 'done') return 'committed';
  if (phase === 'thinking' || phase === 'idle') return 'planning';
  if (phase === 'running') return 'tool_use';
  return 'unknown';
}
