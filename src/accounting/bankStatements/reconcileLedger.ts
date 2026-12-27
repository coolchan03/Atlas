/**
 * Reconcile a read bank statement against a ledger (audit C10, H23, H31).
 * Deterministic matching by amount and date window, with description hints; every match and exception keeps
 * its evidence (bank row, page, ledger entry), and every guess or unmatched item is listed for human review.
 * Never invents or adjusts an entry to make the totals agree. Pure.
 */
import { csvCell } from '../../workflows/statement';
import type { StatementResult } from './processStatement';

export interface ReconBankRow {
  n?: number;
  date: string;
  description: string;
  cents: number;
  page?: number;
  vendor?: string;
  category?: string;
  account?: string;
  signFrom?: string;
  categoryFrom?: string;
  categorySure?: boolean;
}

export interface LedgerEntry {
  id: string;
  date: string;
  description: string;
  cents: number;
  account?: string;
}

export interface AccountRule {
  match: string;
  account: string;
}

export type ReconExceptionKind = 'missing-from-ledger' | 'amount-differs' | 'missing-from-statement' | 'duplicate-suspect' | 'needs-review';

export interface ReconException {
  kind: ReconExceptionKind;
  bankRow?: number;
  ledgerId?: string;
  detail: string;
  evidence: string;
}

export interface ReconMatch {
  bankRow: number;
  date: string;
  description: string;
  cents: number;
  ledgerId: string;
  ledgerDate: string;
  differenceDays: number;
  account: string;
}

export interface AccountMapping {
  bankRow: number;
  account: string;
  source: 'rule' | 'category' | 'unmapped';
}

export interface BankLedgerReconciliation {
  fileName?: string;
  matched: ReconMatch[];
  exceptions: ReconException[];
  accountMap: AccountMapping[];
  bankTotalCents: number;
  ledgerTotalCents: number;
  differenceCents: number;
  bankNetCents: number;
  ledgerNetCents: number;
  balanced: boolean;
  report: string;
  csv: string;
}

export interface ReconcileOptions {
  fileName?: string;
  dateWindowDays?: number;
  accountRules?: AccountRule[];
}

const DAY_MS = 86_400_000;
const MAX_WINDOW_DAYS = 30;

const money = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;
const rowLabel = (row: ReconBankRow, index: number): string => `bank row ${row.n ?? index + 1} (${row.date} ${row.description.slice(0, 60)} ${money(row.cents)})`;

const dayNumber = (iso: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const at = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(at) ? Math.round(at / DAY_MS) : null;
};

/** Days between two dates, or null when either date is not valid. */
export function daysBetween(a: string, b: string): number | null {
  const left = dayNumber(a);
  const right = dayNumber(b);
  return left === null || right === null ? null : Math.abs(left - right);
}

/** Maps a bank row to a ledger account: a person's rule first, then the row's account or category, else unmapped. */
export function mapAccount(row: ReconBankRow, rules: AccountRule[] = []): AccountMapping {
  const text = `${row.vendor ?? ''} ${row.description} ${row.category ?? ''}`.toLowerCase();
  const hit = rules.find((rule) => rule.match.trim() && text.includes(rule.match.trim().toLowerCase()));
  if (hit) return { bankRow: row.n ?? 0, account: hit.account.trim(), source: 'rule' };
  if (row.account?.trim()) return { bankRow: row.n ?? 0, account: row.account.trim(), source: 'rule' };
  if (row.category?.trim() && row.category !== 'Uncategorized') return { bankRow: row.n ?? 0, account: row.category.trim(), source: 'category' };
  return { bankRow: row.n ?? 0, account: 'Unmapped - review', source: 'unmapped' };
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
}

function descriptionLikely(a: string, b: string): boolean {
  const left = new Set(wordsOf(a));
  return wordsOf(b).some((word) => left.has(word));
}

interface MatchPick { index: number; differenceDays: number }

interface CandidateArgs { row: ReconBankRow; ledger: LedgerEntry[]; used: Set<number>; window: number; sameMagnitudeOnly: boolean }

function bestCandidate({ row, ledger, used, window, sameMagnitudeOnly }: CandidateArgs): MatchPick | null {
  let best: MatchPick | null = null;
  ledger.forEach((entry, index) => {
    if (used.has(index)) return;
    const days = daysBetween(row.date, entry.date);
    if (days === null || days > window) return;
    if (sameMagnitudeOnly ? Math.abs(entry.cents) !== Math.abs(row.cents) : entry.cents !== row.cents) return;
    if (!best || days < best.differenceDays) best = { index, differenceDays: days };
  });
  return best;
}

interface MatchOutcome { matchedIndex?: number; exception?: ReconException }

interface MatchArgs { row: ReconBankRow; index: number; ledger: LedgerEntry[]; used: Set<number>; window: number }

function matchRow({ row, index, ledger, used, window }: MatchArgs): MatchOutcome {
  const exact = bestCandidate({ row, ledger, used, window, sameMagnitudeOnly: false });
  if (exact) {
    used.add(exact.index);
    return { matchedIndex: exact.index };
  }
  const near = bestCandidate({ row, ledger, used, window, sameMagnitudeOnly: true });
  if (near) {
    const entry = ledger[near.index];
    used.add(near.index);
    return {
      exception: {
        kind: 'amount-differs', bankRow: row.n ?? index + 1, ledgerId: entry.id,
        detail: `The bank shows ${money(row.cents)} but ledger entry ${entry.id} shows ${money(entry.cents)}; the sign may be wrong or an amount misread.`,
        evidence: `${rowLabel(row, index)} <-> ledger ${entry.id} (${entry.date} ${entry.description})`,
      },
    };
  }
  const similar = ledger.findIndex((entry, i) => !used.has(i) && descriptionLikely(row.description, entry.description) && Math.abs(entry.cents) === Math.abs(row.cents));
  return {
    exception: {
      kind: similar >= 0 ? 'amount-differs' : 'missing-from-ledger', bankRow: row.n ?? index + 1,
      ...(similar >= 0 ? { ledgerId: ledger[similar].id } : {}),
      detail: similar >= 0 ? 'A ledger entry with a similar description exists on another date; check it by hand.' : 'No ledger entry matches this amount and date.',
      evidence: rowLabel(row, index),
    },
  };
}

function duplicateSuspects(bank: ReconBankRow[]): ReconException[] {
  const seen = new Map<string, number>();
  const out: ReconException[] = [];
  bank.forEach((row, index) => {
    const key = `${row.date}|${row.description}|${row.cents}`;
    const first = seen.get(key);
    if (first !== undefined) {
      out.push({ kind: 'duplicate-suspect', bankRow: row.n ?? index + 1, detail: 'The same date, description and amount appears more than once; confirm it is a real second charge.', evidence: `${rowLabel(row, index)} repeats bank row ${first}` });
    } else seen.set(key, row.n ?? index + 1);
  });
  return out;
}

function reviewFlags(row: ReconBankRow, index: number): ReconException[] {
  const out: ReconException[] = [];
  if (row.signFrom === 'none' || row.signFrom === 'words') {
    out.push({ kind: 'needs-review', bankRow: row.n ?? index + 1, detail: 'The amount sign was guessed from words or left unknown; confirm whether money came in or went out.', evidence: rowLabel(row, index) });
  }
  if (row.categoryFrom === 'guess' && row.categorySure === false) {
    out.push({ kind: 'needs-review', bankRow: row.n ?? index + 1, detail: 'The category is a guess and needs a person to confirm it.', evidence: rowLabel(row, index) });
  }
  return out;
}

function highestCountKey(labels: string[]): string | null {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [label, count] of counts) if (count > bestCount) { best = label; bestCount = count; }
  return best;
}

function reconciliationCsv(args: { bank: ReconBankRow[]; matches: Map<number, ReconMatch>; exceptions: ReconException[]; accounts: Map<number, AccountMapping> }): string {
  const header = 'Bank row,Date,Description,Amount,Vendor,Category,Ledger account,Match status,Ledger id,Exceptions';
  const rows = args.bank.map((row, index) => {
    const n = row.n ?? index + 1;
    const match = args.matches.get(n);
    const reasons = args.exceptions.filter((item) => item.bankRow === n).map((item) => `${item.kind}: ${item.detail}`);
    return [
      n, row.date, row.description, money(row.cents), row.vendor ?? '', row.category ?? '',
      args.accounts.get(n)?.account ?? '', match ? 'matched' : reasons.length ? 'exception' : 'unmatched',
      match?.ledgerId ?? '', reasons.join(' | '),
    ].map(csvCell).join(',');
  });
  return `${[header, ...rows].join('\n')}\n`;
}

function buildReport(args: { options: ReconcileOptions; bank: ReconBankRow[]; ledger: LedgerEntry[]; matched: ReconMatch[]; exceptions: ReconException[]; bankNetCents: number; ledgerNetCents: number; differenceCents: number }): string {
  const { options, bank, ledger, matched, exceptions, bankNetCents, ledgerNetCents, differenceCents } = args;
  const lines = [
    `# Bank reconciliation${options.fileName ? `: ${options.fileName}` : ''}`,
    '',
    `- Bank transactions: ${bank.length} (net ${money(bankNetCents)})`,
    `- Ledger entries: ${ledger.length} (net ${money(ledgerNetCents)})`,
    `- Matched: ${matched.length}`,
    `- Exceptions for review: ${exceptions.length}`,
    `- Difference between bank and ledger nets: ${money(differenceCents)}`,
    `- Result: ${matched.length === bank.length && exceptions.length === 0 && differenceCents === 0 ? 'reconciled' : 'not fully reconciled; a person must review the exceptions'}`,
    '',
    '## Matched',
    ...(matched.length ? matched.map((m) => `- Bank row ${m.bankRow} (${m.date}, ${money(m.cents)}, ${m.description.slice(0, 60)}) = ledger ${m.ledgerId} (${m.differenceDays} day(s) apart)`) : ['- None']),
    '',
    '## Exceptions',
    ...(exceptions.length ? exceptions.map((e) => `- [${e.kind}]${e.bankRow ? ` row ${e.bankRow}` : ''}${e.ledgerId ? ` / ${e.ledgerId}` : ''}: ${e.detail} Evidence: ${e.evidence}`) : ['- None']),
    '',
    'Every adjustment needs a person\'s review. This report never changes the ledger or the bank figures.',
  ];
  return `${lines.join('\n')}\n`;
}

/** Reconciles bank rows with ledger entries and returns matches, exceptions, account mapping, evidence, a report and CSV. */
export function reconcileLedger(bank: ReconBankRow[], ledger: LedgerEntry[], options: ReconcileOptions = {}): BankLedgerReconciliation {
  const window = Math.min(MAX_WINDOW_DAYS, Math.max(0, Math.round(options.dateWindowDays ?? 3)));
  const rules = options.accountRules ?? [];
  const used = new Set<number>();
  const matched: ReconMatch[] = [];
  const matchesByRow = new Map<number, ReconMatch>();
  const exceptions: ReconException[] = [];
  const accounts = new Map<number, AccountMapping>();
  bank.forEach((row, index) => {
    const n = row.n ?? index + 1;
    const account = mapAccount({ ...row, n }, rules);
    accounts.set(n, account);
    const outcome = matchRow({ row: { ...row, n }, index, ledger, used, window });
    if (outcome.exception || outcome.matchedIndex === undefined) {
      if (outcome.exception) exceptions.push(outcome.exception);
      return;
    }
    const entry = ledger[outcome.matchedIndex];
    const match: ReconMatch = {
      bankRow: n, date: row.date, description: row.description, cents: row.cents, ledgerId: entry.id, ledgerDate: entry.date,
      differenceDays: daysBetween(row.date, entry.date) ?? 0, account: account.account,
    };
    matched.push(match);
    matchesByRow.set(n, match);
  });
  ledger.forEach((entry, index) => {
    if (used.has(index)) return;
    exceptions.push({ kind: 'missing-from-statement', ledgerId: entry.id, detail: 'This ledger entry has no matching bank transaction.', evidence: `ledger ${entry.id} (${entry.date} ${entry.description} ${money(entry.cents)})` });
  });
  exceptions.push(...duplicateSuspects(bank));
  bank.forEach((row, index) => exceptions.push(...reviewFlags({ ...row, n: row.n ?? index + 1 }, index)));
  const bankNetCents = bank.reduce((sum, row) => sum + row.cents, 0);
  const ledgerNetCents = ledger.reduce((sum, entry) => sum + entry.cents, 0);
  const differenceCents = bankNetCents - ledgerNetCents;
  const report = buildReport({ options, bank, ledger, matched, exceptions, bankNetCents, ledgerNetCents, differenceCents });
  const csv = reconciliationCsv({ bank, matches: matchesByRow, exceptions, accounts });
  return {
    fileName: options.fileName, matched, exceptions, accountMap: [...accounts.values()],
    bankTotalCents: bank.reduce((sum, row) => sum + Math.abs(row.cents), 0),
    ledgerTotalCents: ledger.reduce((sum, entry) => sum + Math.abs(entry.cents), 0),
    differenceCents, bankNetCents, ledgerNetCents,
    balanced: matched.length === bank.length && exceptions.length === 0 && differenceCents === 0,
    report, csv,
  };
}

/** Reconciles a statement result (read + classified rows) with ledger entries. Keeps page and guess evidence. */
export function reconcileStatementToLedger(statement: StatementResult, ledger: LedgerEntry[], options: ReconcileOptions = {}): BankLedgerReconciliation {
  const bank: ReconBankRow[] = statement.rows.map((row) => ({
    n: row.n, date: row.date, description: row.description, cents: row.cents, page: row.page,
    vendor: row.vendor, category: row.category, signFrom: row.signFrom, categoryFrom: row.categoryFrom, categorySure: row.categorySure,
  }));
  return reconcileLedger(bank, ledger, { fileName: options.fileName ?? statement.fileName, ...options });
}

function toCents(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/[$,\s]/g, '');
  const negative = text.startsWith('(') && text.endsWith(')');
  const clean = negative ? text.slice(1, -1) : text;
  const m = clean.match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return (m[1] === '-' || negative ? -cents : cents);
}

function parseJsonArray(raw: unknown, what: string): unknown[] {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { throw new Error(`${what} must be a JSON array.`); }
  }
  if (!Array.isArray(value)) throw new Error(`${what} must be a JSON array.`);
  return value;
}

/** Parses the bank rows argument: [{date, description, cents | amount}]. */
export function parseBankRows(raw: unknown): ReconBankRow[] {
  const list = parseJsonArray(raw, 'bank_rows');
  return list.map((item, index) => {
    const row = item as Record<string, unknown>;
    const cents = toCents(row.cents ?? row.amount);
    if (typeof row.date !== 'string' || typeof row.description !== 'string' || cents === null) {
      throw new Error(`bank_rows item ${index + 1} needs date, description and cents (or amount).`);
    }
    const n = typeof row.n === 'number' ? row.n : typeof row.row === 'number' ? row.row : index + 1;
    return { n, date: row.date.trim(), description: row.description.trim(), cents };
  });
}

/** Parses ledger entries: [{id, date, description, cents | amount}], or a CSV with date,description,amount[,id]. */
export function parseLedgerEntries(raw: unknown): LedgerEntry[] {
  const list = parseJsonArray(raw, 'ledger');
  return list.map((item, index) => {
    const entry = item as Record<string, unknown>;
    const cents = toCents(entry.cents ?? entry.amount);
    if (typeof entry.date !== 'string' || typeof entry.description !== 'string' || cents === null) {
      throw new Error(`ledger item ${index + 1} needs date, description and cents (or amount).`);
    }
    return {
      id: typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `L${index + 1}`,
      date: entry.date.trim(), description: entry.description.trim(), cents,
      ...(typeof entry.account === 'string' ? { account: entry.account } : {}),
    };
  });
}

/** Short tool reply: the report plus the matched ledger account summary. */
export function formatReconciliation(result: BankLedgerReconciliation): string {
  const unmapped = result.accountMap.filter((item) => item.source === 'unmapped').length;
  const accountLine = `Account mapping: ${result.accountMap.length - unmapped} mapped, ${unmapped} need review.`;
  const topKey = highestCountKey(result.accountMap.map((item) => item.account));
  return `${result.report}\n${accountLine}${topKey ? ` Most used account: ${topKey}.` : ''}`;
}
