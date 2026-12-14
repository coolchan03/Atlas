/**
 * Puts a vendor or customer and a category on every row of a read statement, using what the person taught Atlas for
 * this client first and a guess otherwise, and builds the CSV files. Every guess is marked as one. Pure.
 */
import { csvCell } from '../../workflows/statement';
import { DEFAULT_CHART, UNCATEGORIZED, guessCategory, onChart } from './categories';
import { matchChecks, type CheckPicture } from './checks';
import type { Direction, StatementRow } from './readStatement';
import { guessVendor } from './vendor';

/** What the person taught Atlas about one client's bank lines. Kept with the client. */
export interface ClientBookRules {
  /** The client's categories. */
  chart: string[];
  /** Vendor key (from guessVendor) to the name the person gave it. */
  vendorNames: Record<string, string>;
  /** "out:KEY" or "in:KEY" to the category the person chose for lines from that vendor in that direction. */
  categories: Record<string, string>;
  /** Check number to the payee (and memo) the person typed. */
  checkPayees: Record<string, { payee: string; memo?: string }>;
}

export const emptyRules = (): ClientBookRules => ({ chart: [...DEFAULT_CHART], vendorNames: {}, categories: {}, checkPayees: {} });

export type Source = 'you' | 'guess' | 'picture';

export interface ClassifiedRow extends StatementRow {
  vendor: string;
  vendorKey: string;
  vendorFrom: Source;
  category: string;
  /** "you": the person's rule. "guess": Atlas's guess. A "sure" guess is still a guess. */
  categoryFrom: 'you' | 'guess';
  categorySure: boolean;
  checkNumber?: string;
  checkMemo?: string;
}

export const directionOf = (cents: number): Direction => (cents < 0 ? 'out' : 'in');
export const ruleKey = (direction: Direction, vendorKey: string): string => `${direction}:${vendorKey}`;

/** Every row with its vendor, category and check details. `pictures` are the checks read from pictures for this statement. */
export function classifyRows(rows: StatementRow[], rules: ClientBookRules, pictures: CheckPicture[] = []): { rows: ClassifiedRow[]; notes: string[] } {
  const chart = rules.chart.length ? rules.chart : DEFAULT_CHART;
  const { byRow, notes } = matchChecks(rows, pictures, rules.checkPayees);
  const out = rows.map((row): ClassifiedRow => {
    const check = byRow.get(row.n);
    const direction = directionOf(row.cents);
    const guess = check?.payee ? { name: check.payee, key: check.payee.toUpperCase().replace(/\s+/g, ' ').trim() } : guessVendor(row.description);
    const taughtName = rules.vendorNames[guess.key];
    const vendor = taughtName ?? guess.name;
    const vendorFrom: Source = taughtName ? 'you' : check?.payee ? (check.from === 'you' ? 'you' : 'picture') : 'guess';
    const taught = rules.categories[ruleKey(direction, guess.key)];
    const taughtOnChart = taught ? onChart(chart, taught) : undefined;
    const base = { ...row, vendor, vendorKey: guess.key, vendorFrom, ...(check ? { checkNumber: check.number, ...(check.memo ? { checkMemo: check.memo } : {}) } : {}) };
    if (taughtOnChart) return { ...base, category: taughtOnChart, categoryFrom: 'you', categorySure: true };
    const c = guessCategory({ description: `${row.description} ${check?.memo ?? ''}`, vendor, direction }, chart);
    return { ...base, category: c.category, categoryFrom: 'guess', categorySure: c.sure };
  });
  return { rows: out, notes };
}

/** Rows the person should look at: anything not taught, the least certain first. Grouped by vendor so one answer fixes them all. */
export function reviewGroups(rows: ClassifiedRow[]): Array<{ key: string; direction: Direction; vendor: string; category: string; sure: boolean; count: number; cents: number; sample: string; check?: string }> {
  const groups = new Map<string, { key: string; direction: Direction; vendor: string; category: string; sure: boolean; count: number; cents: number; sample: string; check?: string }>();
  for (const r of rows) {
    if (r.categoryFrom === 'you' && r.vendorFrom === 'you') continue;
    const direction = directionOf(r.cents);
    const id = ruleKey(direction, r.vendorKey);
    const g = groups.get(id);
    if (g) { g.count += 1; g.cents += r.cents; g.sure = g.sure && r.categorySure; continue; }
    groups.set(id, { key: r.vendorKey, direction, vendor: r.vendor, category: r.category, sure: r.categorySure, count: 1, cents: r.cents, sample: r.description, ...(r.checkNumber ? { check: r.checkNumber } : {}) });
  }
  return [...groups.values()].sort((a, b) => Number(a.sure) - Number(b.sure) || (a.category === UNCATEGORIZED ? -1 : 0) - (b.category === UNCATEGORIZED ? -1 : 0) || Math.abs(b.cents) - Math.abs(a.cents));
}

/** The person's correction for one vendor: its name and, for lines going this direction, its category. Returns new rules. */
export function teach(rules: ClientBookRules, change: { key: string; direction: Direction; vendor?: string; category?: string; check?: { number: string; memo?: string } }): ClientBookRules {
  const next: ClientBookRules = { ...rules, vendorNames: { ...rules.vendorNames }, categories: { ...rules.categories }, checkPayees: { ...rules.checkPayees } };
  const vendor = change.vendor?.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (change.check && vendor) next.checkPayees[change.check.number] = { payee: vendor, ...(change.check.memo ? { memo: change.check.memo } : {}) };
  const key = change.check && vendor ? vendor.toUpperCase() : change.key;
  if (vendor) next.vendorNames[key] = vendor;
  if (change.category) {
    const name = onChart(next.chart, change.category);
    if (!name) throw new Error(`"${change.category}" is not one of this client's categories.`);
    next.categories[ruleKey(change.direction, key)] = name;
  }
  return next;
}

const dollars = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;
const SOURCE_WORDS: Record<Source, string> = { you: 'Your rule', guess: 'Guess', picture: 'Read from check picture (guess)' };

export const CSV_HEADER = ['Date', 'Description', 'Amount', 'Vendor or customer', 'Vendor source', 'Category', 'Category source', 'Check number', 'Check memo', 'Statement', 'Account', 'Page'];

/** One statement's rows, or several statements' rows, as CSV. Money is written as plain numbers so spreadsheets add them up. */
export function rowsToCsv(rows: Array<ClassifiedRow & { statement: string; account?: string }>): string {
  const body = rows.map((r) => [
    r.date, r.description, dollars(r.cents), r.vendor, SOURCE_WORDS[r.vendorFrom],
    r.category, r.categoryFrom === 'you' ? 'Your rule' : r.categorySure ? 'Guess (likely)' : 'Guess (check it)',
    r.checkNumber ?? '', r.checkMemo ?? '', r.statement, r.account ?? '', r.page,
  ].map(csvCell).join(','));
  return `${[CSV_HEADER.join(','), ...body].join('\n')}\n`;
}

/** Rows of several statements in date order, keeping each statement's own order for the same day. */
export function combinedRows<T extends ClassifiedRow & { statement: string; order: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
}
