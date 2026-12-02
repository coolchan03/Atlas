import { create } from 'zustand';
import { localUniqueId } from '../utils/uniqueId';
import { accountPath, decodeBook, type LedgerBook } from './book';
import { readVault, writeVault, removeVault } from './vault';

export interface LedgerAccount { id: string; name: string; type: 'BANK' | 'CASH' | 'CREDIT'; commodity: string; imported?: boolean }
interface BookReference { key: string; rootId: string; name: string; format: LedgerBook['format']; importedAt: number; transactionCount: number }
export interface Company { id: string; name: string; accounts: LedgerAccount[]; rules: Record<string, Record<string, string>>; book?: BookReference }
export interface AccountingScope { companyId: string; accountId: string; companyName: string; accountName: string; commodity: string }
interface State {
  companies: Company[];
  status: 'idle' | 'loading' | 'ready' | 'failed';
  error?: string;
}
const KEY = 'company-index';
export const useAccounting = create<State>(() => ({ companies: [], status: 'idle' }));
let hydration: Promise<void> | undefined;
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}
export async function loadAccounting(): Promise<void> {
  if (useAccounting.getState().status === 'ready') return;
  if (hydration) return hydration;
  useAccounting.setState({ status: 'loading', error: undefined });
  hydration = (async () => {
    try {
      const raw = await readVault(KEY);
      const parsed = raw === null ? { version: 1, companies: [] } : JSON.parse(raw);
      if (parsed?.version !== 1 || !Array.isArray(parsed.companies) || parsed.companies.length > 100) throw new Error('Company index is invalid.');
      const ids = new Set<string>();
      for (const c of parsed.companies as Company[]) {
        if (!/^company-[a-z0-9-]+$/.test(c.id) || ids.has(c.id) || typeof c.name !== 'string' || !Array.isArray(c.accounts) || c.accounts.length > 10000 || !c.rules || typeof c.rules !== 'object') throw new Error('Company index is damaged.');
        ids.add(c.id);
      }
      useAccounting.setState({ companies: parsed.companies, status: 'ready' });
    } catch {
      useAccounting.setState({ status: 'failed', error: 'Company storage could not be opened. Existing records have not been replaced.' });
    }
  })().finally(() => { hydration = undefined; });
  return hydration;
}
function ready(): Company[] {
  const state = useAccounting.getState();
  if (state.status !== 'ready') throw new Error('Company storage is not ready.');
  return state.companies;
}
async function commit(companies: Company[]): Promise<void> {
  const json = JSON.stringify({ version: 1, companies });
  if (json.length > 2 * 1024 * 1024) throw new Error('The company index is too large.');
  await writeVault(KEY, json);
  useAccounting.setState({ companies });
}
function company(id: string): Company {
  const c = ready().find(x => x.id === id);
  if (!c) throw new Error('The selected company no longer exists.');
  return c;
}
function replace(c: Company): Promise<void> {
  return commit(ready().map(x => x.id === c.id ? c : x));
}
export function addCompany(name: string): Promise<string> {
  return serial(async () => {
    const companies = ready();
    name = name.trim();
    if (!name || name.length > 100 || companies.length >= 100) throw new Error('Choose a valid company name; up to 100 companies.');
    const c: Company = { id: localUniqueId('company'), name, accounts: [], rules: {} };
    await commit([...companies, c]);
    return c.id;
  });
}
export function addLedgerAccount(companyId: string, input: { name: string; type: LedgerAccount['type']; commodity: string }): Promise<string> {
  return serial(async () => {
    const c = company(companyId), name = input.name.trim(), currency = input.commodity.trim().toUpperCase();
    if (!name || name.length > 150 || !['BANK', 'CASH', 'CREDIT'].includes(input.type) || !/^[A-Z]{3}$/.test(currency) || c.accounts.length >= 10000) throw new Error('Enter an account name, type and three-letter currency.');
    const id = localUniqueId('account');
    await replace({ ...c, accounts: [...c.accounts, { id, name, type: input.type, commodity: `CURRENCY:${currency}` }] });
    return id;
  });
}
export function scopeFor(companyId: string, accountId: string): { scope: AccountingScope; rules: Record<string, string> } {
  const c = company(companyId), a = c.accounts.find(x => x.id === accountId);
  if (!a) throw new Error('Select an account belonging to the selected company.');
  return { scope: { companyId, accountId, companyName: c.name, accountName: a.name, commodity: a.commodity }, rules: { ...(c.rules[accountId] ?? {}) } };
}
export function rememberRules(scope: AccountingScope, rules: Record<string, string>): Promise<void> {
  return serial(async () => {
    const c = company(scope.companyId);
    if (!c.accounts.some(a => a.id === scope.accountId)) throw new Error('The original account no longer exists; rules were not saved.');
    // Merge instead of replacing: two completed runs can teach different rules.
    const merged = { ...c.rules[scope.accountId], ...rules };
    if (Object.keys(merged).length > 5000) throw new Error('The account rule limit was reached.');
    await replace({ ...c, rules: { ...c.rules, [scope.accountId]: merged } });
  });
}
function commitBookSource(companyId:string,source:{raw:string;name:string},expected?:Pick<BookReference,'key'|'rootId'>):Promise<LedgerBook>{
  return serial(async () => {
    const c=company(companyId),book=decodeBook(source.raw);
    if(expected&&(c.book?.key!==expected.key||c.book.rootId!==expected.rootId||book.rootId!==expected.rootId))throw new Error('The company book changed or the saved copy belongs to another book. The reports have not been replaced.');
    const key = localUniqueId('book');
    const byId = new Map(book.accounts.map(a => [a.id, a]));
    const imported = book.accounts.flatMap((a): LedgerAccount[] => ['BANK', 'CASH', 'CREDIT'].includes(a.type) && a.commodity.startsWith('CURRENCY:') ? [{
      id: `gnc-${book.rootId}-${a.id}`, name: accountPath(a, byId), type: a.type as LedgerAccount['type'], commodity: a.commodity, imported: true,
    }] : []);
    const accounts = [...c.accounts.filter(a => !a.imported), ...imported];
    const rules = Object.fromEntries(Object.entries(c.rules).filter(([id]) => accounts.some(a => a.id === id)));
    await writeVault(key, source.raw);
    try {
      await replace({ ...c, accounts, rules, book: { key, rootId: book.rootId, name: source.name.slice(0, 180), format: book.format, importedAt: Date.now(), transactionCount: book.transactions.length } });
    } catch (e) { await removeVault(key).catch(() => undefined); throw e; }
    // An interrupted deletion can leave an encrypted orphan, not an exposed source or lost live book.
    if (c.book) await removeVault(c.book.key).catch(() => undefined);
    return book;
  });
}
export function installBook(companyId:string,raw:string,sourceName:string):Promise<void>{
  return commitBookSource(companyId,{raw,name:sourceName}).then(()=>undefined);
}
/** Only called following a confirmed Save As. Protect against changes to the current company reference. */
export function installEditedBook(companyId:string,expected:Pick<BookReference,'key'|'rootId'>,copy:{raw:string;name:string}):Promise<LedgerBook>{
  return commitBookSource(companyId,copy,expected);
}
export async function companyBook(companyId: string): Promise<LedgerBook> {
  const c = company(companyId);
  if (!c.book) throw new Error('Import a GnuCash book first.');
  const raw = await readVault(c.book.key);
  if (raw === null) throw new Error('The imported book is missing. Reimport the source file.');
  const book = decodeBook(raw);
  if (book.rootId !== c.book.rootId) throw new Error('The stored book does not match this company.');
  return book;
}
