/**
 * Job applications, as plain data: one entry per job the person is going after, with its posting, stage, dates, a
 * follow-up day, the company notes and the cover letter written for it. Pure, so it is tested without the phone.
 */

import type { ApplicationChannel, OpeningSourceRef, PayInfo, PostingStatus } from './assistant/searchTypes';

export type JobFlowPhase = 'collected' | 'preparing' | 'ready-for-review' | 'approved' | 'submitted';
export type JobFlowStep = 'resume_tailored' | 'cover_letter_ready' | 'reviewed' | 'approved' | 'submitted';

export interface JobFlowEvent {
  at: number;
  step: string;
  note?: string;
}

export interface JobApplicationFlow {
  phase: JobFlowPhase;
  resumeTailored?: boolean;
  coverLetterReady?: boolean;
  reviewedAt?: number;
  reviewNote?: string;
  approvedAt?: number;
  submittedAt?: number;
  confirmation?: string;
  history: JobFlowEvent[];
}


export type JobStage = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected' | 'withdrawn';

export const JOB_STAGES: Array<{ id: JobStage; label: string }> = [
  { id: 'saved', label: 'Saved' },
  { id: 'applied', label: 'Applied' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
  { id: 'rejected', label: 'Not this time' },
  { id: 'withdrawn', label: 'Withdrawn' },
];

export interface Job {
  id: string;
  company: string;
  title: string;
  posting: string;
  link?: string;
  stage: JobStage;
  appliedAt?: number;
  interviewAt?: number;
  /** The day to follow up, as a local midnight. */
  followUpAt?: number;
  notes: string;
  /** What Atlas found about the company, with its sources. */
  companyBrief?: string;
  coverLetter?: string;
  /** The tailored resume kept in Resume tools. */
  resumeId?: string;
  /** Recorded application steps: tailoring, cover letter, review, approval and recorded submission. */
  application?: JobApplicationFlow;
  /** Verified opening details from the job assistant (all optional so older saved jobs still load). */
  requisitionId?: string;
  applicationUrl?: string;
  status?: PostingStatus;
  channel?: ApplicationChannel;
  location?: string;
  pay?: PayInfo;
  payUnknown?: boolean;
  locationRestrictionUnknown?: boolean;
  sources?: OpeningSourceRef[];
  dateChecked?: number;
  datePosted?: number;
  createdAt: number;
  updatedAt: number;
}

export const DAY = 24 * 60 * 60 * 1000;
/** Days after applying before a polite follow-up. */
export const FOLLOW_UP_DAYS = 7;
export const MAX_POSTING = 20_000;
const OPEN: JobStage[] = ['saved', 'applied', 'interview', 'offer'];

const startOfDay = (at: number): number => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };
const line = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Company and job title read from the top of a pasted posting. Either may come back empty; the person fixes them. */
export function readPosting(posting: string): { company: string; title: string } {
  const lines = posting.split(/\r?\n/).map(line).filter(Boolean).slice(0, 15);
  const field = (re: RegExp) => { for (const l of lines) { const m = l.match(re); if (m) return line(m[1]).slice(0, 80); } return ''; };
  let company = field(/^(?:company|employer|organi[sz]ation)\s*[:-]\s*(.+)$/i);
  let title = field(/^(?:job title|title|position|role)\s*[:-]\s*(.+)$/i);
  if (!company || !title) {
    for (const l of lines) {
      const m = l.match(/^(.{3,80}?)\s+(?:at|@)\s+(.{2,60})$/i);
      if (m) { title = title || line(m[1]); company = company || line(m[2]); break; }
    }
  }
  if (!company) company = field(/^about\s+(.{2,60})$/i);
  if (!title && lines[0] && lines[0].length <= 80 && !/[.!?]$/.test(lines[0])) title = lines[0];
  return { company, title };
}

export function newJob(input: { posting: string; company?: string; title?: string; link?: string }, now = Date.now()): Job {
  const read = readPosting(input.posting);
  return {
    id: `job-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    company: line(input.company ?? '') || read.company || 'Company',
    title: line(input.title ?? '') || read.title || 'Job',
    posting: input.posting.slice(0, MAX_POSTING),
    link: input.link?.trim() || undefined,
    stage: 'saved', notes: '', createdAt: now, updatedAt: now,
  };
}

/** Moves a job to a stage. Applying sets the applied day and a follow-up a week later, unless one is already set. */
export function setStage(job: Job, stage: JobStage, now = Date.now()): Job {
  const next: Job = { ...job, stage, updatedAt: now };
  if (stage === 'applied' && job.appliedAt === undefined) {
    next.appliedAt = now;
    if (job.followUpAt === undefined) next.followUpAt = startOfDay(now) + FOLLOW_UP_DAYS * DAY;
  }
  if (!OPEN.includes(stage) || stage === 'offer') next.followUpAt = undefined;
  return next;
}

export const isOpen = (job: Job): boolean => OPEN.includes(job.stage);

/** Jobs whose follow-up day has come, oldest first. */
export function followUpsDue(jobs: Job[], now = Date.now()): Job[] {
  const today = startOfDay(now);
  return jobs.filter((j) => isOpen(j) && j.followUpAt !== undefined && j.followUpAt <= today).sort((a, b) => (a.followUpAt ?? 0) - (b.followUpAt ?? 0));
}

export const stageLabel = (stage: JobStage): string => JOB_STAGES.find((s) => s.id === stage)?.label ?? stage;

/** One line per job for the chat tool and the briefing. */
export function jobLine(job: Job, now = Date.now()): string {
  const bits = [`${job.title} at ${job.company}`, stageLabel(job.stage)];
  if (job.appliedAt) bits.push(`applied ${Math.max(0, Math.round((startOfDay(now) - startOfDay(job.appliedAt)) / DAY))} days ago`);
  if (job.followUpAt && isOpen(job)) bits.push(`follow up ${new Date(job.followUpAt).toDateString()}`);
  return bits.join(', ');
}

export interface JobAlarm { id: string; at: number; title: string; body: string }

/** A 9 in the morning reminder on each open job's follow-up and interview day. */
export function jobAlarms(jobs: Job[], now: number): JobAlarm[] {
  const out: JobAlarm[] = [];
  for (const j of jobs.filter(isOpen)) {
    if (j.followUpAt !== undefined) {
      const at = j.followUpAt + 9 * 60 * 60 * 1000;
      if (at > now) out.push({ id: `job:${j.id}:follow:${at}`, at, title: `Follow up with ${j.company}`, body: `${j.title}: a short follow-up note is due. Tap to open Atlantis.` });
    }
    if (j.interviewAt !== undefined) {
      const at = startOfDay(j.interviewAt) + 8 * 60 * 60 * 1000;
      if (at > now && at < j.interviewAt) out.push({ id: `job:${j.id}:interview:${at}`, at, title: `Interview with ${j.company} today`, body: `${j.title}. Tap to practise in Atlantis.` });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 30);
}

/** Text handed to the mock interview and salary talk as their notes. */
export function practiceNotes(job: Job, resume: string): string {
  return [
    `JOB: ${job.title} at ${job.company}`,
    `POSTING:\n${job.posting.slice(0, 6000)}`,
    job.companyBrief ? `ABOUT THE COMPANY:\n${job.companyBrief.slice(0, 2500)}` : '',
    resume.trim() ? `RESUME:\n${resume.slice(0, 8000)}` : '',
  ].filter(Boolean).join('\n\n');
}

/** Extra job notes for Resume Roast. The posting, resume and cover letter come from the structured intake. */
export function resumeRoastJobNotes(job: Job): string {
  return [
    job.companyBrief ? `ABOUT THE COMPANY:\n${job.companyBrief.slice(0, 2500)}` : '',
    job.notes.trim() ? `JOB NOTES:\n${job.notes.slice(0, 1500)}` : '',
  ].filter(Boolean).join('\n\n');
}
