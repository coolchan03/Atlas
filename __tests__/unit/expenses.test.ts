import { fromReceipt, guessCategory, summarize, toCsv, validate } from '../../src/expenses/ledger';
import { parseReceipt } from '../../src/visual/parse';

describe('expenses', () => {
  it('guesses a category from the shop and falls back to Other', () => {
    expect(guessCategory('Blue Door Cafe')).toBe('Eating out');
    expect(guessCategory('City Pharmacy')).toBe('Health');
    expect(guessCategory('Shell Station')).toBe('Transport');
    expect(guessCategory('Xyz Ltd')).toBe('Other');
    expect(guessCategory('Xyz Ltd', ['milk', 'bread'])).toBe('Groceries');
  });
  it('turns a receipt into an entry (total first, else the items; today when there is no date) and passes on the failed checks', () => {
    const r = fromReceipt(parseReceipt('Corner Market\nMilk 2.50\nBread 3.00\nTotal 5.50'), Date.UTC(2026, 10, 29));
    expect(r.entry).toMatchObject({ merchant: 'Corner Market', amount: 5.5, date: '2026-11-29', category: 'Groceries' });
    expect(r.checks.join(' ')).toMatch(/No date was found/);
    expect(fromReceipt(parseReceipt('Shop\nPen 1.20\nPaper 3.00'), 0).entry.amount).toBe(4.2);
  });
  it('totals a month by category with shares, and the change from last month (across a year end)', () => {
    const e = (date: string, category: string, amount: number) => ({ id: date + category, date, merchant: 'x', category, amount });
    const s = summarize([e('2026-01-05', 'Home', 30), e('2026-01-09', 'Fun', 10), e('2025-12-30', 'Home', 80)], '2026-01');
    expect(s.total).toBe(40);
    expect(s.byCategory).toEqual([{ category: 'Home', total: 30, share: 75 }, { category: 'Fun', total: 10, share: 25 }]);
    expect(s.previousTotal).toBe(80);
    expect(s.change).toBe(-50);
    expect(summarize([], '2026-01').change).toBeNull();
  });
  it('checks what is typed', () => {
    expect('error' in validate({ merchant: 'A', amount: 0, date: '2026-01-01' })).toBe(true);
    expect('error' in validate({ merchant: 'A', amount: 5, date: '01/01/2026' })).toBe(true);
    expect('error' in validate({ merchant: ' ', amount: 5, date: '2026-01-01' })).toBe(true);
    expect(validate({ merchant: 'A', amount: 5.456, date: '2026-01-01', category: 'Nope' })).toEqual({ entry: { merchant: 'A', amount: 5.46, date: '2026-01-01', category: 'Other', note: undefined } });
  });
  it('writes CSV with quotes where needed, oldest first', () => {
    const csv = toCsv([{ id: '2', date: '2026-02-01', merchant: 'B, Inc', category: 'Home', amount: 2 }, { id: '1', date: '2026-01-01', merchant: 'A', category: 'Fun', amount: 1.5 }]);
    expect(csv.split('\n')).toEqual(['date,merchant,category,amount,note', '2026-01-01,A,Fun,1.50,', '2026-02-01,"B, Inc",Home,2.00,']);
  });
});

import { localDay } from '../../src/expenses/ledger';
describe('review regressions', () => {
  it('uses the local calendar day, not UTC', () => {
    expect(localDay(new Date(2026, 5, 30, 23, 30).getTime())).toBe('2026-06-30'); // 23:30 local on 30 June stays 30 June wherever the clock is
    expect(localDay(new Date(2026, 0, 1, 0, 5).getTime())).toBe('2026-01-01');
  });
});
