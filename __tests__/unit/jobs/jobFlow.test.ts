import { runJobTool } from '../../../src/jobs/jobTool';
import { useJobs } from '../../../src/jobs/jobStore';
import { newJob } from '../../../src/jobs/jobs';
import { advanceJobFlow, confirmationProblem, flowBlocker, flowOf, hasSubmissionEvidence, jobFlowSummary, newJobFlow, nextFlowStep } from '../../../src/jobs/jobFlow';

const NOW = Date.UTC(2026, 11, 20);

beforeEach(() => useJobs.setState({ jobs: [] }));

describe('job application flow (C12)', () => {
  it('separates collection from preparation, review, approval and recorded submission', () => {
    const job = newJob({ posting: 'Staff Accountant at Lakeside Health' }, NOW);
    expect(flowOf(job).phase).toBe('collected');
    expect(nextFlowStep(job)).toBe('resume_tailored');

    const resume = advanceJobFlow(job, 'resume_tailored', { now: NOW + 1 });
    expect(resume.ok).toBe(true);
    expect(flowOf(resume.job).phase).toBe('preparing');

    const letter = advanceJobFlow(resume.job, 'cover_letter_ready', { now: NOW + 2 });
    const noNote = advanceJobFlow(letter.job, 'reviewed');
    expect(noNote.ok).toBe(false);
    expect(noNote.message).toMatch(/needs a short note/);

    const reviewed = advanceJobFlow(letter.job, 'reviewed', { note: 'Checked dates and spelling', now: NOW + 3 });
    expect(reviewed.ok).toBe(true);
    expect(flowOf(reviewed.job).phase).toBe('ready-for-review');

    const approved = advanceJobFlow(reviewed.job, 'approved', { now: NOW + 4 });
    expect(approved.ok).toBe(true);
    expect(flowOf(approved.job).phase).toBe('approved');
    expect(approved.message).toMatch(/does not submit by itself/);

    const noEvidence = advanceJobFlow(approved.job, 'submitted');
    expect(noEvidence.ok).toBe(false);
    expect(noEvidence.message).toMatch(/confirmation or evidence/);
    const placeholder = advanceJobFlow(approved.job, 'submitted', { confirmation: 'x' });
    expect(placeholder.ok).toBe(false);
    expect(placeholder.message).toMatch(/real confirmation identifier/);
    expect(hasSubmissionEvidence(placeholder.job)).toBe(false);

    const submitted = advanceJobFlow(approved.job, 'submitted', { confirmation: 'Reference ABC-123 email', now: NOW + 5 });
    expect(submitted.ok).toBe(true);
    expect(submitted.job.stage).toBe('applied');
    expect(submitted.job.appliedAt).toBe(NOW + 5);
    expect(flowOf(submitted.job)).toMatchObject({ phase: 'submitted', confirmation: 'Reference ABC-123 email' });
    expect(hasSubmissionEvidence(submitted.job)).toBe(true);
    expect(submitted.message).toMatch(/Atlantis did not send the application/);
    expect(submitted.job.application?.history.map((event) => event.step)).toEqual([
      'collected', 'resume_tailored', 'cover_letter_ready', 'reviewed', 'approved', 'submitted',
    ]);

    const again = advanceJobFlow(submitted.job, 'submitted', { confirmation: 'another', now: NOW + 6 });
    expect(again.ok).toBe(true);
    expect(again.message).toMatch(/already recorded/);
    expect(again.job.application?.history).toHaveLength(6);
  });

  it('rejects placeholder confirmation values but accepts a real site reference', () => {
    expect(confirmationProblem('')).toMatch(/confirmation or evidence/);
    expect(confirmationProblem('x')).toMatch(/real confirmation identifier/);
    expect(confirmationProblem('N/A')).toMatch(/real confirmation identifier/);
    expect(confirmationProblem('pending')).toMatch(/real confirmation identifier/);
    expect(confirmationProblem('ABC-123')).toBeNull();
    expect(confirmationProblem('Application submitted, ref 98765')).toBeNull();
  });

  it('blocks approval before review and submission before approval', () => {
    const base = newJobFlow(NOW);
    expect(flowBlocker(base, 'approved')).toMatch(/has not been reviewed yet/);
    expect(flowBlocker(base, 'submitted')).toMatch(/has not been reviewed and approved/);
    expect(flowBlocker(base, 'reviewed')).toMatch(/Tailor the resume/);
    const job = newJob({ posting: 'Analyst at Acme' }, NOW);
    const res = advanceJobFlow(job, 'submitted', { confirmation: 'x' });
    expect(res.ok).toBe(false);
    expect(res.job).toBe(job);
    expect(advanceJobFlow(job, 'approved', { note: 'skip' }).ok).toBe(false);
  });

  it('lets the person tailor the resume and cover letter in either order and keeps the evidence', () => {
    const job = newJob({ posting: 'Analyst at Acme' }, NOW);
    const letter = advanceJobFlow(job, 'cover_letter_ready', { now: NOW + 1 });
    expect(letter.ok).toBe(true);
    expect(flowOf(letter.job)).toMatchObject({ coverLetterReady: true });
    expect(advanceJobFlow(letter.job, 'reviewed', { note: 'looks good' }).ok).toBe(false);
    const both = advanceJobFlow(letter.job, 'resume_tailored', { now: NOW + 2 });
    expect(advanceJobFlow(both.job, 'reviewed', { note: 'looks good', now: NOW + 3 }).ok).toBe(true);
  });

  it('records each step through the job_applications tool and shows the flow', async () => {
    await runJobTool({ action: 'add', posting: 'Staff Accountant at Lakeside Health' });
    await runJobTool({ action: 'application_step', job: 'Lakeside', step: 'resume_tailored' });
    await runJobTool({ action: 'application_step', job: 'Lakeside', step: 'cover_letter_ready' });
    const refused = await runJobTool({ action: 'application_step', job: 'Lakeside', step: 'approved' });
    expect(refused).toMatch(/Not recorded\. The application has not been reviewed/);
    await runJobTool({ action: 'application_step', job: 'Lakeside', step: 'reviewed', note: 'Checked by the person' });
    const approved = await runJobTool({ action: 'application_step', job: 'Lakeside', step: 'approved' });
    expect(approved).toMatch(/Submission approved/);
    const submitted = await runJobTool({ action: 'application_step', job: 'Lakeside', step: 'submitted', confirmation: 'Confirmation 42' });
    expect(submitted).toMatch(/Submission recorded/);
    const [job] = useJobs.getState().jobs;
    expect(job.stage).toBe('applied');
    expect(job.application?.phase).toBe('submitted');
    const flow = await runJobTool({ action: 'flow', job: 'Lakeside' });
    expect(flow).toContain('[x] Submission approved by the person');
    expect(flow).toContain('Submission confirmation: Confirmation 42');
    expect(flow).toContain('Atlantis does not submit job applications by itself');
    expect(jobFlowSummary(job)).toContain('Application flow for Staff Accountant at Lakeside Health: submitted');
    await expect(runJobTool({ action: 'application_step', job: 'Lakeside', step: 'hired' })).rejects.toThrow(/step must be one of/);
  });
});
