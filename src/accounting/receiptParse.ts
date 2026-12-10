/**
 * Receipt capture: turns the text of one receipt (typed or OCR'd) into vendor, date, total, tax and a category.
 * Pure. Amounts are integer cents (see cents.ts). Anything it cannot read is left empty and listed in `missing`,
 * so the person fills it in rather than the app guessing.
 */
import { toCents, dayNumber, isoOfDay } from './cents';
import { CATEGORIES } from '../workflows/accountant';

export interface ParsedReceipt {
  vendor?: string;
  /** YYYY-MM-DD */
  date?: string;
  /** Grand total in cents. */
  totalCents?: number;
  /** Tax in cents, when a tax line is printed. */
  taxCents?: number;
  category?: string;
  /** Fields that could not be read. */
  missing: Array<'vendor' | 'date' | 'total'>;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const AMOUNT = /[-]?\$?\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})|[-]?\$?\s?\d+\.\d{2}/g;

/** Keyword to category. The first rule that matches the receipt text wins. */
const CATEGORY_RULES: Array<[RegExp, string]> = [
  [/\b(grocer\w*|supermarket|market|food ?mart|produce)\b/i, 'Groceries'],
  [/\b(cafe|coffee|restaurant|diner|pizza|burger|bistro|bar & grill|takeaway|bakery)\b/i, 'Dining'],
  [/\b(fuel|gas station|petrol|diesel|unleaded)\b/i, 'Fuel'],
  [/\b(electric|water bill|utility|utilities|internet|broadband|phone bill)\b/i, 'Utilities'],
  [/\b(insurance|premium)\b/i, 'Insurance'],
  [/\b(software|subscription|saas|cloud|hosting|domain name)\b/i, 'Software'],
  [/\b(hotel|airline|airfare|train ticket|taxi|uber|lyft|parking|toll)\b/i, 'Travel'],
  [/\b(pharmacy|clinic|dental|optical|medical)\b/i, 'Health'],
  [/\b(bank fee|service charge|atm fee|late fee)\b/i, 'Fees'],
];

/** A date printed on the receipt, as YYYY-MM-DD, or undefined when none is valid. */
export function parseReceiptDate(text: string): string | undefined {
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  const slash = /\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/.exec(text);
  const named = /\b(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})\b|\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  let y: number | undefined;
  let m: number | undefined;
  let d: number | undefined;
  if (iso) {
    [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (named) {
    if (named[2]) {
      [d, m, y] = [Number(named[1]), MONTHS[named[2].toLowerCase()], Number(named[3])];
    } else {
      [m, d, y] = [MONTHS[named[4].toLowerCase()], Number(named[5]), Number(named[6])];
    }
  } else if (slash) {
    // US order (month first). Two-digit years are read as 20xx.
    [m, d, y] = [Number(slash[1]), Number(slash[2]), Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3])];
  }
  if (y === undefined || m === undefined || d === undefined || !m || !d) return undefined;
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const day = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // Reject impossible days such as 2026-02-31 by round-tripping through the calendar.
  return isoOfDay(dayNumber(day)) === day ? day : undefined;
}

/** The last money amount on a line, in cents, or undefined. */
function lastAmountCents(line: string): number | undefined {
  const found = line.match(AMOUNT);
  if (!found) return undefined;
  try {
    return toCents(found[found.length - 1].replace(/\s/g, ''));
  } catch {
    return undefined;
  }
}

const TOTAL_LINE = /\b(grand total|total due|amount due|balance due|total)\b/i;
const SUBTOTAL_LINE = /\bsub\s?total\b/i;
const TAX_LINE = /\b(sales tax|tax|vat|gst|hst)\b/i;

/** Vendor: the first line that is not a date, amount, or a receipt heading. */
export function parseVendor(lines: string[]): string | undefined {
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length < 2 || line.length > 60) continue;
    if (/\d+\.\d{2}\b/.test(line) || /\d{1,4}[-/]\d{1,2}[-/]\d{1,4}/.test(line)) continue;
    if (/^(receipt|invoice|tax invoice|thank you|welcome|store|tel|phone|www\.|http)/i.test(line)) continue;
    return line;
  }
  return undefined;
}

export function parseReceipt(text: string): ParsedReceipt {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const vendor = parseVendor(lines);
  const date = parseReceiptDate(text);

  // Grand total: a total line that is not a subtotal. The last such line wins (totals print at the bottom).
  let totalCents: number | undefined;
  for (const line of lines) {
    if (TOTAL_LINE.test(line) && !SUBTOTAL_LINE.test(line)) {
      const c = lastAmountCents(line);
      if (c !== undefined) totalCents = c;
    }
  }

  let taxCents: number | undefined;
  for (const line of lines) {
    if (TAX_LINE.test(line) && !TOTAL_LINE.test(line)) {
      const c = lastAmountCents(line);
      if (c !== undefined) taxCents = c;
    }
  }

  const category = CATEGORY_RULES.find(([re]) => re.test(text))?.[1];
  const known = category && (CATEGORIES as readonly string[]).includes(category) ? category : undefined;

  const missing: ParsedReceipt['missing'] = [];
  if (!vendor) missing.push('vendor');
  if (!date) missing.push('date');
  if (totalCents === undefined) missing.push('total');

  return { vendor, date, totalCents, taxCents, category: known, missing };
}
