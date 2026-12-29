/**
 * Shared application workflow used by the job screen, the chat tool and the browser auto-fill step.
 * It builds the application plan from confirmed facts, applies reusable saved answers, gathers all
 * outstanding questions into one packet, and builds a resume addition from confirmed factual answers.
 */
import type { Job } from '../jobs';
import type { ResumeFile } from '../../resume/resumeStore';
import type { AboutMe } from '../../stores/aboutMeStore';
import type { JobPreferences } from '../jobPreferences';
import { useJobs } from '../jobStore';
import { useResumeFiles } from '../../resume/resumeStore';
import { useAboutMe } from '../../stores/aboutMeStore';
import { useJobPreferences } from '../jobPreferences';
import { useJobAssistant } from './assistantStore';
import type { ApplicationDraft } from './applicationDraft';
import type { ExperienceEntry } from './experiences';
import type { EmployerBrief } from './searchTypes';
import { APPLICATION_FORM_FIELDS, planApplicationFields, type ApplicationPlan } from './applicationPlan';
import { buildApplicationProfile } from './applicationProfile';
import { answerKey, applyAnswerBankToPlan, buildRefinedResumeText, refineApplicationAnswer, type AnswerBankEntry } from './applicationAnswers';
import { buildApplicationPacket, type ApplicationPacket, type BatchQuestion } from './applicationPacket';

export interface JobPlanInput {
  job: Job;
  app: ApplicationDraft;
  brief?: EmployerBrief;
  experiences: ExperienceEntry[];
  useOnceExperience?: ExperienceEntry;
  resumes: ResumeFile[];
  defaultResumeId?: string | null;
  about: AboutMe;
  preferences: JobPreferences;
  bank: AnswerBankEntry[];
  now: number;
}

export function chosenResumeFor(input: { job: Job; resumes: ResumeFile[]; defaultResumeId?: string | null }): ResumeFile | undefined {
  return input.resumes.find((resume) => resume.id === input.job.resumeId)
    ?? input.resumes.find((resume) => resume.id === input.defaultResumeId)
    ?? input.resumes[0];
}

function whyCompanyFor(brief: EmployerBrief | undefined, app: ApplicationDraft, experiences: ExperienceEntry[]) {
  const verifiedFact = brief?.facts.find((fact) => fact.kind !== 'inferred');
  const example = experiences.find((entry) => entry.result.trim() || entry.situation.trim());
  if (!verifiedFact || !app.whyGoal?.trim() || !example) return undefined;
  return {
    verifiedFact: verifiedFact.text,
    ...(verifiedFact.sourceUrl ? { sourceUrl: verifiedFact.sourceUrl } : {}),
    goal: app.whyGoal.trim(),
    example: example.result.trim() || example.situation.trim(),
  };
}

/** Applies answers typed for this one job on top of the shared plan. */
function applyJobFieldAnswers(plan: ApplicationPlan, overrides: Record<string, string> | undefined): ApplicationPlan {
  if (!overrides || !Object.keys(overrides).length) return plan;
  const fields = plan.fields.map((field) => (overrides[field.id] !== undefined
    ? { ...field, status: 'fill' as const, value: overrides[field.id], source: 'typed for this job', notes: ['Typed by the person for this job.'] }
    : field));
  const blocking = fields.filter((field) => field.status === 'ask' || field.status === 'pause');
  const completed: Record<string, string> = {};
  for (const field of fields) if (field.status === 'fill' && field.value !== undefined) completed[field.id] = field.value;
  return {
    ...plan,
    fields,
    blocking,
    completed: { ...plan.completed, ...completed },
    progress: { ...plan.progress, ...completed },
    paused: fields.some((field) => field.status === 'pause'),
    readyForReview: blocking.length === 0,
  };
}

/** Builds the full application plan: confirmed facts, employer research, reusable saved answers, then this job's edits. */
export function planJobApplication(input: JobPlanInput): ApplicationPlan {
  const { job, app, brief } = input;
  const chosen = chosenResumeFor(input);
  const profile = buildApplicationProfile({ about: input.about, resumeText: chosen?.text ?? '', minimumPay: input.preferences.minimumPay });
  const experiences = [...input.experiences, ...(input.useOnceExperience ? [input.useOnceExperience] : [])];
  const whyCompany = whyCompanyFor(brief, app, experiences);
  const researchFacts = brief?.facts.map((fact) => ({
    claim: fact.text,
    kind: fact.kind === 'employer-claim' ? 'employer_claim' as const : fact.kind === 'third-party-report' ? 'third_party' as const : 'inferred' as const,
    ...(fact.sourceUrl ? { url: fact.sourceUrl } : {}),
    date: new Date(fact.retrievedAt).toISOString().slice(0, 10),
  }));
  const base = planApplicationFields({
    form: APPLICATION_FORM_FIELDS,
    profile,
    job: { employer: job.company, title: job.title, posting: job.posting, ...(job.requisitionId ? { requisitionId: job.requisitionId } : {}) },
    ...(researchFacts ? { employerResearch: { facts: researchFacts } } : {}),
    ...(whyCompany ? { whyCompany } : {}),
    behavioralAnswers: app.behavioral?.form ? { behavioral: app.behavioral.form } : {},
    ...(job.pay ? { pay: { posted: job.pay.raw ?? `${job.pay.currency ?? '$'}${job.pay.min ?? ''}` } } : {}),
    preserveProgress: app.planProgress,
    now: input.now,
  });
  const reused = applyAnswerBankToPlan(base, input.bank, { employer: job.company, jobId: job.id, now: input.now });
  return applyJobFieldAnswers(reused, app.fieldAnswers);
}

/** Gathers all plan questions that do not already have a reusable saved answer. */
export function outstandingQuestions(plan: ApplicationPlan, bank: AnswerBankEntry[], job: { company?: string }): BatchQuestion[] {
  const packet = buildApplicationPacket({
    job: { id: 'preview', company: job.company ?? '', title: '' },
    plan, bank, pageQuestions: [], now: Date.now(),
  });
  return packet.questions;
}

function currentPlanContext(job: Job, now: number) {
  const state = useJobAssistant.getState();
  const resumeState = useResumeFiles.getState();
  const plan = planJobApplication({
    job, app: state.applications[job.id] ?? {}, brief: state.briefs[job.id],
    experiences: state.experiences, useOnceExperience: state.useOnceExperience,
    resumes: resumeState.files, defaultResumeId: resumeState.inUseId,
    about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences,
    bank: state.answerBank, now,
  });
  return { state, plan };
}

/** Prepares and saves the packet for one job without opening a browser or sending anything. */
export function prepareApplicationPacketForJob(
  job: Job,
  opts: { now?: number; pageQuestions?: BatchQuestion[]; status?: ApplicationPacket['status']; message?: string; lastError?: string } = {},
): ApplicationPacket {
  const now = opts.now ?? Date.now();
  const { state, plan } = currentPlanContext(job, now);
  const existing = state.packets[job.id];
  const pageQuestions = opts.pageQuestions ?? existing?.pageQuestions ?? [];
  const packet = buildApplicationPacket({
    job, plan, bank: state.answerBank, pageQuestions,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.message ? { message: opts.message } : {}),
    ...(opts.lastError ? { lastError: opts.lastError } : {}),
    existing, now,
  });
  state.setPacket(job.id, packet);
  return packet;
}

/** Saves one answer from a batch and returns the value refined for that field. */
function recordBatchAnswer(input: { job: Job; question: BatchQuestion; raw: string; now: number }): string {
  const { job, question, raw, now } = input;
  const refined = refineApplicationAnswer(raw, { fieldLimit: question.maxLength, kind: question.kind });
  useJobAssistant.getState().saveAnswer({
    key: question.key || answerKey(question.question, { scope: question.kind === 'why_company' ? job.company : undefined }),
    question: question.question,
    label: question.label,
    fieldId: question.fieldId,
    kind: question.kind,
    answer: raw,
    ...(refined !== raw ? { refinedAnswer: refined } : {}),
    jobId: job.id,
    jobTitle: job.title,
    ...(job.applicationUrl ?? job.link ? { url: job.applicationUrl ?? job.link } : {}),
    now,
  });
  return refined || raw;
}

/** Saves every answer from one batch, reuses it later, refines it for field limits and updates the packet. */
export function saveBatchAnswersForJob(
  jobId: string,
  answers: Record<string, string>,
  opts: { questions?: BatchQuestion[]; now?: number } = {},
): { saved: number; packet: ApplicationPacket | null; plan: ApplicationPlan | null; refinedResume?: string } {
  const now = opts.now ?? Date.now();
  const job = useJobs.getState().jobs.find((item) => item.id === jobId);
  if (!job) return { saved: 0, packet: null, plan: null };
  const state = useJobAssistant.getState();
  const existing = state.packets[jobId];
  const { plan: beforePlan } = currentPlanContext(job, now);
  const questions = opts.questions?.length ? opts.questions : existing?.questions ?? outstandingQuestions(beforePlan, state.answerBank, job);
  let saved = 0;
  const fieldAnswers: Record<string, string> = {};
  for (const question of questions) {
    const raw = String(answers[question.key] ?? '').trim();
    if (!raw) continue;
    const value = recordBatchAnswer({ job, question, raw, now });
    if (question.fieldId) fieldAnswers[question.fieldId] = value;
    saved += 1;
  }
  if (saved === 0) {
    const packet = existing ?? prepareApplicationPacketForJob(job, { now });
    return { saved, packet, plan: beforePlan };
  }
  const fresh = useJobAssistant.getState();
  const previous = fresh.applications[job.id] ?? {};
  fresh.setApplication(job.id, {
    fieldAnswers: { ...(previous.fieldAnswers ?? {}), ...fieldAnswers },
    planProgress: { ...(previous.planProgress ?? {}), ...fieldAnswers },
  });
  const after = currentPlanContext(job, now);
  const chosen = chosenResumeFor({ job, resumes: useResumeFiles.getState().files, defaultResumeId: useResumeFiles.getState().inUseId });
  const refinedResume = buildRefinedResumeText(chosen?.text ?? '', fresh.answerBank, { jobId: job.id, employer: job.company });
  const packet = buildApplicationPacket({
    job, plan: after.plan, bank: fresh.answerBank,
    pageQuestions: existing?.pageQuestions ?? [],
    ...(refinedResume !== (chosen?.text ?? '').trim() ? { refinedResume } : {}),
    existing, now,
    message: `${saved} answer${saved === 1 ? '' : 's'} saved and reused for future applications.`,
  });
  fresh.setPacket(job.id, packet);
  return { saved, packet, plan: after.plan, ...(packet.refinedResume ? { refinedResume: packet.refinedResume } : {}) };
}
