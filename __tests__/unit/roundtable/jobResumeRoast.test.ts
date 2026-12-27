import { newJob, practiceNotes, resumeRoastJobNotes } from '../../../src/jobs/jobs';
import {
  buildResumeRoastNotes, emptyResumeRoastIntake, resumeRoastSeedFromJob,
} from '../../../src/roundtable/resumeRoast';
import { mergeResumeRoastSeed } from '../../../src/roundtable/resumeRoastDraft';

const NOW = new Date(2026, 11, 14, 10).getTime();
const POSTING = 'Data Analyst at Lakeside Health\nPython, SQL and dashboards for weekly reports.';
const RESUME = 'Ada Lovelace\nData Analyst\n- Wrote 3 analyses that cut reporting time by 25%';

describe('Job to Resume Roast handoff', () => {
  it('builds a structured seed from the job, a valid link and an existing cover letter', () => {
    const job = {
      ...newJob({ posting: POSTING, company: 'Lakeside Health', title: 'Data Analyst', link: 'https://lakeside.example/jobs/123' }, NOW),
      coverLetter: 'Dear hiring team, I am Ada.',
    };
    expect(resumeRoastSeedFromJob(job, 'r1')).toEqual({
      resumeId: 'r1',
      coverLetterJobId: job.id,
      posting: POSTING,
      employerUrl: 'https://lakeside.example/jobs/123',
    });
  });

  it('leaves an invalid link and a missing cover letter blank so the form can start', () => {
    const job = newJob({ posting: POSTING, company: 'Lakeside Health', title: 'Data Analyst', link: 'ftp://lakeside.example/jobs/1' }, NOW);
    expect(resumeRoastSeedFromJob(job, 'r1')).toEqual({ resumeId: 'r1', coverLetterJobId: '', posting: POSTING, employerUrl: '' });
    expect(resumeRoastSeedFromJob({ ...job, link: undefined }, 'r1').employerUrl).toBe('');
  });

  it('keeps company notes out of the posting and resume text', () => {
    const job = {
      ...newJob({ posting: POSTING, company: 'Lakeside Health', title: 'Data Analyst' }, NOW),
      companyBrief: 'Lakeside Health makes care apps [1].',
      notes: 'Spoke to Dana in hiring.',
    };
    const notes = resumeRoastJobNotes(job);
    expect(notes).toContain('ABOUT THE COMPANY:\nLakeside Health makes care apps [1].');
    expect(notes).toContain('JOB NOTES:\nSpoke to Dana in hiring.');
    expect(notes).not.toContain(POSTING);
    // The mock interview and salary talk still get their full notes.
    const practice = practiceNotes(job, RESUME);
    expect(practice).toContain(`POSTING:\n${POSTING}`);
    expect(practice).toContain(`RESUME:\n${RESUME}`);
  });

  it('merges the seed over an old draft and clears old job-specific values', () => {
    const old = {
      ...emptyResumeRoastIntake(), resumeId: 'old', coverLetterJobId: 'old-job', posting: 'Old posting long enough',
      employerUrl: 'https://old.example', pay: 'At least 62,000', location: 'Remote',
    };
    const merged = mergeResumeRoastSeed(old, { resumeId: 'r1', coverLetterJobId: '', posting: POSTING, employerUrl: '' });
    expect(merged).toMatchObject({
      resumeId: 'r1', coverLetterJobId: '', posting: POSTING, employerUrl: '',
      pay: 'At least 62,000', location: 'Remote',
    });
    expect(mergeResumeRoastSeed(null, undefined)).toEqual(emptyResumeRoastIntake());
  });

  it('puts the posting and resume in the roast context only once when started from a job', () => {
    const job = {
      ...newJob({ posting: POSTING, company: 'Lakeside Health', title: 'Data Analyst' }, NOW),
      companyBrief: 'Lakeside Health makes care apps [1].',
    };
    const seed = resumeRoastSeedFromJob(job, 'r1');
    const intake = mergeResumeRoastSeed(null, seed);
    const notes = buildResumeRoastNotes({
      baseNotes: resumeRoastJobNotes(job), intake, resume: { name: 'Ada.pdf', kind: 'resume', text: RESUME }, now: NOW,
    });
    expect(notes.split(POSTING).length - 1).toBe(1);
    expect(notes.split(RESUME).length - 1).toBe(1);
    expect(notes).toContain('ABOUT THE COMPANY:\nLakeside Health makes care apps [1].');
    expect(notes).not.toMatch(/^POSTING:/m);
    expect(notes).not.toMatch(/^RESUME:/m);
  });
});
