/** The chat tool for job applications: save a posting, move it through the stages, set a follow-up, list what is open. */
import type { ToolDefinition } from '../services/tools/types';
import { JOB_STAGES, followUpsDue, isOpen, jobLine, newJob, type Job, type JobStage } from './jobs';
import { MAX_JOBS, useJobs } from './jobStore';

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
  if (action === 'stage') {
    const stage = str(args.stage).toLowerCase() as JobStage;
    if (!JOB_STAGES.some((s) => s.id === stage)) throw new Error(`stage must be one of ${JOB_STAGES.map((s) => s.id).join(', ')}`);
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
    jobLine(job), job.link ? `Link: ${job.link}` : '', job.notes,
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
    description: 'The person\'s job applications. Actions: add (posting text, company, title, link), list (open ones), due (follow-ups due), show (job), stage (job, stage: saved, applied, interview, offer, rejected, withdrawn), follow_up (job, date YYYY-MM-DD), interview (job, date and time), note (job, note). job is the company name or words from the title. Stays on this device. To apply for a job in the app browser, open the job link with browse_open, then call browse_autofill with the job name to fill the profile and cover letter; Atlantis only submits on sites where the person allowed submitting applications.',
    parameters: {
      action: { type: 'string', description: 'add, list, due, show, stage, follow_up, interview or note (default list)' },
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
