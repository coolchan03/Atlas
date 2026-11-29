/**
 * Time-value-of-money, loan, depreciation, ratio and break-even arithmetic. Pure functions with the formula in each comment, so a result
 * can be checked by hand. Money is rounded to cents only when a function says so; rates are per period as a decimal (0.005 is 0.5 percent).
 */

/** The payment each period on a loan: principal `pv`, `n` periods at `rate` per period, optional balloon `fv` left at the end. */
export function payment(args: { rate: number; n: number; pv: number; fv?: number }): number {
  const { rate, n, pv, fv = 0 } = args;
  if (rate === 0) return (pv + fv) / n; // no interest: the loan is just split evenly
  const growth = (1 + rate) ** n;
  return ((pv * growth + fv) * rate) / (growth - 1);
}

export const futureValue = (a: { rate: number; n: number; pv: number; pmt?: number }): number =>
  (a.rate === 0 ? a.pv + (a.pmt ?? 0) * a.n : a.pv * (1 + a.rate) ** a.n + ((a.pmt ?? 0) * ((1 + a.rate) ** a.n - 1)) / a.rate);

export const presentValue = (a: { rate: number; n: number; fv: number }): number => a.fv / (1 + a.rate) ** a.n;

/** Net present value: flows[0] happens now, flows[1] after one period, and so on (unlike the spreadsheet NPV function, which starts one period out). */
export const npv = (rate: number, flows: number[]): number => flows.reduce((total, cf, t) => total + cf / (1 + rate) ** t, 0);

/** The rate that makes the net present value zero, or null when the flows never change sign (no such rate). Found by bisection, so it cannot diverge. */
export function irr(flows: number[]): number | null {
  if (!(flows.some((f) => f < 0) && flows.some((f) => f > 0))) return null;
  let [lo, hi] = [-0.99, 10];
  if (npv(lo, flows) * npv(hi, flows) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo, flows) * npv(mid, flows) <= 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Compound annual growth rate between two values over a number of years. */
export const cagr = (begin: number, end: number, years: number): number => (end / begin) ** (1 / years) - 1;

interface YearRow { year: number; interest: number; principal: number; endBalance: number }
export interface Amortization { payment: number; periods: number; totalPaid: number; totalInterest: number; years: YearRow[] }

/** A loan paid off in equal payments: the payment, the totals, and interest, principal and balance for each year. */
export function amortize(args: { principal: number; annualRate: number; years: number; perYear?: number }): Amortization {
  const { principal, annualRate, years, perYear = 12 } = args;
  const n = Math.round(years * perYear);
  const rate = annualRate / perYear;
  const pmt = payment({ rate, n, pv: principal });
  let balance = principal;
  const rows: YearRow[] = [];
  let row: YearRow = { year: 1, interest: 0, principal: 0, endBalance: balance };
  for (let i = 1; i <= n; i++) {
    const interest = balance * rate;
    const paid = Math.min(pmt - interest, balance);
    balance -= paid;
    row = { ...row, interest: row.interest + interest, principal: row.principal + paid, endBalance: Math.max(0, balance) };
    if (i % perYear === 0 || i === n) { rows.push(row); row = { year: rows.length + 1, interest: 0, principal: 0, endBalance: balance }; }
  }
  const totalPaid = pmt * n;
  return { payment: pmt, periods: n, totalPaid, totalInterest: totalPaid - principal, years: rows };
}

export const compound = (a: { principal: number; annualRate: number; years: number; perYear?: number }): number => a.principal * (1 + a.annualRate / (a.perYear ?? 1)) ** ((a.perYear ?? 1) * a.years);

export type Depreciation = 'straight_line' | 'declining_balance' | 'sum_of_years';

/** The depreciation expense for each year of an asset's life. It never takes the book value below the salvage value. */
export function depreciate(args: { cost: number; salvage: number; life: number; method: Depreciation; factor?: number }): Array<{ year: number; expense: number; bookValue: number }> {
  const { cost, salvage, life, method, factor = 2 } = args;
  const rows: Array<{ year: number; expense: number; bookValue: number }> = [];
  let book = cost;
  const syd = (life * (life + 1)) / 2;
  for (let year = 1; year <= life; year++) {
    const raw = method === 'straight_line' ? (cost - salvage) / life : method === 'sum_of_years' ? ((cost - salvage) * (life - year + 1)) / syd : (book * factor) / life;
    const expense = Math.max(0, Math.min(raw, book - salvage));
    book -= expense;
    rows.push({ year, expense, bookValue: book });
  }
  return rows;
}

export interface Ratio { name: string; value: number | null; formula: string }
const RATIOS: Array<[string, string, string[], (v: Record<string, number>) => number]> = [
  ['currentRatio', 'current assets / current liabilities', ['currentAssets', 'currentLiabilities'], (v) => v.currentAssets / v.currentLiabilities],
  ['quickRatio', '(current assets - inventory) / current liabilities', ['currentAssets', 'inventory', 'currentLiabilities'], (v) => (v.currentAssets - v.inventory) / v.currentLiabilities],
  ['debtToEquity', 'total liabilities / equity', ['totalLiabilities', 'equity'], (v) => v.totalLiabilities / v.equity],
  ['debtRatio', 'total liabilities / total assets', ['totalLiabilities', 'totalAssets'], (v) => v.totalLiabilities / v.totalAssets],
  ['grossMargin', '(revenue - cost of goods sold) / revenue', ['revenue', 'cogs'], (v) => (v.revenue - v.cogs) / v.revenue],
  ['operatingMargin', 'operating income / revenue', ['operatingIncome', 'revenue'], (v) => v.operatingIncome / v.revenue],
  ['netMargin', 'net income / revenue', ['netIncome', 'revenue'], (v) => v.netIncome / v.revenue],
  ['returnOnAssets', 'net income / total assets', ['netIncome', 'totalAssets'], (v) => v.netIncome / v.totalAssets],
  ['returnOnEquity', 'net income / equity', ['netIncome', 'equity'], (v) => v.netIncome / v.equity],
  ['assetTurnover', 'revenue / total assets', ['revenue', 'totalAssets'], (v) => v.revenue / v.totalAssets],
  ['inventoryTurnover', 'cost of goods sold / inventory', ['cogs', 'inventory'], (v) => v.cogs / v.inventory],
  ['daysSalesOutstanding', 'receivables / revenue x 365', ['receivables', 'revenue'], (v) => (v.receivables / v.revenue) * 365],
  ['interestCoverage', 'operating income / interest expense', ['operatingIncome', 'interestExpense'], (v) => v.operatingIncome / v.interestExpense],
];

/** Every ratio the given figures are enough for (a missing figure skips that ratio; a zero denominator gives null, never infinity). */
export function ratios(figures: Record<string, number>): Ratio[] {
  return RATIOS.filter(([, , needs]) => needs.every((k) => Number.isFinite(figures[k]))).map(([name, formula, , fn]) => {
    const v = fn(figures);
    return { name, formula, value: Number.isFinite(v) ? v : null };
  });
}

export interface UnitEconomics { contribution: number; margin: number | null; breakEvenUnits: number | null; paybackMonths: number | null; flags: string[] }

/** What each sale earns after its own costs, how many sales cover the fixed costs, and how long a customer takes to earn back what getting them cost. */
export function unitEconomics(a: { price: number; variableCost: number; fixedMonthly?: number; capacity?: number; customerCost?: number; unitsPerCustomerMonth?: number }): UnitEconomics {
  const contribution = a.price - a.variableCost;
  const margin = a.price > 0 ? contribution / a.price : null;
  const breakEvenUnits = contribution > 0 && a.fixedMonthly !== undefined ? Math.ceil(a.fixedMonthly / contribution) : null;
  const perMonth = contribution * (a.unitsPerCustomerMonth ?? 1);
  const paybackMonths = a.customerCost !== undefined && perMonth > 0 ? a.customerCost / perMonth : null;
  const flags: string[] = [];
  if (contribution <= 0) flags.push('The price is not above the cost of each sale: every sale loses money.');
  if (margin !== null && margin > 0 && margin < 0.2) flags.push('The margin on each sale is under 20 percent.');
  if (breakEvenUnits !== null && a.capacity !== undefined && breakEvenUnits > a.capacity) flags.push('Break-even needs more sales per month than can be made or served.');
  if (paybackMonths !== null && paybackMonths > 12) flags.push('A customer takes more than 12 months to earn back what getting them cost.');
  return { contribution, margin, breakEvenUnits, paybackMonths, flags };
}
