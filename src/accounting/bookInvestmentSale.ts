import { decimalJournalAmount, type JournalInput } from './bookJournalPlan';
import { add, display, negate, rational, type Rational } from './rational';

/**
 * The cash side of selling investment units, as one balanced journal in the company's currency. The units themselves live in Atlas lots
 * (they are a different commodity from the currency, and the journal handles one commodity). The ledger sees the money: the bank receives
 * the proceeds, the cost account gives up the basis, and the difference is the realized gain (or loss, when it is negative).
 * Amounts must land on whole cents; a basis that does not is refused so the person can round it deliberately.
 */
export interface SaleLedger {
  date: string;
  currency: string;
  security: string;
  proceeds: string;
  basis: string;
  bankAccountId: string;
  costAccountId: string;
  gainAccountId: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function wholeCents(text: string, label: string): Rational {
  const value = rational(decimalJournalAmount(text));
  const shown = display(value);
  assert(!shown.includes('/') && (shown.split('.')[1]?.length ?? 0) <= 2, `${label} must land on whole cents. Round it to two decimal places.`);
  return value;
}

export function saleJournal(sale: SaleLedger): JournalInput {
  assert(DATE.test(sale.date), 'The sale needs a date (YYYY-MM-DD).');
  assert(/^CURRENCY:[A-Z]{3}$/.test(sale.currency), 'Select the currency the sale is paid in.');
  assert(sale.security.trim().length > 0, 'Name the security sold.');
  assert(sale.bankAccountId && sale.costAccountId && sale.gainAccountId, 'Choose the bank, cost and gain accounts.');
  assert(new Set([sale.bankAccountId, sale.costAccountId, sale.gainAccountId]).size === 3, 'The bank, cost and gain accounts must be different.');
  const proceeds = wholeCents(sale.proceeds, 'The proceeds');
  const basis = wholeCents(sale.basis, 'The cost basis');
  const gain = add(proceeds, negate(basis));
  const splits: JournalInput['splits'] = [
    { accountId: sale.bankAccountId, amount: display(proceeds), memo: `Proceeds ${sale.security}` },
    { accountId: sale.costAccountId, amount: display(negate(basis)), memo: `Cost ${sale.security}` },
  ];
  if (gain.n !== BigInt(0)) splits.push({ accountId: sale.gainAccountId, amount: display(negate(gain)), memo: `Realized gain ${sale.security}` });
  return { date: sale.date, description: `Sale of ${sale.security.trim()}`, currency: sale.currency, splits };
}
