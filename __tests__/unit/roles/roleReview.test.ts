import { parseReviewVerdict, reviewPrompt } from '../../../src/roles/roleReview';

describe('reviewer verdict', () => {
  it('approves only a clear APPROVED reply', () => {
    expect(parseReviewVerdict('APPROVED')).toEqual({ approved: true });
    expect(parseReviewVerdict('  approved. looks complete')).toEqual({ approved: true });
  });

  it('keeps the reason when the reviewer asks for changes', () => {
    expect(parseReviewVerdict('REVISE: the list leaves out the Sunday hours')).toEqual({
      approved: false,
      reason: 'the list leaves out the Sunday hours',
    });
  });

  it('never approves an unclear reply', () => {
    expect(parseReviewVerdict('Not APPROVED yet')).toEqual({ approved: false, reason: 'The reviewer did not approve the result.' });
    expect(parseReviewVerdict('')).toEqual({ approved: false, reason: 'The reviewer did not approve the result.' });
  });

  it('puts the goal and the result in the prompt', () => {
    const p = reviewPrompt('list the trains', 'Train 1 at 9:00');
    expect(p).toContain('Goal: list the trains');
    expect(p).toContain('Result: Train 1 at 9:00');
  });
});
