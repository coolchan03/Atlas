/**
 * Job application flow (audit C12). Collecting and tracking a posting is separate from preparing a resume and
 * cover letter, reviewing them, approving the submission and recording that the person submitted it in the
 * browser. Atlantis never submits an application by itself. Every step is recorded with its time and note.
 */
import { setStage, type Job, type JobApplicationFlow, type JobFlowEvent, type JobFlowPhase, type JobFlowStep } from './jobs';
export type { JobApplicationFlow, JobFlowEvent, JobFlowPhase, JobFlowStep } from './jobs';

export const JOB_FLOW_STEPS: Array<{ id: JobFlowStep; label: string }> = [
  { id: 'resume_tailored', label: 'Resume tailored for this job' },
  { id: 'cover_letter_ready', label: 'Cover letter ready' },
  { id: 'reviewed', label: 'Application reviewed by a person' },
  { id: 'approved', label: 'Submission approved by the person' },
  { id: 'submitted', label: 'Submitted by the person (recorded with evidence)' },
];

export function newJobFlow(now = Date.now()): JobApplicationFlow {
  return { phase: 'collected', history: [{ at: now, step: 'collected' }] };
}

/** The saved flow for a job, or a fresh one for jobs saved before the flow existed. */
export function flowOf(job: Job): JobApplicationFlow {
  return job.application ?? newJobFlow(job.createdAt);
}

function stepDone(flow: JobApplicationFlow, step: JobFlowStep): boolean {
  if (step === 'resume_tailored') return !!flow.resumeTailored;
  if (step === 'cover_letter_ready') return !!flow.coverLetterReady;
  if (step === 'reviewed') return flow.reviewedAt !== undefined;
  if (step === 'approved') return flow.approvedAt !== undefined;
  return flow.submittedAt !== undefined;
}

function pushEvent(history: JobFlowEvent[], event: JobFlowEvent): JobFlowEvent[] {
  return [...history, event].slice(-40);
}

function phaseAfter(flow: JobApplicationFlow): JobFlowPhase {
  if (flow.submittedAt !== undefined) return 'submitted';
  if (flow.approvedAt !== undefined) return 'approved';
  if (flow.reviewedAt !== undefined) return 'ready-for-review';
  if (flow.resumeTailored || flow.coverLetterReady) return 'preparing';
  return 'collected';
}

export interface FlowStepInput {
  note?: string;
  confirmation?: string;
  now?: number;
}

export interface FlowStepOutcome {
  ok: boolean;
  job: Job;
  message: string;
}

const clean = (value: string | undefined, max = 500): string => (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const PLACEHOLDER_CONFIRMATION = /^(x+|n\/?a|none|null|unknown|tbd|todo|pending|-+|test|dummy|placeholder|yes|submitted)$/i;

/** A real confirmation identifier from the site, or a plain reason it cannot be recorded. Never accepts a placeholder. */
export function confirmationProblem(confirmation: string | undefined): string | null {
  const c = clean(confirmation);
  if (!c) return 'Give the confirmation or evidence from the site (for example the confirmation text or reference).';
  if (c.length < 3 || PLACEHOLDER_CONFIRMATION.test(c) || !/[a-z0-9]/i.test(c)) {
    return 'Give the real confirmation identifier from the site (at least 3 characters, such as a reference number or confirmation text). Do not enter a placeholder.';
  }
  return null;
}

/** True only when a submission was recorded with a real confirmation identifier. */
export function hasSubmissionEvidence(job: Job): boolean {
  const flow = flowOf(job);
  return flow.submittedAt !== undefined && confirmationProblem(flow.confirmation) === null;
}

/** What must happen before this step, in plain words. Empty when the step may run now. */
export function flowBlocker(flow: JobApplicationFlow, step: JobFlowStep): string {
  if (step === 'reviewed' && (!flow.resumeTailored || !flow.coverLetterReady)) {
    return 'Tailor the resume and prepare the cover letter before the review.';
  }
  if (step === 'approved' && flow.reviewedAt === undefined) {
    return 'The application has not been reviewed yet. Record the review before asking for approval.';
  }
  if (step === 'submitted' && flow.approvedAt === undefined) {
    return 'The application has not been reviewed and approved. Review it and approve the submission before recording a submission.';
  }
  return '';
}

/** Records one flow step. Returns a new job object; the caller saves it. Never performs an external action. */
export function advanceJobFlow(job: Job, step: JobFlowStep, input: FlowStepInput = {}): FlowStepOutcome {
  const now = input.now ?? Date.now();
  const flow = flowOf(job);
  if (stepDone(flow, step)) return { ok: true, job: { ...job, application: flow }, message: `${JOB_FLOW_STEPS.find((s) => s.id === step)?.label ?? step}: already recorded.` };
  const blocker = flowBlocker(flow, step);
  if (blocker) return { ok: false, job, message: `Not recorded. ${blocker}` };
  const note = clean(input.note);
  return applyFlowStep({ job, flow, step, note, confirmation: clean(input.confirmation), now });
}

function applyFlowStep(args: { job: Job; flow: JobApplicationFlow; step: JobFlowStep; note: string; confirmation: string; now: number }): FlowStepOutcome {
  const { job, flow, step, note, confirmation, now } = args;
  let next: JobApplicationFlow = { ...flow };
  let message: string;
  if (step === 'resume_tailored') {
    next.resumeTailored = true;
    message = 'Resume tailoring recorded. Save the tailored resume in Resume tools so it stays with this job.';
  } else if (step === 'cover_letter_ready') {
    next.coverLetterReady = true;
    message = 'Cover letter ready recorded. The person can edit it in Job applications before the review.';
  } else if (step === 'reviewed') {
    if (!note) return { ok: false, job, message: 'Not recorded. A review needs a short note about what the person checked.' };
    next.reviewedAt = now;
    next.reviewNote = note;
    message = 'Review recorded. The person must approve the submission before it is sent.';
  } else if (step === 'approved') {
    next.approvedAt = now;
    message = 'Submission approved. Atlantis still does not submit by itself: the person submits in the browser (browse_autofill can fill the form), then records the confirmation.';
  } else {
    const problem = confirmationProblem(confirmation);
    if (problem) return { ok: false, job, message: `Not recorded. ${problem}` };
    next.submittedAt = now;
    next.confirmation = confirmation;
    message = 'Submission recorded with its confirmation identifier. The job is now marked applied. Atlantis did not send the application: the person submitted it in the browser and gave this confirmation.';
  }
  next.phase = phaseAfter(next);
  next.history = pushEvent(next.history, { at: now, step, ...(note ? { note } : {}) });
  const updated = step === 'submitted' ? setStage({ ...job, application: next }, 'applied', now) : { ...job, application: next, updatedAt: now };
  return { ok: true, job: updated, message };
}

/** The next step a person or agent should do, or null when the flow is complete. */
export function nextFlowStep(job: Job): JobFlowStep | null {
  const flow = flowOf(job);
  return JOB_FLOW_STEPS.map((item) => item.id).find((step) => !stepDone(flow, step)) ?? null;
}

/** Plain-text state of the application flow, for the chat tool and previews. */
export function jobFlowSummary(job: Job): string {
  const flow = flowOf(job);
  const next = nextFlowStep(job);
  const lines = [
    `Application flow for ${job.title} at ${job.company}: ${flow.phase}`,
    ...JOB_FLOW_STEPS.map((step) => `${stepDone(flow, step.id) ? '[x]' : '[ ]'} ${step.label}`),
    flow.reviewNote ? `Review note: ${flow.reviewNote}` : '',
    flow.confirmation ? `Submission confirmation: ${flow.confirmation}` : '',
    next ? `Next step: ${next}.` : 'All steps are recorded.',
    'Atlantis does not submit job applications by itself. The person submits in the browser; browse_autofill can fill form fields but does not submit. This flow only records each step, and a submitted status needs a review, approval and a real confirmation identifier from the site.',
  ];
  return lines.filter(Boolean).join('\n');
}
