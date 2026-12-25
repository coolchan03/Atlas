/** The chat tool for job applications: save a posting, move it through the stages, set a follow-up, list what is open. */
import type { ToolDefinition } from '../services/tools/types';
import { JOB_STAGES, followUpsDue, isOpen, jobLine, newJob, type Job, type JobStage } from './jobs';
import { MAX_JOBS, useJobs } from './jobStore';
import { JOB_FLOW_STEPS, advanceJobFlow, hasSubmissionEvidence, jobFlowSummary, type JobFlowStep } from './jobFlow';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const when = (v: unknown): number | undefined => {
  const m = str(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : undefined;
};

/** The one job whose company or title contains the words given, or null when none or several match. */
export function findJob(jobs: Job[], name: string): Job | null {
  const n = name.toLowerCase();
  const exact = jobs.filter((j) => j.id === name || j.company.toLowerCase() === n);
  if (exact.length === 1) return exact[0];
  const hits = jobs.filter((j) => `${j.title} at ${j.company}`.toLowerCase().includes(n));
  return hits.length === 1 ? hits[0] : null;
}

function jobAction(action: string, args: Record<string, unknown>, job: Job): string {
  const store = useJobs.getState();
  if (action === 'flow') return jobFlowSummary(job);
  if (action === 'application_step') {
    const step = str(args.step) as JobFlowStep;
    if (!JOB_FLOW_STEPS.some((item) => item.id === step)) throw new Error(`step must be one of ${JOB_FLOW_STEPS.map((item) => item.id).join(', ')}`);
    const outcome = advanceJobFlow(job, step, { note: str(args.note), confirmation: str(args.confirmation) });
    if (outcome.ok) store.update(job.id, {
      application: outcome.job.application, stage: outcome.job.stage, appliedAt: outcome.job.appliedAt, followUpAt: outcome.job.followUpAt,
    });
    return outcome.message;
  }
  if (action === 'stage') {
    const stage = str(args.stage).toLowerCase() as JobStage;
    if (!JOB_STAGES.some((s) => s.id === stage)) throw new Error(`stage must be one of ${JOB_STAGES.map((s) => s.id).join(', ')}`);
    if (stage === 'applied' && !hasSubmissionEvidence(job)) {
      throw new Error('Moving to applied needs a recorded submission with a real confirmation identifier. After the person submits in the browser, use application_step with step submitted and the confirmation from the site. Atlantis does not submit applications by itself.');
    }
    store.stage(job.id, stage);
    return `Moved ${job.title} at ${job.company} to ${stage}.`;
  }
  if (action === 'follow_up') {
    const at = when(args.date);
    if (at === undefined) throw new Error('date must be YYYY-MM-DD');
    store.update(job.id, { followUpAt: at });
    return `Follow-up for ${job.company} set for ${args.date}.`;
  }
  if (action === 'interview') {
    const at = Date.parse(str(args.date));
    if (Number.isNaN(at)) throw new Error('date must be a date and time, e.g. 2026-12-18T14:00');
    store.update(job.id, { interviewAt: at, stage: 'interview' });
    return `Interview with ${job.company} saved. A reminder comes that morning.`;
  }
  if (action === 'note') {
    if (!str(args.note).trim()) throw new Error('Say what to note.');
    store.update(job.id, { notes: `${job.notes}\n${str(args.note)}`.trim().slice(0, 4000) }); return `Note added to ${job.company}.`;
  }
  if (action === 'show') return [
    jobLine(job), jobFlowSummary(job), job.link ? `Link: ${job.link}` : '', job.notes,
    job.coverLetter ? `Cover letter:\n${job.coverLetter}` : '',
    job.companyBrief ? `Company brief:\n${job.companyBrief}` : '',
    `Posting:\n${job.posting.slice(0, 3000)}`,
  ].filter(Boolean).join('\n\n');
  throw new Error(`Unknown action: ${action}`);
}

export async function runJobTool(args: Record<string, unknown>): Promise<string> {
  const action = str(args.action) || 'list';
  const { jobs } = useJobs.getState();
  if (action === 'list') return jobs.filter(isOpen).map((j) => jobLine(j)).join('\n') || 'No open applications saved.';
  if (action === 'due') return followUpsDue(jobs).map((j) => `Follow up with ${j.company} (${j.title})`).join('\n') || 'No follow-ups are due.';
  if (action === 'add') {
    const posting = str(args.posting);
    if (!posting) throw new Error('Missing required parameter: posting');
    const job = newJob({ posting, company: str(args.company), title: str(args.title), link: str(args.link) });
    return useJobs.getState().add(job) ? `Saved ${job.title} at ${job.company}. Open Job applications to research the company, tailor the resume and write the cover letter.` : `The list is full (${MAX_JOBS} jobs). Remove some first.`;
  }
  const name = str(args.job);
  if (!name) throw new Error('Missing required parameter: job');
  const found = findJob(jobs, name);
  if (!found) return `No single saved job matches "${name}". Use list to see them.`;
  return jobAction(action, args, found);
}

export const JOB_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'job_applications', name: 'job_applications', displayName: 'Job applications', icon: 'briefcase',
    description: 'The person\'s job applications. Collecting and tracking is separate from applying: this tool saves postings and tracks stages, and records the application preparation flow. Actions: add (posting text, company, title, link), list (open ones), due (follow-ups due), show (job, includes the application flow), stage (job, stage: saved, interview, offer, rejected, withdrawn; applied is refused unless application_step submitted already recorded a real confirmation identifier), flow (job: show the preparation steps), application_step (job, step: resume_tailored, cover_letter_ready, reviewed, approved or submitted; note or confirmation as needed), follow_up (job, date YYYY-MM-DD), interview (job, date and time), note (job, note). job is the company name or words from the title. Step rules: reviewed needs resume_tailored and cover_letter_ready and a note; approved needs reviewed; submitted needs approved and a real confirmation identifier from the site (not a placeholder), and then marks the job applied. Atlantis never submits job applications by itself. browse_autofill can fill form fields in the app browser after browse_open and a verified login, but it never sends or submits the application; the person reviews and submits in the browser, then records the real confirmation identifier with application_step. Stays on this device.',
    parameters: {
      action: { type: 'string', description: 'add, list, due, show, flow, application_step, stage, follow_up, interview or note (default list)' },
      step: { type: 'string', description: 'For application_step: resume_tailored, cover_letter_ready, reviewed, approved or submitted' },
      confirmation: { type: 'string', description: 'For application_step submitted: the real confirmation identifier or reference from the site (not a placeholder)' },
      job: { type: 'string', description: 'The company or job title' },
      posting: { type: 'string', description: 'The job posting text, for add' },
      company: { type: 'string', description: 'Company, for add' },
      title: { type: 'string', description: 'Job title, for add' },
      link: { type: 'string', description: 'Link to the posting, for add' },
      stage: { type: 'string', description: 'New stage, for stage' },
      date: { type: 'string', description: 'Date for follow_up or interview' },
      note: { type: 'string', description: 'Text for note' },
    },
  },
];
