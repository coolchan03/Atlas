import { bookDate, type BookAccount, type BookSplit, type BookTransaction, type LedgerBook } from './book';
import { add, isZero, negate, rational, zero } from './rational';
import { hasInvalidLedgerText } from '../utils/safeText';

export type BookEditKind = 'description' | 'memo' | 'account' | 'amount' | 'date' | 'cleared';
export interface BookEdit {
  kind: BookEditKind;
  transactionId: string;
  splitId: string;
  before: string;
  after: string;
}
const GUID = /^[a-f0-9]{32}$/;
const SIMPLE = new Set(['BANK', 'CASH', 'CREDIT', 'ASSET', 'LIABILITY', 'INCOME', 'EXPENSE', 'EQUITY']);

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function checkText(value: string) {
  assert(typeof value === 'string' && value.length <= 4096 && value === value.trim() && !hasInvalidLedgerText(value), 'Use a single-line value of at most 4,096 characters.');
}
function accountIndex(book: LedgerBook) {
  return new Map(book.accounts.map(a => [a.id, a]));
}
function checkTransaction(tx: BookTransaction, accounts: Map<string, BookAccount>) {
  assert(tx.currency && tx.splits.length >= 2, 'Only complete posted transactions may be corrected.');
  let total = zero();
  for (const split of tx.splits) {
    const account = accounts.get(split.accountId);
    assert(account && account.type !== 'ROOT', 'A posting account is missing.');
    const value = rational(split.value);
    const quantity = rational(split.quantity);
    assert(account.commodity !== tx.currency || isZero(add(value, negate(quantity))), 'This transaction has inconsistent amounts.');
    total = add(total, value);
  }
  assert(isZero(total), 'This transaction is not balanced.');
}
export function eligibleMoveAccounts(book: LedgerBook, tx: BookTransaction, split: BookSplit): BookAccount[] {
  const byId = accountIndex(book), from = byId.get(split.accountId);
  if (!from || !from.commodity || !SIMPLE.has(from.type) || split.reconciled !== 'n' ||
      tx.splits.some(s => !SIMPLE.has(byId.get(s.accountId)?.type ?? ''))) return [];
  // The native writer additionally refuses placeholders, lots and split metadata.
  return book.accounts.filter(a => a.id !== from.id && SIMPLE.has(a.type) && a.commodity === from.commodity);
}
export function canCorrectFinancials(book: LedgerBook, tx: BookTransaction): boolean {
  const accounts = accountIndex(book);
  return /^CURRENCY:[A-Z]{3}$/.test(tx.currency) && new Set(tx.splits.map(s=>s.accountId)).size >= 2 && tx.splits.every(s=>{
    const a=accounts.get(s.accountId);
    return s.reconciled==='n' && !!a && SIMPLE.has(a.type) && a.commodity===tx.currency;
  });
}
function numeric(value:string) {
  const m=/^(-?\d{1,19})\/(\d{1,10})$/.exec(value);
  assert(m,'Invalid posting amount.');
  const n=BigInt(m[1]),d=BigInt(m[2]),max=BigInt('9223372036854775807');
  assert(n>=-max-BigInt(1)&&n<=max&&n!==BigInt(0)&&d>=BigInt(1)&&d<=BigInt(1000000000)&&`${n}/${d}`===value,'Enter a nonzero exact posting amount within the GnuCash range.');
  return rational(value);
}
export function canMarkCleared(book:LedgerBook,tx:BookTransaction,split:BookSplit):boolean {
  const accounts=accountIndex(book),a=accounts.get(split.accountId);
  return ['n','c'].includes(split.reconciled)&&!!a&&['BANK','CASH','CREDIT','ASSET','LIABILITY'].includes(a.type)&&a.commodity===tx.currency&&tx.splits.every(s=>SIMPLE.has(accounts.get(s.accountId)?.type??''));
}
function changeSplit({book, tx}: {book: LedgerBook; tx: BookTransaction}, split: BookSplit, edit: BookEdit): BookSplit {
  if (edit.kind === 'memo') {
    assert(split.memo === edit.before, 'The reviewed memo has changed.');
    checkText(edit.after);
    return { ...split, memo: edit.after };
  }
  if (edit.kind === 'amount') {
    assert(canCorrectFinancials(book,tx)&&split.value===edit.before,'Invalid or stale amount correction.');
    assert(!isZero(add(numeric(edit.after),negate(rational(split.value)))),'The amount is unchanged.');
    return {...split,value:edit.after,quantity:edit.after};
  }
  if (edit.kind === 'cleared') {
    assert(canMarkCleared(book,tx,split)&&split.reconciled===edit.before&&['n','c'].includes(edit.after),'Only eligible cleared/unreconciled postings can change status.');
    return {...split,reconciled:edit.after};
  }
  assert(edit.kind === 'account' && split.accountId === edit.before && GUID.test(edit.after), 'Invalid or stale account correction.');
  assert(eligibleMoveAccounts(book, tx, split).some(a => a.id === edit.after), 'Choose an eligible account with the same commodity for an unreconciled split.');
  return { ...split, accountId: edit.after };
}
/** Preview the exact reviewed edits without mutating the source ledger. Native validation is independent. */
export function applyBookEdits(book: LedgerBook, edits: readonly BookEdit[]): LedgerBook {
  assert(edits.length >= 1 && edits.length <= 100, 'Queue between one and 100 corrections.');
  const accounts = accountIndex(book), changed = new Map(book.transactions.map(t => [t.id, t]));
  const targets = new Set<string>(), checked = new Set<string>();
  for (const edit of edits) {
    assert(['description', 'memo', 'account', 'amount', 'date', 'cleared'].includes(edit.kind) && GUID.test(edit.transactionId) &&
      (['description','date'].includes(edit.kind) ? edit.splitId === '' : GUID.test(edit.splitId)), 'Invalid edit target.');
    assert(typeof edit.before === 'string' && typeof edit.after === 'string' && edit.before.length <= 16384 && edit.before !== edit.after, 'Unchanged or invalid correction.');
    const target = `${edit.kind}:${edit.transactionId}:${edit.splitId}`;
    assert(!targets.has(target), 'The same field already has a queued correction. Remove it before changing it again.');
    targets.add(target);
    const tx = changed.get(edit.transactionId);
    assert(tx, 'Transaction not found.');
    if (!checked.has(tx.id)) { checkTransaction(tx, accounts); checked.add(tx.id); }
    if (edit.kind === 'description') {
      assert(tx.description === edit.before, 'The reviewed description has changed.');
      checkText(edit.after);
      changed.set(tx.id, { ...tx, description: edit.after });
    } else if(edit.kind==='date') {
      assert(canCorrectFinancials(book,tx)&&tx.date===edit.before&&/^\d{4}-\d{2}-\d{2}$/.test(edit.after)&&Number(edit.after.slice(0,4))>=1900&&bookDate(edit.after)===edit.after,'Invalid or stale posting date.');
      changed.set(tx.id,{...tx,date:edit.after});
    } else {
      const split = tx.splits.find(s => s.id === edit.splitId);
      assert(split, 'Split not found.');
      const next = changeSplit({book, tx}, split, edit);
      changed.set(tx.id, { ...tx, splits: tx.splits.map(s => s.id === split.id ? next : s) });
    }
  }
  for(const id of new Set(edits.filter(e=>e.kind==='amount'||e.kind==='date').map(e=>e.transactionId))) {
    assert(canCorrectFinancials(book,book.transactions.find(t=>t.id===id)!)&&canCorrectFinancials(book,changed.get(id)!)&&!edits.some(e=>e.transactionId===id&&e.kind==='cleared'),'Save amount and date corrections before marking a posting cleared.');
  }
  for (const id of checked) checkTransaction(changed.get(id)!, accounts);
  return { ...book, transactions: book.transactions.map(t => changed.get(t.id)!) };
}
function sorted<T extends { id: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function signature(book: LedgerBook): string {
  // Explicit tuples make this comparison independent of source JSON order and object key order.
  return JSON.stringify([
    book.format, book.rootId, book.ignoredTemplates, [...book.issues].sort(),
    sorted(book.accounts).map(a => [a.id, a.parentId, a.name, a.type, a.commodity]),
    sorted(book.contacts??[]).map(c=>[c.id,c.kind,c.code,c.name,c.notes,c.active,c.currency??'']),
    sorted(book.scheduled??[]).map(s => [s.id, s.name, s.enabled, s.autoCreate, s.advanceCreateDays, s.advanceRemindDays, s.start, s.last??'', s.end??'', s.occurrences ? [s.occurrences.total, s.occurrences.remaining] : null, s.templateAccountId, [s.recurrence.multiplier, s.recurrence.period, s.recurrence.start, s.recurrence.weekendAdjust]]),
    sorted(book.transactions).map(t => [t.id, t.date, t.description, t.currency,
      sorted(t.splits).map(s => [s.id, s.accountId, s.value, s.quantity, s.memo, s.reconciled, s.reconcileDate??''])]),
  ]);
}
export function verifyEditedBook(expected: LedgerBook, actual: LedgerBook): void {
  assert(signature(expected) === signature(actual), 'The written copy contains unexpected changes. Nothing was exported.');
}
