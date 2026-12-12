import { validateBudget, type Budget } from './bookBudgets';
import { exactValue, openLot, type Lot, type PricePoint } from './bookLots';
import { validateTaxTable, type TaxTable } from './bookTax';
import type { ExchangeRate } from './bookCurrency';
import { parseRecord } from '../utils/parseRecord';

/**
 * Planning data kept beside each company's GnuCash snapshot: tax tables, budgets, investment lots, security price
 * history and exchange rates. This module owns the format. Parsing and validation are pure, so a damaged record is
 * refused before any screen shows it, and a write is refused before any byte reaches storage.
 */
export interface BusinessData {
  version: 1;
  taxTables: TaxTable[];
  budgets: Budget[];
  lots: Record<string, Lot[]>;
  prices: Record<string, PricePoint[]>;
  rates: ExchangeRate[];
}

const LIMIT = 200;
const SECURITY = /^[A-Za-z0-9:_-]{1,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^CURRENCY:[A-Z]{3}$/;

export const emptyBusinessData = (): BusinessData => ({ version: 1, taxTables: [], budgets: [], lots: {}, prices: {}, rates: [] });

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function validateLots(lots: Record<string, Lot[]>): void {
  for (const [security, list] of Object.entries(lots)) {
    assert(SECURITY.test(security), 'A lot names a security with an invalid identifier.');
    list.reduce<Lot[]>((held, lot) => openLot(held, lot), []);
  }
}

function validatePrices(prices: Record<string, PricePoint[]>): void {
  for (const [security, list] of Object.entries(prices)) {
    assert(SECURITY.test(security), 'A price names a security with an invalid identifier.');
    for (const p of list) {
      assert(DATE.test(p.date), 'Each price needs a date (YYYY-MM-DD).');
      assert(exactValue(p.price).n > BigInt(0), 'Prices must be positive exact decimals.');
    }
  }
}

function validateRates(rates: ExchangeRate[]): void {
  for (const r of rates) {
    assert(CURRENCY.test(r.from) && CURRENCY.test(r.to) && r.from !== r.to, 'An exchange rate names two different currencies.');
    assert(DATE.test(r.date), 'Each exchange rate needs a date (YYYY-MM-DD).');
    assert(exactValue(r.rate).n > BigInt(0), 'Exchange rates must be positive exact decimals.');
  }
}

/** Refuse any structure that a screen could not show truthfully. */
export function validateBusinessData(data: BusinessData): void {
  assert(data.version === 1, 'Business data has an unknown version.');
  assert(data.taxTables.length <= LIMIT && data.budgets.length <= LIMIT && data.rates.length <= 1000, 'Business data exceeds its limits.');
  data.taxTables.forEach(validateTaxTable);
  data.budgets.forEach(validateBudget);
  validateLots(data.lots);
  validatePrices(data.prices);
  validateRates(data.rates);
}

export function serializeBusinessData(data: BusinessData): string {
  validateBusinessData(data);
  return JSON.stringify(data);
}

/** Missing record means no planning data yet. Any other content must parse and validate, or it is refused. */
export function parseBusinessData(raw: string | null): BusinessData {
  if (raw === null) return emptyBusinessData();
  const parsed = parseRecord(raw, 'Business data') as BusinessData;
  validateBusinessData(parsed);
  return parsed;
}
