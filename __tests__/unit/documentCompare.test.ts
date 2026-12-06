import { compareDocuments, parseMeaningReview } from '../../src/study/documentCompare';
it('preserves duplicate occurrences and flags revised figures', () => {
  const result = compareDocuments('Payment is due in 30 days.\nSame clause.\nSame clause.', 'Payment is due in 60 days.\nSame clause.');
  expect(result.unchanged).toBe(1);
  expect(result.changes[0].kind).toBe('possible conflict');
  expect(result.removed).toEqual(['Same clause.']);
});
it('rejects an AI analysis with invented quotes', () => {
  const raw = JSON.stringify({ relation: 'changed', beforeQuote: 'Payment is due in 30 days.', afterQuote: 'Payment is due in 60 days.', explanation: 'The period doubled.' });
  expect(parseMeaningReview(raw, 'Payment is due in 30 days.', 'Payment is due in 60 days.').relation).toBe('changed');
  expect(() => parseMeaningReview(raw, 'Payment is due in 20 days.', 'Payment is due in 60 days.')).toThrow('valid quotes');
});
