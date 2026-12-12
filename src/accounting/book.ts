import { add, isZero, negate, rational, zero } from './rational';
import { decodeContacts, type BookContact } from './bookContacts';
import { decodeScheduled, type BookScheduledTransaction } from './bookScheduled';
import { parseRecord } from '../utils/parseRecord';

export interface BookAccount { id: string; name: string; type: string; parentId: string; commodity: string }
export interface BookSplit { id: string; accountId: string; value: string; quantity: string; memo: string; reconciled: string; reconcileDate?: string }
export interface BookTransaction { id: string; date: string; description: string; currency: string; splits: BookSplit[] }
export interface LedgerBook {
  format: 'xml' | 'gzip-xml' | 'sqlite';
  rootId: string;
  accounts: BookAccount[];
  transactions: BookTransaction[];
  contacts?: BookContact[];
  scheduled?: BookScheduledTransaction[];
  ignoredTemplates: number;
  issues: string[];
}
const GUID = /^[a-f0-9]{32}$/i;
const MAX_CHARS = 8 * 1024 * 1024;
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid ledger record.');
  return value as Record<string, unknown>;
}
function field(r: Record<string, unknown>, key: string, limit = 16384): string {
  const v = r[key];
  if (typeof v !== 'string' || v.length > limit) throw new Error('Invalid ledger field.');
  return v;
}
function guid(r: Record<string, unknown>, key: string, optional = false): string {
  const v = field(r, key, 32).toLowerCase();
  if (!(optional && !v) && !GUID.test(v)) throw new Error('Invalid GnuCash identifier.');
  return v;
}
function list(r: Record<string, unknown>, key: string, max: number): unknown[] {
  const a = r[key];
  if (!Array.isArray(a) || a.length > max) throw new Error('Unsupported book size or record list.');
  return a;
}
export function bookDate(value: string): string {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})(?:$|[ T\d])/.exec(value);
  if (!m) throw new Error('Invalid ledger date.');
  const result = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${result}T12:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== result) throw new Error('Invalid ledger date.');
  return result;
}
function account(value: unknown): BookAccount {
  const a = record(value);
  const type = field(a, 'type', 40).toUpperCase();
  const commodity = field(a, 'commodity', 256);
  if (type !== 'ROOT' && !commodity) throw new Error('An account has no commodity.');
  return { id: guid(a, 'id'), parentId: guid(a, 'parentId', true), name: field(a, 'name'), type, commodity };
}
function split(value: unknown): BookSplit {
  const s = record(value);
  const result = { id: guid(s, 'id'), accountId: guid(s, 'accountId'), value: field(s, 'value', 42), quantity: field(s, 'quantity', 42), memo: field(s, 'memo'), reconciled: field(s, 'reconciled', 1) };
  rational(result.value); rational(result.quantity);
  if (!['y', 'n', 'c', 'f', 'v', ''].includes(result.reconciled)) throw new Error('Invalid reconciliation state.');
  const rawDate=s.reconcileDate;
  if(rawDate!==undefined&&typeof rawDate!=='string')throw new Error('Invalid reconciliation date.');
  return typeof rawDate==='string'&&rawDate&&rawDate!=='19700101000000'?{...result,reconcileDate:bookDate(rawDate)}:result;
}
function transaction(value: unknown): BookTransaction {
  const t = record(value);
  const currency = field(t, 'currency', 256);
  if (!currency) throw new Error('Transaction has no currency.');
  return { id: guid(t, 'id'), date: bookDate(field(t, 'date', 64)), description: field(t, 'description'), currency, splits: list(t, 'splits', 10000).map(split) };
}
function unique<T extends { id: string }>(rows: T[]): Map<string, T> {
  const m = new Map<string, T>();
  for (const row of rows) {
    if (m.has(row.id)) throw new Error('Repeated ledger identifier.');
    m.set(row.id, row);
  }
  return m;
}
function treeRoot(a: BookAccount, accounts: Map<string, BookAccount>): string {
  const seen = new Set<string>();
  let current = a;
  while (current.parentId) {
    if (seen.has(current.id) || seen.size >= 128) throw new Error('Invalid account hierarchy.');
    seen.add(current.id);
    const parent = accounts.get(current.parentId);
    if (!parent) throw new Error('Account parent is missing.');
    current = parent;
  }
  return current.id;
}
interface AccountIndex {
  rootId: string;
  template: string;
  byId: Map<string, BookAccount>;
  roots: Map<string, string>;
}
function indexAccounts(b: Record<string, unknown>): AccountIndex {
  const rootId = guid(b, 'rootId');
  const rawTemplate = guid(b, 'templateRootId', true);
  const template = /^0{32}$/.test(rawTemplate) ? '' : rawTemplate;
  const allAccounts = list(b, 'accounts', 10000).map(account);
  const byId = unique(allAccounts);
  if (byId.get(rootId)?.type !== 'ROOT' || (template && (template === rootId || byId.get(template)?.type !== 'ROOT'))) throw new Error('Invalid book root.');
  const roots = new Map(allAccounts.map(a => [a.id, treeRoot(a, byId)]));
  if ([...roots.values()].some(id => id !== rootId && id !== template)) throw new Error('Book contains a disconnected account tree.');
  return { rootId, template, byId, roots };
}
function postedTransactions(transactions: BookTransaction[], index: AccountIndex) {
  const { rootId, template, byId, roots } = index;
  unique(transactions);
  const usedSplits = new Set<string>();
  const posted: BookTransaction[] = [];
  let ignoredTemplates = 0, unbalanced = 0, short = 0, mismatch = 0;
  for (const tx of transactions) {
    const related = new Set<string>();
    let total = zero();
    for (const s of tx.splits) {
      if (usedSplits.size >= 100000 || usedSplits.has(s.id)) throw new Error('Repeated split or split count limit.');
      usedSplits.add(s.id);
      const accountRoot = roots.get(s.accountId), a = byId.get(s.accountId);
      if (!accountRoot || !a || a.type === 'ROOT') throw new Error('Split references an invalid account.');
      related.add(accountRoot);
      total = add(total, rational(s.value));
      if (accountRoot === rootId && a.commodity === tx.currency && !isZero(add(rational(s.value), negate(rational(s.quantity))))) mismatch++;
    }
    if (template && related.size === 1 && related.has(template)) { ignoredTemplates++; continue; }
    if (related.has(template)) throw new Error('Transaction mixes template and posted accounts.');
    if (tx.splits.length < 2) short++;
    if (!isZero(total)) unbalanced++;
    posted.push(tx);
  }
  return { posted, ignoredTemplates, issues: postingIssues({ unbalanced, short, mismatch }) };
}
function postingIssues({ unbalanced, short, mismatch }: { unbalanced: number; short: number; mismatch: number }): string[] {
  const issues: string[] = [];
  if (unbalanced) issues.push(`${unbalanced} transaction(s) do not balance exactly.`);
  if (short) issues.push(`${short} transaction(s) have fewer than two splits.`);
  if (mismatch) issues.push(`${mismatch} same-commodity splits have different values and quantities.`);
  return issues;
}
/** Validate native import before saving anything. SQL templates are explicitly excluded, never posted. */
export function decodeBook(json: string): LedgerBook {
  if (json.length > MAX_CHARS) throw new Error('Book exceeds mobile import limit.');
  const b = record(parseRecord(json, 'The book file'));
  const format = field(b, 'format', 12);
  if (format !== 'xml' && format !== 'gzip-xml' && format !== 'sqlite') throw new Error('Unknown book format.');
  const index = indexAccounts(b);
  const { rootId, byId, roots } = index;
  const { posted, ignoredTemplates, issues } = postedTransactions(list(b, 'transactions', 25000).map(transaction), index);
  const accounts = [...byId.values()].filter(a => roots.get(a.id) === rootId);
  if (accounts.some(a => /^imbalance|^orphan/i.test(a.name))) issues.push('Review accounts named Imbalance or Orphan; a balanced file can still contain uncategorized postings.');
  const contacts=decodeContacts(b.contacts);
  const scheduled=decodeScheduled(b.scheduled);
  return { format, rootId, accounts, transactions: posted, ignoredTemplates, issues, ...(contacts?.length?{contacts}:{}), ...(scheduled.length?{scheduled}:{}) };
}
export function accountPath(a: BookAccount, accounts: Map<string, BookAccount>): string {
  const names = [a.name];
  let parent = accounts.get(a.parentId);
  while (parent && parent.type !== 'ROOT' && names.length < 128) {
    names.unshift(parent.name);
    parent = accounts.get(parent.parentId);
  }
  return names.join(':');
}
