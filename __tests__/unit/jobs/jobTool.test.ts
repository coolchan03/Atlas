import { runJobTool, findJob } from '../../../src/jobs/jobTool';
import { useJobs } from '../../../src/jobs/jobStore';

beforeEach(() => useJobs.setState({ jobs: [] }));

it('saves a posting, moves it along and lists it', async () => {
  expect(await runJobTool({ action: 'add', posting: 'Staff Accountant at Lakeside Health\nGAAP' })).toMatch(/Saved Staff Accountant at Lakeside Health/);
  // N11: the applied stage cannot bypass the recorded submission and its real confirmation identifier.
  await expect(runJobTool({ action: 'stage', job: 'Lakeside', stage: 'applied' })).rejects.toThrow(/recorded submission with a real confirmation identifier/);
  expect(useJobs.getState().jobs[0].stage).not.toBe('applied');
  expect(useJobs.getState().jobs[0].appliedAt).toBeUndefined();
  expect(await runJobTool({ action: 'stage', job: 'Lakeside', stage: 'interview' })).toMatch(/interview/);
  expect(await runJobTool({ action: 'list' })).toMatch(/Interview/);
  expect(await runJobTool({ action: 'follow_up', job: 'Lakeside Health', date: '2026-12-20' })).toMatch(/2026-12-20/);
  expect(new Date(useJobs.getState().jobs[0].followUpAt!).getDate()).toBe(20);
});

it('refuses a stage it does not know and a job it cannot pick out', async () => {
  await runJobTool({ action: 'add', posting: 'Analyst at Acme' });
  await runJobTool({ action: 'add', posting: 'Analyst at Acme Labs' });
  await expect(runJobTool({ action: 'stage', job: 'Acme', stage: 'hired' })).rejects.toThrow(/stage must be/);
  expect(await runJobTool({ action: 'show', job: 'Analyst' })).toMatch(/No single saved job/);
  expect(findJob(useJobs.getState().jobs, 'acme labs')?.company).toBe('Acme Labs');
});

it('shows the link and cover letter with the job, for filling an application in the browser', async () => {
  await runJobTool({ action: 'add', posting: 'Analyst at Northwind\nSQL', link: 'https://jobs.example.com/apply' });
  useJobs.getState().update(useJobs.getState().jobs[0].id, { coverLetter: 'Dear hiring team, I work with data.' });
  const shown = await runJobTool({ action: 'show', job: 'Northwind' });
  expect(shown).toContain('Link: https://jobs.example.com/apply');
  expect(shown).toContain('Cover letter:\nDear hiring team, I work with data.');
});

it('asks what to note instead of adding an empty note', async () => {
  await runJobTool({ action: 'add', posting: 'Analyst at Northwind\nSQL' });
  await expect(runJobTool({ action: 'note', job: 'Northwind', note: '  ' })).rejects.toThrow('Say what to note.');
  expect(useJobs.getState().jobs[0].notes).toBe('');
});
