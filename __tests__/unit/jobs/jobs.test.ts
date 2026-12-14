import { DAY, FOLLOW_UP_DAYS, followUpsDue, jobAlarms, newJob, practiceNotes, readPosting, setStage } from '../../../src/jobs/jobs';

const NOW = new Date(2026, 11, 14, 10).getTime();

describe('reading a posting', () => {
  it('takes labelled fields first', () => {
    expect(readPosting('Company: Lakeside Health\nJob title: Staff Accountant\nWe are hiring')).toEqual({ company: 'Lakeside Health', title: 'Staff Accountant' });
  });
  it('reads "title at company"', () => {
    expect(readPosting('Data Analyst at Northwind Traders\nFull time')).toEqual({ company: 'Northwind Traders', title: 'Data Analyst' });
  });
  it('leaves the company empty when it cannot tell', () => {
    expect(readPosting('Bookkeeper\nWe need someone careful.').company).toBe('');
  });
});

describe('stages and follow-ups', () => {
  it('sets the applied day and a follow-up a week later, once', () => {
    const job = setStage(newJob({ posting: 'Analyst at Acme' }, NOW), 'applied', NOW);
    expect(job.appliedAt).toBe(NOW);
    const midnight = new Date(NOW); midnight.setHours(0, 0, 0, 0);
    expect(job.followUpAt).toBe(midnight.getTime() + FOLLOW_UP_DAYS * DAY);
    expect(setStage(job, 'applied', NOW + DAY).appliedAt).toBe(NOW);
  });
  it('drops the follow-up once the job is closed or offered', () => {
    const applied = setStage(newJob({ posting: 'Analyst at Acme' }, NOW), 'applied', NOW);
    expect(setStage(applied, 'rejected', NOW).followUpAt).toBeUndefined();
    expect(setStage(applied, 'offer', NOW).followUpAt).toBeUndefined();
  });
  it('lists due follow-ups and makes morning reminders for future ones', () => {
    const applied = setStage(newJob({ posting: 'Analyst at Acme' }, NOW), 'applied', NOW);
    expect(followUpsDue([applied], NOW)).toEqual([]);
    expect(followUpsDue([applied], NOW + 8 * DAY).map((j) => j.id)).toEqual([applied.id]);
    const alarms = jobAlarms([applied], NOW);
    expect(alarms).toHaveLength(1);
    expect(new Date(alarms[0].at).getHours()).toBe(9);
    expect(alarms[0].title).toBe('Follow up with Acme');
  });
  it('reminds on the morning of an interview', () => {
    const job = { ...newJob({ posting: 'Analyst at Acme' }, NOW), stage: 'interview' as const, interviewAt: NOW + 2 * DAY + 4 * 60 * 60 * 1000 };
    const alarm = jobAlarms([job], NOW).find((a) => a.id.includes(':interview:'));
    expect(alarm?.title).toBe('Interview with Acme today');
  });
});

it('hands the posting, company notes and resume to practice', () => {
  const job = { ...newJob({ posting: 'Analyst at Acme\nSQL and Excel' }, NOW), companyBrief: 'Acme makes anvils [1]' };
  const notes = practiceNotes(job, 'Jo Smith\nExcel');
  expect(notes).toContain('POSTING:\nAnalyst at Acme');
  expect(notes).toContain('ABOUT THE COMPANY:\nAcme makes anvils');
  expect(notes).toContain('RESUME:\nJo Smith');
});
