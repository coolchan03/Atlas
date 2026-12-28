import {
  PIPELINE_STATES, isConfirmedInRange, patternsAsSuggestions, pipelineCounts, pipelineOverview, pipelineReminders,
  responseAndInterviewStats, transitionPipelineItem, type PipelineItem, type PipelineState,
} from '../../../src/jobs/assistant/pipeline';

const T = Date.UTC(2026, 11, 1);
const DAY = 24 * 60 * 60 * 1000;
const item = (over: Partial<PipelineItem> = {}): PipelineItem => ({
  id: 'p1', jobId: 'j1', employer: 'Northwind Clinics', title: 'Staff Accountant', requisitionId: 'REQ-42',
  source: 'Greenhouse', resumeVersion: 'v2', state: 'found', foundAt: T, updatedAt: T, ...over,
});
const move = (current: PipelineItem, next: PipelineState, at: number, extra: Record<string, unknown> = {}) => {
  const result = transitionPipelineItem(current, next, { at, ...extra });
  if (!result.ok) throw new Error(result.reason);
  return result.item;
};

describe('application pipeline, reminders and rates (Part 2 section 6)', () => {
  it('moves through states only with real confirmation evidence', () => {
    expect(PIPELINE_STATES.map((state) => state.id)).toEqual(['found', 'shortlisted', 'prepared', 'awaiting_user', 'submitted', 'unconfirmed', 'interview', 'offer', 'rejection', 'withdrawn', 'closed']);
    let current = item();
    current = move(current, 'shortlisted', T + 1);
    current = move(current, 'prepared', T + 2);
    current = move(current, 'awaiting_user', T + 3);
    const noRef = transitionPipelineItem(current, 'submitted', { at: T + 4 });
    expect(noRef.ok).toBe(false);
    const placeholder = transitionPipelineItem(current, 'submitted', { at: T + 4, confirmationRef: 'pending' });
    expect(placeholder.ok).toBe(false);
    current = move(current, 'submitted', T + 5, { confirmationRef: 'CONF-12345' });
    expect(current.submittedAt).toBe(T + 5);
    expect(current.confirmedAt).toBe(T + 5);
    expect(transitionPipelineItem(item(), 'interview', { at: T + 6, interviewAt: T + 9 }).ok).toBe(false);
    current = move(current, 'interview', T + 6, { interviewAt: T + 9 * DAY });
    expect(current.respondedAt).toBe(T + 6);
    expect(current.interviewAt).toBe(T + 9 * DAY);
    current = move(current, 'offer', T + 10);
    current = move(current, 'closed', T + 11);
    expect(transitionPipelineItem(current, 'shortlisted', { at: T + 12 }).ok).toBe(false);
    expect(transitionPipelineItem(current, 'shortlisted', { at: T + 12, reopenedForReview: true }).ok).toBe(true);

    const unconfirmed = move(move(move(move(item(), 'shortlisted', T + 1), 'prepared', T + 2), 'awaiting_user', T + 3), 'unconfirmed', T + 4);
    expect(unconfirmed.confirmationRef).toBeUndefined();
    expect(unconfirmed.submittedAt).toBeUndefined();
    expect(transitionPipelineItem(unconfirmed, 'interview', { at: T + 5 }).ok).toBe(false);
    expect(transitionPipelineItem(unconfirmed, 'submitted', { at: T + 5, confirmationRef: 'CONF-77777' }).ok).toBe(true);
    expect(transitionPipelineItem(item({ state: 'submitted', confirmationRef: 'CONF-1', submittedAt: T }), 'offer', { at: T + 2 }).ok).toBe(false);
  });

  it('shows follow-up reminders for unfinished, unconfirmed, quiet and upcoming-interview items', () => {
    const now = T + 8 * DAY;
    const items = [
      item({ id: 'prep', state: 'prepared', updatedAt: T }),
      item({ id: 'wait', state: 'awaiting_user', updatedAt: T + 1 * DAY }),
      item({ id: 'unc', state: 'unconfirmed', updatedAt: T + 2 * DAY }),
      item({ id: 'quiet', state: 'submitted', submittedAt: T, updatedAt: T }),
      item({ id: 'fresh', state: 'submitted', submittedAt: T + 7 * DAY, updatedAt: T + 7 * DAY }),
      item({ id: 'soon', state: 'interview', submittedAt: T, confirmedAt: T, confirmationRef: 'CONF-9', interviewAt: now + DAY, updatedAt: T }),
      item({ id: 'rej', state: 'rejection', submittedAt: T, confirmedAt: T, confirmationRef: 'CONF-8', respondedAt: T + 2 * DAY, updatedAt: T + 2 * DAY }),
    ];
    const reminders = pipelineReminders(items, now);
    expect(reminders.map((reminder) => reminder.kind)).toEqual(expect.arrayContaining(['finish_application', 'unconfirmed', 'follow_up', 'interview_soon']));
    expect(reminders.filter((reminder) => reminder.kind === 'finish_application')).toHaveLength(2);
    expect(reminders.find((reminder) => reminder.itemId === 'quiet')?.dueAt).toBe(T + 7 * DAY);
    expect(reminders.some((reminder) => reminder.itemId === 'fresh')).toBe(false);
    expect(reminders.some((reminder) => reminder.itemId === 'rej')).toBe(false);
    expect(reminders.find((reminder) => reminder.itemId === 'unc')?.text).toMatch(/unconfirmed.*Do not submit again/i);
    expect(reminders.map((reminder) => reminder.dueAt)).toEqual([...reminders.map((reminder) => reminder.dueAt)].sort((a, b) => a - b));
    expect(pipelineOverview(items, now).counts.total).toBe(items.length);
  });

  it('counts by source, title and resume version', () => {
    const counts = pipelineCounts([
      item({ id: 'a', source: 'Greenhouse', title: 'Staff Accountant', resumeVersion: 'v2' }),
      item({ id: 'b', source: 'Greenhouse', title: 'Staff Accountant', resumeVersion: 'v1' }),
      item({ id: 'c', source: 'Referral', title: 'Credit Analyst', resumeVersion: 'v2' }),
    ]);
    expect(counts.total).toBe(3);
    expect(counts.bySource).toEqual({ Greenhouse: 2, Referral: 1 });
    expect(counts.byTitle).toEqual({ 'Staff Accountant': 2, 'Credit Analyst': 1 });
    expect(counts.byResumeVersion).toEqual({ v2: 2, v1: 1 });
  });

  it('calculates response and interview rates from confirmed submissions in a date range only', () => {
    const range = { from: T, to: T + 30 * DAY };
    const items = [
      item({ id: 'awaiting', source: 'Greenhouse', submittedAt: T + 5 * DAY, confirmedAt: T + 5 * DAY, confirmationRef: 'CONF-A', state: 'submitted' }),
      item({ id: 'rejected', source: 'Greenhouse', submittedAt: T + 6 * DAY, confirmedAt: T + 6 * DAY, confirmationRef: 'CONF-B', state: 'rejection', respondedAt: T + 10 * DAY }),
      item({ id: 'interview', source: 'Referral', resumeVersion: 'v1', submittedAt: T + 7 * DAY, confirmedAt: T + 7 * DAY, confirmationRef: 'CONF-C', state: 'interview', interviewAt: T + 12 * DAY, respondedAt: T + 9 * DAY }),
      item({ id: 'old', source: 'Greenhouse', submittedAt: T - 5 * DAY, confirmedAt: T - 5 * DAY, confirmationRef: 'CONF-OLD', state: 'submitted' }),
      item({ id: 'unconfirmed', source: 'Greenhouse', state: 'unconfirmed', updatedAt: T + 3 * DAY }),
      item({ id: 'found', source: 'Greenhouse', state: 'found' }),
    ];
    expect(isConfirmedInRange(items[0], range)).toBe(true);
    expect(isConfirmedInRange(items[3], range)).toBe(false);
    expect(isConfirmedInRange(items[4], range)).toBe(false);
    const stats = responseAndInterviewStats(items, range);
    expect(stats.sampleSize).toBe(3);
    expect(stats.responses).toBe(2);
    expect(stats.interviews).toBe(1);
    expect(stats.offers).toBe(0);
    expect(stats.responseRate).toBeCloseTo(2 / 3);
    expect(stats.interviewRate).toBeCloseTo(1 / 3);
    expect(stats.unconfirmed).toBe(1);
    expect(stats.unresolved.map((entry) => entry.id).sort()).toEqual(['awaiting', 'unconfirmed']);
    expect(stats.bySource).toEqual([
      { key: 'Greenhouse', confirmed: 2, responses: 1, interviews: 0 },
      { key: 'Referral', confirmed: 1, responses: 1, interviews: 1 },
    ]);
    const suggestions = patternsAsSuggestions(stats);
    expect(suggestions.join(' ')).toMatch(/sample size is small/i);
    expect(suggestions.join(' ')).toMatch(/suggestion for review/i);
    expect(suggestions.join(' ')).toMatch(/unconfirmed/i);
    expect(suggestions.join(' ')).not.toMatch(/you must|apply only|change your search now/i);

    const empty = responseAndInterviewStats([item({ state: 'found' })], range);
    expect(empty.sampleSize).toBe(0);
    expect(empty.responseRate).toBeNull();
    expect(empty.interviewRate).toBeNull();
    expect(patternsAsSuggestions(empty)[0]).toMatch(/No confirmed submissions/);
  });
});
