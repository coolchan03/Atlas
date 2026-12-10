/** A near-miss short answer passes at the loose setting and fails at the strict one. */
import { check, type Exercise } from '../../../src/study/exercises';

const shortQuestion: Exercise = { id: 'q1', prompt: 'Name the account for amounts owed to suppliers.', kind: 'short', keyTerms: ['accounts payable'] };

describe('short answer strictness', () => {
  it('passes a near-miss answer at loose and fails it at strict', () => {
    const nearMiss = 'Accounts payble';
    expect(check(shortQuestion, nearMiss, 'loose').correct).toBe(true);
    expect(check(shortQuestion, nearMiss, 'strict').correct).toBe(false);
    expect(check(shortQuestion, nearMiss).correct).toBe(false);
  });
});
