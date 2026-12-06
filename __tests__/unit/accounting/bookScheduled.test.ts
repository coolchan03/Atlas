import { decodeBook } from '../../../src/accounting/book';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), bank = id(2);
const sx = (over: Record<string, unknown> = {}) => ({
  id: id(50), name: 'Monthly rent', enabled: true, autoCreate: false, advanceCreateDays: 0, advanceRemindDays: 0,
  instanceCount: 3, start: '2026-01-01', last: '2026-03-01', end: '', numOccur: null, remOccur: null,
  templateAccountId: id(60),
  recurrence: { multiplier: 1, periodType: 'month', start: '2026-01-01', weekendAdjust: 'none' },
  ...over,
});
const book = (scheduled: unknown[]) => JSON.stringify({
  format: 'xml', rootId: root, templateRootId: '',
  accounts: [
    { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' },
    { id: bank, name: 'Checking', type: 'BANK', parentId: root, commodity: 'CURRENCY:USD' },
  ],
  transactions: [],
  scheduled,
});

test('returns native scheduled templates and never posts them as transactions', () => {
  const decoded = decodeBook(book([sx()]));
  expect(decoded.transactions).toEqual([]);
  expect(decoded.scheduled).toEqual([expect.objectContaining({
    id: id(50), name: 'Monthly rent', enabled: true, start: '2026-01-01', last: '2026-03-01',
    templateAccountId: id(60), recurrence: expect.objectContaining({ period: 'month', multiplier: 1 }),
  })]);
  expect(decoded.scheduled?.[0].end).toBeUndefined();
});

test('keeps occurrence counts only when the book provides them', () => {
  const decoded = decodeBook(book([sx({ numOccur: 12, remOccur: 9 })]));
  expect(decoded.scheduled?.[0].occurrences).toEqual({ total: 12, remaining: 9 });
});

test('fails closed on an unsupported recurrence period', () => {
  expect(() => decodeBook(book([sx({ recurrence: { multiplier: 1, periodType: 'hourly', start: '2026-01-01', weekendAdjust: 'none' } })])))
    .toThrow('Unsupported scheduled recurrence period.');
});

test('rejects an end date combined with an occurrence count', () => {
  expect(() => decodeBook(book([sx({ end: '2026-12-31', numOccur: 5, remOccur: 2 })])))
    .toThrow('both an end date and an occurrence count');
});

test('a book without scheduled templates decodes exactly as before', () => {
  const decoded = decodeBook(JSON.stringify({ format: 'xml', rootId: root, templateRootId: '', accounts: [{ id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' }], transactions: [] }));
  expect(decoded).not.toHaveProperty('scheduled');
});
