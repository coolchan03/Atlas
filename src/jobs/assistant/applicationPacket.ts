/**
 * Application packet for one saved job. A packet keeps the posting link, every question still waiting
 * for the person (the form's own questions plus any required page fields found later), and what was
 * already filled. Saving a packet is local only; no application is sent.
 */
import type { ApplicationFieldKind, ApplicationPlan } from './applicationPlan';
import { answerKey, findSavedAnswer, type AnswerBankEntry } from './applicationAnswers';

export interface BatchQuestion {
  key: string;
  fieldId?: string;
  label: string;
  question: string;
  kind: ApplicationFieldKind | 'page';
  required: boolean;
  maxLength?: number;
  options?: string[];
  fromPage?: boolean;
}

export interface FilledFieldRecord {
  id?: number;
  label: string;
  fieldId?: string;
  source: string;
}

export type PacketStatus =
  | 'needs_answers'
  | 'ready_to_fill'
  | 'filled'
  | 'needs_review'
  | 'paused'
  | 'submitted'
  | 'failed';

export interface ApplicationPacket {
  jobId: string;
  jobTitle: string;
  company: string;
  url?: string;
  status: PacketStatus;
  questions: BatchQuestion[];
  filledFields: FilledFieldRecord[];
  /** Required page fields found on the form that still need a text answer. */
  pageQuestions: BatchQuestion[];
  /** A resume addition built from confirmed factual answers; the original resume stays unchanged. */
  refinedResume?: string;
  filledAt?: number;
  checkedAt?: number;
  message?: string;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

export function packetScope(job: { company?: string }): string {
  return normalizeScope(job.company ?? '');
}

function normalizeScope(value: string): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** All form questions still waiting for an answer, gathered once so the person sees one batch. */
export function batchQuestionsFromPlan(plan: ApplicationPlan, job: { company?: string }): BatchQuestion[] {
  const seen = new Set<string>();
  const questions: BatchQuestion[] = [];
  for (const field of plan.fields) {
    if (field.status !== 'ask' || field.outsideAssistanceAllowed === false) continue;
    const question = field.question ?? field.label;
    const scope = field.kind === 'why_company' ? packetScope(job) : undefined;
    const key = answerKey(question, { scope });
    if (seen.has(key)) continue;
    seen.add(key);
    questions.push({
      key,
      fieldId: field.id,
      label: field.label,
      question,
      kind: field.kind,
      required: field.required !== false,
      ...(field.maxLength !== undefined ? { maxLength: field.maxLength } : {}),
    });
  }
  return questions;
}

/** Turns a free-text page field into one batch question with a stable key. */
export function pageBatchQuestion(label: string, opts: { required?: boolean; options?: string[] } = {}): BatchQuestion {
  const clean = String(label ?? '').replace(/\s+/g, ' ').trim() || 'Additional question';
  const question = `What should go in the form field "${clean}"?`;
  return {
    key: answerKey(question),
    label: clean,
    question,
    kind: 'page',
    required: opts.required !== false,
    ...(opts.options?.length ? { options: opts.options.slice(0, 40) } : {}),
    fromPage: true,
  };
}

function dedupeQuestions(questions: BatchQuestion[]): BatchQuestion[] {
  const seen = new Set<string>();
  const out: BatchQuestion[] = [];
  for (const question of questions) {
    const fingerprint = question.key || answerKey(question.question);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    out.push(question);
  }
  return out;
}

export interface BuildPacketInput {
  job: { id: string; company: string; title: string; link?: string; applicationUrl?: string };
  plan: ApplicationPlan;
  bank: AnswerBankEntry[];
  pageQuestions?: BatchQuestion[];
  filledFields?: FilledFieldRecord[];
  refinedResume?: string;
  status?: PacketStatus;
  message?: string;
  lastError?: string;
  now: number;
  existing?: ApplicationPacket;
}

/** Builds or updates a packet. Questions already answered in the bank are left out of the outstanding batch. */
export function buildApplicationPacket(input: BuildPacketInput): ApplicationPacket {
  const url = input.job.applicationUrl ?? input.job.link;
  const hasAnswer = (question: BatchQuestion): boolean => !!findSavedAnswer(input.bank, question.question, { key: question.key, kind: question.kind });
  const planQuestions = batchQuestionsFromPlan(input.plan, input.job).filter((question) => !hasAnswer(question));
  const pageQuestions = (input.pageQuestions ?? input.existing?.pageQuestions ?? []).filter((question) => !hasAnswer(question));
  const unanswered = dedupeQuestions([...planQuestions, ...pageQuestions]);
  const status: PacketStatus = input.status
    ?? (unanswered.length ? 'needs_answers' : input.filledFields?.length ? 'filled' : 'ready_to_fill');
  return {
    jobId: input.job.id,
    jobTitle: input.job.title,
    company: input.job.company,
    ...(url ? { url } : {}),
    status,
    questions: unanswered,
    pageQuestions,
    filledFields: input.filledFields ?? input.existing?.filledFields ?? [],
    ...(input.refinedResume ?? input.existing?.refinedResume ? { refinedResume: input.refinedResume ?? input.existing?.refinedResume } : {}),
    ...(input.message ?? input.existing?.message ? { message: input.message ?? input.existing?.message } : {}),
    ...(input.lastError ? { lastError: input.lastError } : {}),
    createdAt: input.existing?.createdAt ?? input.now,
    updatedAt: input.now,
    ...(input.status === 'filled' || input.status === 'needs_review' ? { filledAt: input.now } : {}),
    checkedAt: input.now,
  };
}
