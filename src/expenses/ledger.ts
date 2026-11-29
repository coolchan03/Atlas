/**
 * A plain list of what was spent, kept as data. A receipt read from a photo (parsed by code, totals checked) becomes one entry; months
 * are totalled by category by code, so a figure is a sum of entries, never an estimate. The category is a keyword guess the person can change.
 */
import type { Receipt } from '../visual/parse';

export interface Expense { id: string; date: string; merchant: string; category: string; amount: number; note?: string }

export const CATEGORIES = ['Groceries', 'Eating out', 'Transport', 'Home', 'Health', 'Shopping', 'Bills', 'Fun', 'Other'] as const;

const WORDS: Array<[string, RegExp]> = [
  ['Groceries', /\b(grocer|supermarket|market|mart|aldi|lidl|tesco|kroger|safeway|whole foods|costco|bakery|produce|milk|bread|eggs)\b/i],
  ['Eating out', /\b(cafe|coffee|restaurant|pizza|burger|grill|diner|bistro|bar|pub|sushi|taco|kitchen|bakehouse|starbucks|mcdonald)\b/i],
  ['Transport', /\b(fuel|gas|petrol|shell|bp|uber|lyft|taxi|parking|toll|train|metro|bus|airline|flight)\b/i],
  ['Health', /\b(pharmacy|chemist|drug|clinic|dental|dentist|doctor|optical|hospital|cvs|walgreens)\b/i],
  ['Home', /\b(hardware|ikea|furniture|garden|home depot|lowe|paint|plumb|electric supply|cleaning)\b/i],
  ['Bills', /\b(electric|water|internet|broadband|phone|mobile|insurance|rent|utility|utilities|subscription)\b/i],
  ['Fun', /\b(cinema|movie|theatre|theater|concert|game|steam|netflix|spotify|ticket|museum)\b/i],
  ['Shopping', /\b(store|shop|boutique|clothing|apparel|shoes|amazon|target|walmart|mall|electronics)\b/i],
];

export const guessCategory = (merchant: string, itemNames: string[] = []): string => {
  const text = `${merchant} ${itemNames.join(' ')}`;
  return WORDS.find(([, re]) => re.test(merchant))?.[0] ?? WORDS.find(([, re]) => re.test(text))?.[0] ?? 'Other';
};

const round = (n: number): number => Math.round(n * 100) / 100;
/** The person's own calendar day (not UTC, which is already tomorrow for part of every evening in the Americas). */
export const localDay = (now: number): string => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const today = localDay;
export const monthOf = (date: string): string => date.slice(0, 7);

/** A receipt as an entry (not saved): the date falls back to today, the amount to the total, else the sum of the items. */
export function fromReceipt(r: Receipt, now: number): { entry: Omit<Expense, 'id'>; checks: string[] } {
  const amount = r.total ?? (r.itemsSum > 0 ? r.itemsSum : 0);
  const checks = [...r.checks];
  if (!r.date) checks.push('No date was found, so today is used.');
  return { entry: { date: r.date ?? today(now), merchant: r.merchant || 'Unknown', category: guessCategory(r.merchant, r.items.map((i) => i.name)), amount: round(amount) }, checks };
}

export interface MonthSummary { month: string; total: number; count: number; byCategory: Array<{ category: string; total: number; share: number }>; previousTotal: number; change: number | null }

export function summarize(expenses: Expense[], month: string): MonthSummary {
  const inMonth = expenses.filter((e) => monthOf(e.date) === month);
  const total = round(inMonth.reduce((s, e) => s + e.amount, 0));
  const sums = new Map<string, number>();
  for (const e of inMonth) sums.set(e.category, (sums.get(e.category) ?? 0) + e.amount);
  const [y, m] = month.split('-').map(Number);
  const previous = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
  const previousTotal = round(expenses.filter((e) => monthOf(e.date) === previous).reduce((s, e) => s + e.amount, 0));
  return {
    month, total, count: inMonth.length, previousTotal,
    byCategory: [...sums].map(([category, t]) => ({ category, total: round(t), share: total > 0 ? Math.round((t / total) * 100) : 0 })).sort((a, b) => b.total - a.total),
    change: previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : null,
  };
}

const field = (v: string): string => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (expenses: Expense[]): string => ['date,merchant,category,amount,note', ...[...expenses].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, field(e.merchant), e.category, e.amount.toFixed(2), field(e.note ?? '')].join(','))].join('\n');

/** Checks what a person typed before it is saved. */
export function validate(e: Partial<Omit<Expense, 'id'>>): { entry: Omit<Expense, 'id'> } | { error: string } {
  const amount = Number(e.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e7) return { error: 'The amount must be a number above zero.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date ?? '') || Number.isNaN(Date.parse(e.date!))) return { error: 'The date must look like 2026-11-29.' };
  const merchant = String(e.merchant ?? '').trim().slice(0, 60);
  if (!merchant) return { error: 'Say where it was spent.' };
  return { entry: { date: e.date!, merchant, amount: round(amount), category: CATEGORIES.includes(e.category as never) ? e.category! : 'Other', note: e.note?.slice(0, 200) } };
}
