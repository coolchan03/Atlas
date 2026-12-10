import { checkBudgets } from '../../../src/writing/wordBudget';

describe('chapter word budget', () => {
  it('flags a chapter that is over its word limit', () => {
    const long = Array(1200).fill('word').join(' ');
    const short = 'A short chapter with few words.';
    const [a, b] = checkBudgets([
      { title: 'Long', text: long, limit: 1000 },
      { title: 'Short', text: short, limit: 1000 },
    ]);
    expect(a).toMatchObject({ title: 'Long', words: 1200, flagged: true, minutes: 6 });
    expect(b).toMatchObject({ title: 'Short', flagged: false });
  });
});
