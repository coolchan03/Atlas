import {answerReview, categorize, parseBankCsv, type CategoryRule} from '../../../src/accounting/bankImport';

const csv = [
  'Date,Amount,Description',
  '2026-12-03,-42.10,ACME HARDWARE #4411 DENVER',
  '2026-12-04,-9.00,Quiet Tea Room 88',
].join('\n');

describe('bank file import', () => {
  it('categorizes a known vendor line and queues an unknown one until answered', () => {
    const lines = parseBankCsv(csv);
    let rules: CategoryRule[] = [{vendor: 'acme hardware', accountId: 'expense:supplies'}];

    const first = categorize(lines, rules);
    expect(first.categorized.map((c) => [c.line.description, c.accountId])).toEqual([
      ['ACME HARDWARE #4411 DENVER', 'expense:supplies'],
    ]);
    expect(first.review.map((l) => l.description)).toEqual(['Quiet Tea Room 88']);

    rules = answerReview(rules, first.review[0], 'expense:meals');
    const second = categorize(lines, rules);
    expect(second.review).toHaveLength(0);
    expect(second.categorized.find((c) => c.line.description.startsWith('Quiet'))?.accountId).toBe('expense:meals');
  });
});
