import type { BookAccount, LedgerBook } from './book';
import { hasInvalidLedgerText } from '../utils/safeText';
export type AccountChange = { kind: 'create'; id: string; name: string; parentId: string; type: string; commodity: string } | { kind: 'rename'; id: string; name: string; before: string };
export type AccountInput = Omit<Extract<AccountChange, {kind:'create'}>, 'id' | 'kind'>;
const families: Record<string, string> = { BANK:'ASSET', CASH:'ASSET', ASSET:'ASSET', CREDIT:'LIABILITY', LIABILITY:'LIABILITY', INCOME:'INCOME', EXPENSE:'EXPENSE', EQUITY:'EQUITY' };
export const editableAccountTypes = Object.keys(families);
const safeName = (name: string) => typeof name === 'string' && name.length > 0 && name.length <= 150 && name === name.trim() && !name.includes(':') && !hasInvalidLedgerText(name) && !/^(imbalance|orphan)/i.test(name);
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
export function compatibleParents(book: LedgerBook, type: string, commodity: string): BookAccount[] {
  return book.accounts.filter(a => a.id === book.rootId || (!!families[type] && families[a.type] === families[type] && a.commodity === commodity));
}
export function applyAccountChanges(book: LedgerBook, changes: readonly AccountChange[]): LedgerBook {
  assert(changes.length <= 100, 'Too many account changes.');
  if (!changes.length) return book;
  const accounts = new Map(book.accounts.map(a => [a.id, a]));
  const ids = new Set(accounts.keys());
  book.transactions.forEach(t => { ids.add(t.id); t.splits.forEach(s => ids.add(s.id)); });
  const targets = new Set<string>();
  for (const change of changes) {
    assert(/^[a-f0-9]{32}$/.test(change.id) && !targets.has(change.id) && safeName(change.name), 'Invalid or duplicate account change. Use a nonempty name without colons.');
    targets.add(change.id);
    let next: BookAccount;
    if (change.kind === 'create') {
      assert(!ids.has(change.id) && accounts.size < 10000 && editableAccountTypes.includes(change.type) && /^CURRENCY:[A-Z]{3}$/.test(change.commodity), 'Invalid new account or ledger size limit.');
      assert(book.accounts.some(a => a.commodity === change.commodity), 'Choose a currency already present in the book.');
      const parent = accounts.get(change.parentId);
      assert(parent && (parent.id === book.rootId || (families[parent.type] === families[change.type] && parent.commodity === change.commodity)), 'Choose the root or a compatible parent account.');
      ids.add(change.id);
      next = {id:change.id,name:change.name,type:change.type,parentId:change.parentId,commodity:change.commodity};
    } else {
      assert(change.kind === 'rename', 'Unsupported account change.');
      const old = accounts.get(change.id);
      assert(old && editableAccountTypes.includes(old.type) && safeName(old.name) && old.name === change.before && old.name !== change.name, 'Invalid or stale account rename.');
      next = {...old,name:change.name};
    }
    assert(![...accounts.values()].some(a => a.id !== next.id && a.parentId === next.parentId && a.name.toLowerCase() === next.name.toLowerCase()), 'An account with that name already exists under this parent.');
    accounts.set(next.id,next);
  }
  return {...book,accounts:[...accounts.values()]};
}
