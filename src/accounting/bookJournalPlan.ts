import { previewScheduledEdits, type ScheduledTemplateEdit } from './bookScheduledEdit';
import { bookDate, type BookAccount, type BookTransaction, type LedgerBook } from './book';
import { applyBookEdits, type BookEdit } from './bookEditPlan';
import { add, isZero, rational, zero } from './rational';
import { applyAccountChanges, type AccountChange } from './bookAccountPlan';
import { hasInvalidLedgerText } from '../utils/safeText';
import { applyReconciliation, type StatementReconciliation } from './bookReconciliation';
import { applyContactCorrection, type ContactChange } from './bookContacts';

export interface JournalPosting { id: string; accountId: string; amount: string; memo: string }
export interface JournalDraft { id: string; date: string; description: string; currency: string; splits: JournalPosting[] }
export interface JournalInput { date: string; description: string; currency: string; splits: { accountId: string; amount: string; memo: string }[] }
export interface BookChangePlan { edits: readonly BookEdit[]; journals: readonly JournalDraft[]; accounts?: readonly AccountChange[]; reconciliation?: StatementReconciliation; contact?:ContactChange; scheduled?: readonly ScheduledTemplateEdit[] }
const GUID = /^[a-f0-9]{32}$/;
const SIMPLE = new Set(['BANK', 'CASH', 'CREDIT', 'ASSET', 'LIABILITY', 'INCOME', 'EXPENSE', 'EQUITY']);
const MAX_I64 = BigInt('9223372036854775807');
const MIN_I64 = -MAX_I64 - BigInt(1);
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
function text(value: string, required = false) {
  assert(typeof value === 'string' && value.length <= 2048 && value === value.trim() && !hasInvalidLedgerText(value) && (!required || value.length > 0), 'Use single-line journal text of at most 2,048 characters.');
}
function numeric(value: string) {
  const m = /^(-?\d{1,19})\/(\d{1,10})$/.exec(value);
  assert(m, 'Invalid journal amount.');
  const n = BigInt(m[1]), d = BigInt(m[2]);
  assert(n >= MIN_I64 && n <= MAX_I64 && n !== BigInt(0) && d > BigInt(0) && d <= BigInt(1_000_000_000) && `${n}/${d}` === value, 'Use a nonzero amount within the exact GnuCash numeric range.');
  return rational(value);
}
/** No floating-point conversion, no rounding, and no automatic imbalance account. */
export function decimalJournalAmount(input: string): string {
  const m = /^([+-]?)(\d{1,19})(?:\.(\d{1,9}))?$/.exec(input.trim());
  assert(m, 'Enter a signed decimal amount with at most nine decimal places, without currency symbols.');
  const fractional = m[3] ?? '';
  const n = BigInt(m[2] + fractional) * (m[1] === '-' ? BigInt(-1) : BigInt(1));
  const amount = `${n}/${BigInt(10) ** BigInt(fractional.length)}`;
  numeric(amount);
  return amount;
}
export function journalAccounts(book: LedgerBook, currency?: string): BookAccount[] {
  return book.accounts.filter(a => SIMPLE.has(a.type) && /^CURRENCY:[A-Z]{3}$/.test(a.commodity) && (!currency || a.commodity === currency));
}
export function createJournalDraft(input: JournalInput, ids: readonly string[]): JournalDraft {
  assert(ids.length === input.splits.length + 1 && ids.every(id => GUID.test(id)) && new Set(ids).size === ids.length, 'Invalid new journal identifiers.');
  return { id: ids[0], date: input.date, description: input.description.trim(), currency: input.currency,
    splits: input.splits.map((row, i) => ({ id: ids[i + 1], accountId: row.accountId, amount: decimalJournalAmount(row.amount), memo: row.memo.trim() })) };
}
function reservedIds(book: LedgerBook): Set<string> {
  const ids = new Set(book.accounts.map(a => a.id));
  book.transactions.forEach(t => { ids.add(t.id); t.splits.forEach(s => ids.add(s.id)); });
  return ids;
}
function reserve(ids: Set<string>, id: string) { assert(GUID.test(id) && !ids.has(id), 'Repeated or invalid new ledger identifier.'); ids.add(id); }
function newTransaction(entry: JournalDraft, accounts: Map<string, BookAccount>, ids: Set<string>): BookTransaction {
  reserve(ids, entry.id);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(entry.date) && Number(entry.date.slice(0, 4)) >= 1900 && bookDate(entry.date) === entry.date, 'Use a valid posting date from 1900 onward.');
  assert(/^CURRENCY:[A-Z]{3}$/.test(entry.currency), 'Select a currency.');
  text(entry.description, true);
  assert(entry.splits.length >= 2 && entry.splits.length <= 100 && new Set(entry.splits.map(s => s.accountId)).size >= 2, 'Use between two and 100 splits across at least two distinct accounts.');
  let total = zero();
  const splits = entry.splits.map(s => {
    reserve(ids, s.id); text(s.memo);
    const account = accounts.get(s.accountId);
    assert(account && account.commodity === entry.currency, 'Choose an ordinary posted account in the journal currency.');
    total = add(total, numeric(s.amount));
    return { id: s.id, accountId: s.accountId, value: s.amount, quantity: s.amount, memo: s.memo, reconciled: 'n' };
  });
  assert(isZero(total), 'The debits and credits must balance exactly.');
  return { id: entry.id, date: entry.date, description: entry.description, currency: entry.currency, splits };
}
/** Shared review contract for manual entry and a future AI proposal UI. Native code independently validates the file. */
export function previewBookChanges(book: LedgerBook, plan: BookChangePlan): LedgerBook {
  const count = plan.edits.length + plan.journals.length + (plan.accounts?.length ?? 0) + (plan.scheduled?.length ?? 0);
  if(plan.contact){assert(count===0&&!plan.reconciliation,'Save other changes before editing a customer or vendor.');return applyContactCorrection(book,plan.contact);}
  if(plan.reconciliation){assert(count===0,'Save other changes before reconciling a statement.');return applyReconciliation(book,plan.reconciliation);}
  assert(count >= 1 && count <= 100, 'Queue between one and 100 changes.');
  const withSchedule = plan.scheduled?.length ? previewScheduledEdits(book, plan.scheduled) : book;
  const withAccounts = applyAccountChanges(withSchedule, plan.accounts ?? []);
  const revised = plan.edits.length ? applyBookEdits(withAccounts, plan.edits) : withAccounts;
  const ids = reservedIds(revised), accounts = new Map(journalAccounts(revised).map(a => [a.id, a]));
  assert(revised.transactions.length + plan.journals.length <= 25000 && revised.transactions.reduce((n, t) => n + t.splits.length, 0) + plan.journals.reduce((n, j) => n + j.splits.length, 0) <= 100000, 'This book exceeds the mobile ledger size limit.');
  return { ...revised, transactions: [...revised.transactions, ...plan.journals.map(entry => newTransaction(entry, accounts, ids))] };
}
