import { decodeBook, type LedgerBook } from '../../../src/accounting/book';
import { previewScheduledEdits } from '../../../src/accounting/bookScheduledEdit';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), bank = id(2);
const template = {
  id: id(50), name: 'Rent', enabled: true, autoCreate: false, advanceCreateDays: 0, advanceRemindDays: 0,
  instanceCount: 3, start: '2026-01-01', last: '2026-03-01', end: '', numOccur: null, remOccur: null,
  templateAccountId: id(60),
  recurrence: { multiplier: 1, periodType: 'month', start: '2026-01-01', weekendAdjust: 'none' },
};
function book(): LedgerBook {
  return decodeBook(JSON.stringify({
    format: 'xml', rootId: root, templateRootId: '',
    accounts: [
      { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' },
      { id: bank, name: 'Checking', type: 'BANK', parentId: root, commodity: 'CURRENCY:USD' },
    ],
    transactions: [{ id: id(10), date: '2026-01-02', description: 'Opening', currency: 'CURRENCY:USD', splits: [
      { id: id(11), accountId: bank, value: '100/1', quantity: '100/1', memo: '', reconciled: 'n' },
    ] }],
    scheduled: [template],
  }));
}

test('renames and switches a template to quarterly without touching transactions', () => {
  const before = book();
  const after = previewScheduledEdits(before, [{ id: id(50), name: '  Quarterly rent ', recurrence: { period: 'month', multiplier: 3 } }]);
  expect(after.scheduled?.[0]).toEqual(expect.objectContaining({
    name: 'Quarterly rent', id: id(50), templateAccountId: id(60),
    recurrence: expect.objectContaining({ period: 'month', multiplier: 3 }),
  }));
  expect(after.transactions).toBe(before.transactions);
  expect(after.accounts).toBe(before.accounts);
});

test('an end date clears the occurrence count and the reverse', () => {
  const withEnd = previewScheduledEdits(book(), [{ id: id(50), end: '2026-12-31' }]);
  expect(withEnd.scheduled?.[0].end).toBe('2026-12-31');
  const withCount = previewScheduledEdits(withEnd, [{ id: id(50), end: null, occurrences: { total: 12, remaining: 9 } }]);
  expect(withCount.scheduled?.[0].end).toBeUndefined();
  expect(withCount.scheduled?.[0].occurrences).toEqual({ total: 12, remaining: 9 });
});

test('rejects both an end date and an occurrence count in one edit', () => {
  expect(() => previewScheduledEdits(book(), [{ id: id(50), end: '2026-12-31', occurrences: { total: 2, remaining: 1 } }]))
    .toThrow('not both');
});

test('rejects an impossible date rather than rolling it over', () => {
  expect(() => previewScheduledEdits(book(), [{ id: id(50), recurrence: { start: '2026-02-30' } }])).toThrow('Invalid recurrence start date.');
});

test('rejects an end date before the recurrence start', () => {
  expect(() => previewScheduledEdits(book(), [{ id: id(50), end: '2025-06-01' }])).toThrow('before the recurrence start');
});

test('rejects an unknown template, a repeated edit and an unsupported period', () => {
  expect(() => previewScheduledEdits(book(), [{ id: id(99), name: 'x' }])).toThrow('Unknown scheduled transaction.');
  expect(() => previewScheduledEdits(book(), [{ id: id(50), name: 'a' }, { id: id(50), name: 'b' }])).toThrow('once per change');
  expect(() => previewScheduledEdits(book(), [{ id: id(50), recurrence: { period: 'hourly' as never } }])).toThrow('Unsupported scheduled recurrence period.');
});

test('rejects an empty name and an out-of-range occurrence count', () => {
  expect(() => previewScheduledEdits(book(), [{ id: id(50), name: '   ' }])).toThrow('1 to 2048 characters');
  expect(() => previewScheduledEdits(book(), [{ id: id(50), occurrences: { total: 3, remaining: 4 } }])).toThrow('0 <= remaining <= total');
});

test('native changes carry the reviewed template as before and the validated result as after', () => {
  const { scheduledNativeChanges } = require('../../../src/accounting/bookScheduledEdit');
  const [change] = scheduledNativeChanges(book(), [{ id: id(50), name: 'Quarterly rent', recurrence: { period: 'month', multiplier: 3 } }]);
  expect(change.before).toEqual(expect.objectContaining({ name: 'Rent', recurrence: expect.objectContaining({ multiplier: 1, periodType: 'month' }) }));
  expect(change.after).toEqual(expect.objectContaining({ name: 'Quarterly rent', end: '', numOccur: null, remOccur: null, recurrence: expect.objectContaining({ multiplier: 3 }) }));
});

test('a template edit is previewed with the same validation as the native writer', () => {
  const { previewBookChanges } = require('../../../src/accounting/bookJournalPlan');
  const before = book();
  const after = previewBookChanges(before, { edits: [], journals: [], scheduled: [{ id: id(50), enabled: false }] });
  expect(after.scheduled?.[0].enabled).toBe(false);
  expect(after.transactions).toEqual(before.transactions);
  expect(() => previewBookChanges(before, { edits: [], journals: [], scheduled: [{ id: id(50), end: '2025-01-01' }] })).toThrow('before the recurrence start');
});
