/**
 * The tools that ship with Atlas. Each does exact arithmetic or data handling by code and returns a short, structured result for the model
 * to interpret: the model decides WHAT to calculate, these decide the numbers. Rates are given as percents here (6.5 means 6.5 percent),
 * because that is how people and small models write them, and results are rounded so they read well (money to cents, ratios to four places).
 */
import type { Schema, ToolSpec } from '../types';
import { chartSpec } from './chart';
import { addBusinessDays, addDays, addMonths, businessDaysBetween, daysBetween, formatDate, parseDate, weekday } from './dates';
import { amortize, cagr, compound, depreciate, futureValue, irr, npv, presentValue, ratios, unitEconomics } from './finance';
import { correlation, describe, outliers, percentile, regression } from './stats';
import { groupBy, parseCsv, profileTable, toCsv } from './tables';
import { countText, dedupeLines, extractMatches, slugify, sortLines, titleCase } from './text';
import { convert } from './units';
import { OFFICE_TOOLS } from '../../office/tools';
import { PC_TOOLS } from '../../pc/tools';
import { CARD_TOOLS } from '../../cards/tools';
import { EXPENSE_TOOLS } from '../../expenses/tools';
import { HABIT_TOOLS } from '../../habits/tools';
import { TRIP_TOOLS } from '../../trip/tools';
import { PHONE_TOOLS } from '../../phone/tools';
import { TRANSLATE_TOOLS } from '../../translator/tools';
import { EXPORT_TOOLS } from '../../office/exportTool';
import { RESEARCH_TOOLS } from '../../research/tools';
import { PANEL_TOOLS } from '../../panel/tools';
import { MEETING_TOOLS } from '../../meetings/tools';
import { FILE_TOOLS } from '../../filemgr/tools';
import { STORY_TOOLS } from '../../story/tools';
import { VISUAL_TOOLS } from '../../visual/tools';
import { GRAPH_TOOLS } from '../../graph/tools';
import { ANALYST_TOOLS } from '../../analyst/tools';
import { APP_TOOLS } from '../../miniapps/tools';

const round = (x: number, places = 6): number => (Number.isFinite(x) ? Number(x.toFixed(places)) : x);
/** Twelve significant figures: clears floating-point noise without flattening very small or very large values the way fixed decimals would. */
const significant = (x: number): number => Number(x.toPrecision(12));
const money = (x: number): number => round(x, 2);
/** Rounds every number in a result, so floating-point noise (0.30000000000000004) never reaches the model. */
export function tidy(v: unknown): unknown {
  if (typeof v === 'number') return Number.isFinite(v) ? significant(v) : String(v);
  if (Array.isArray(v)) return v.map(tidy);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)]));
  return v;
}

const num = (description: string, extra: Partial<Schema> = {}): Schema => ({ type: 'number', description, ...extra });
const numbers = (description: string): Schema => ({ type: 'array', description, items: { type: 'number' } });
const op = (values: string[], description: string): Schema => ({ type: 'string', description, required: true, enum: values });
const need = <T>(value: T | undefined, name: string): T => { if (value === undefined) throw new Error(`${name} is required for this operation.`); return value; };

const STATS: Record<string, (a: Record<string, any>) => unknown> = {
  describe: (a) => describe(need<number[]>(a.values, 'values')),
  correlation: (a) => ({ correlation: correlation(need<number[]>(a.x, 'x'), need<number[]>(a.y, 'y')) }),
  regression: (a) => regression(need<number[]>(a.x, 'x'), need<number[]>(a.y, 'y')),
  outliers: (a) => outliers(need<number[]>(a.values, 'values')),
  percentile: (a) => ({ percentile: a.p, value: percentile(need<number[]>(a.values, 'values').slice().sort((x, y) => x - y), need<number>(a.p, 'p')) }),
};

const INVEST: Record<string, (a: Record<string, any>) => unknown> = {
  future_value: (a) => ({ futureValue: money(futureValue({ rate: need<number>(a.ratePerPeriod, 'ratePerPeriod') / 100, n: need<number>(a.periods, 'periods'), pv: a.amount ?? 0, pmt: a.payment })) }),
  present_value: (a) => ({ presentValue: money(presentValue({ rate: need<number>(a.ratePerPeriod, 'ratePerPeriod') / 100, n: need<number>(a.periods, 'periods'), fv: need<number>(a.amount, 'amount') })) }),
  compound: (a) => ({ finalAmount: money(compound({ principal: need<number>(a.amount, 'amount'), annualRate: need<number>(a.annualRate, 'annualRate') / 100, years: need<number>(a.years, 'years'), perYear: a.perYear })) }),
  npv: (a) => ({ npv: money(npv(need<number>(a.ratePerPeriod, 'ratePerPeriod') / 100, need<number[]>(a.cashFlows, 'cashFlows'))), note: 'cashFlows[0] is today.' }),
  irr: (a) => { const r = irr(need<number[]>(a.cashFlows, 'cashFlows')); return r === null ? { irr: null, note: 'No rate exists: the cash flows must include both money out and money in.' } : { irrPercent: round(r * 100, 4) }; },
  cagr: (a) => ({ cagrPercent: round(cagr(need<number>(a.begin, 'begin'), need<number>(a.end, 'end'), need<number>(a.years, 'years')) * 100, 4) }),
};

const DATES: Record<string, (a: Record<string, any>) => unknown> = {
  add_days: (a) => withDay(addDays(parseDate(a.date), need<number>(a.amount, 'amount'))),
  add_months: (a) => withDay(addMonths(parseDate(a.date), need<number>(a.amount, 'amount'))),
  add_business_days: (a) => withDay(addBusinessDays({ from: parseDate(a.date), days: need<number>(a.amount, 'amount'), holidays: a.holidays })),
  days_between: (a) => ({ days: daysBetween(parseDate(a.date), parseDate(need<string>(a.other, 'other'))) }),
  business_days_between: (a) => ({ businessDays: businessDaysBetween({ a: parseDate(a.date), b: parseDate(need<string>(a.other, 'other')), holidays: a.holidays }) }),
  weekday: (a) => ({ date: a.date, weekday: weekday(parseDate(a.date)) }),
};
const withDay = (d: Date) => ({ date: formatDate(d), weekday: weekday(d) });

/** The table to work on: text given in the call, or a file the person authorised for it. */
function tableOf(a: Record<string, any>, files: Record<string, string> | undefined): { header: string[]; rows: string[][] } {
  const text = a.csv ?? (a.file ? files?.[a.file] : undefined);
  if (typeof text !== 'string') throw new Error(a.file ? `The file "${a.file}" was not provided for this call.` : 'Give the table as csv text, or name a file.');
  return parseCsv(text);
}

const TABLES: Record<string, (a: Record<string, any>, files?: Record<string, string>) => unknown> = {
  profile: (a, f) => profileTable(tableOf(a, f)),
  group: (a, f) => groupBy(tableOf(a, f), { group: need<string>(a.groupColumn, 'groupColumn'), value: need<string>(a.valueColumn, 'valueColumn'), how: a.how ?? 'sum' }),
  to_json: (a, f) => { const t = tableOf(a, f); return t.rows.slice(0, 200).map((r) => Object.fromEntries(t.header.map((h, i) => [h, r[i] ?? '']))); },
  sort: (a, f) => { const t = tableOf(a, f); const i = t.header.indexOf(need<string>(a.groupColumn, 'groupColumn')); if (i < 0) throw new Error(`No column "${a.groupColumn}". The columns are: ${t.header.join(', ')}`); return { csv: toCsv(t.header, t.rows.slice().sort((x, y) => (Number(x[i]) - Number(y[i])) || (x[i] ?? '').localeCompare(y[i] ?? ''))) }; },
};

const TEXTS: Record<string, (a: Record<string, any>) => unknown> = {
  count: (a) => countText(a.text),
  extract: (a) => extractMatches({ text: a.text, pattern: need<string>(a.pattern, 'pattern'), flags: a.flags }),
  slugify: (a) => ({ text: slugify(a.text) }), title_case: (a) => ({ text: titleCase(a.text) }),
  dedupe_lines: (a) => ({ text: dedupeLines(a.text) }), sort_lines: (a) => ({ text: sortLines(a.text) }),
};

const pick = (table: Record<string, (a: Record<string, any>, f?: Record<string, string>) => unknown>, name: string) => {
  const fn = table[name];
  if (!fn) throw new Error(`Unknown operation "${name}". Choose one of: ${Object.keys(table).join(', ')}.`);
  return fn;
};

export const BUILTIN_TOOLS: ToolSpec[] = [
  { name: 'stats', description: 'Descriptive statistics, correlation, a best-fit line, outliers or a percentile for lists of numbers. Exact: use it instead of estimating.', tags: ['average', 'mean', 'median', 'mode', 'standard deviation', 'variance', 'correlation', 'regression', 'trend', 'outlier', 'percentile', 'quartile', 'statistics'],
    input: { operation: op(Object.keys(STATS), 'What to compute'), values: numbers('The numbers (describe, outliers, percentile)'), x: numbers('First list (correlation, regression)'), y: numbers('Second list, same length as x'), p: num('Percentile from 0 to 100', { min: 0, max: 100 }) },
    output: 'The figures asked for, as an object.', permissions: ['compute'], run: (a) => tidy(pick(STATS, a.operation)(a)) },
  { name: 'loan_calculator', description: 'Payment, total interest and a year-by-year table for a loan or mortgage paid in equal instalments. The annual rate is a percent (6.5 means 6.5 percent).', tags: ['mortgage', 'loan', 'payment', 'amortization', 'interest', 'monthly payment', 'car loan', 'repayment'],
    input: { principal: { ...num('Amount borrowed', { min: 0 }), required: true }, annualRatePercent: { ...num('Yearly interest rate in percent', { min: 0, max: 100 }), required: true }, years: { ...num('Length in years', { min: 0.1, max: 100 }), required: true }, paymentsPerYear: { type: 'integer', description: 'Payments per year (default 12)', min: 1, max: 365 } },
    output: 'payment, totalPaid, totalInterest, and a row per year with interest, principal and the balance at its end.', permissions: ['compute'],
    run: (a) => { const r = amortize({ principal: a.principal, annualRate: a.annualRatePercent / 100, years: a.years, perYear: a.paymentsPerYear }); return tidy({ ...r, payment: money(r.payment), totalPaid: money(r.totalPaid), totalInterest: money(r.totalInterest), years: r.years.slice(0, 50).map((y) => ({ ...y, interest: money(y.interest), principal: money(y.principal), endBalance: money(y.endBalance) })) }); } },
  { name: 'investment_calculator', description: 'Future value, present value, compound growth, net present value, internal rate of return or compound annual growth rate. Rates are percents.', tags: ['future value', 'present value', 'npv', 'irr', 'return', 'compound interest', 'growth rate', 'cagr', 'investment', 'savings', 'retirement'],
    input: { operation: op(Object.keys(INVEST), 'What to compute'), amount: num('Starting or target amount'), payment: num('Regular payment added each period (future_value)'), ratePerPeriod: num('Interest rate per period, in percent (future_value, present_value, npv)'), periods: num('Number of periods'), annualRate: num('Yearly rate in percent (compound)'), years: num('Years (compound, cagr)'), perYear: { type: 'integer', description: 'Times compounded per year (compound)', min: 1, max: 365 }, cashFlows: numbers('Cash flows, money out negative; the first is today (npv, irr)'), begin: num('Starting value (cagr)'), end: num('Ending value (cagr)') },
    output: 'The figure asked for.', permissions: ['compute'], run: (a) => tidy(pick(INVEST, a.operation)(a)) },
  { name: 'depreciation_calculator', description: 'Depreciation expense and book value for each year of an asset: straight line, declining balance (double by default) or sum of the years digits.', tags: ['depreciation', 'asset', 'book value', 'salvage', 'straight line', 'declining balance', 'accounting'],
    input: { cost: { ...num('Cost of the asset', { min: 0 }), required: true }, salvage: { ...num('Value at the end of its life', { min: 0 }), required: true }, lifeYears: { type: 'integer', description: 'Useful life in years', required: true, min: 1, max: 100 }, method: { type: 'string', description: 'Method', enum: ['straight_line', 'declining_balance', 'sum_of_years'] }, factor: num('Declining balance factor (default 2)', { min: 1, max: 4 }) },
    output: 'A row per year: expense and book value.', permissions: ['compute'],
    run: (a) => tidy(depreciate({ cost: a.cost, salvage: a.salvage, life: a.lifeYears, method: a.method ?? 'straight_line', factor: a.factor }).map((r) => ({ year: r.year, expense: money(r.expense), bookValue: money(r.bookValue) }))) },
  { name: 'financial_ratios', description: 'Financial ratios from statement figures. Give whichever figures you have (revenue, cogs, netIncome, operatingIncome, interestExpense, currentAssets, currentLiabilities, inventory, receivables, totalAssets, totalLiabilities, equity); it computes every ratio they allow.', tags: ['ratio', 'current ratio', 'quick ratio', 'margin', 'return on equity', 'roe', 'roa', 'debt to equity', 'liquidity', 'profitability', 'financial statements', 'turnover'],
    input: { figures: { type: 'object', description: 'Figures by name, e.g. {"revenue": 500000, "cogs": 300000}', required: true } },
    output: 'A list of ratios with their formulas, and which ones could not be computed.', permissions: ['compute'],
    run: (a) => { const figures = Object.fromEntries(Object.entries(a.figures as Record<string, unknown>).map(([k, v]) => [k, Number(String(v).replace(/[$,]/g, ''))])); const out = ratios(figures); return tidy({ ratios: out, notComputed: ['currentRatio', 'quickRatio', 'debtToEquity', 'grossMargin', 'netMargin', 'returnOnEquity', 'returnOnAssets'].filter((n) => !out.some((r) => r.name === n)) }); } },
  { name: 'unit_economics', description: 'Whether each sale makes money: contribution and margin per unit, break-even units per month, and months to earn back the cost of a customer, with warnings.', tags: ['unit economics', 'break even', 'break-even', 'contribution margin', 'cac', 'payback', 'pricing', 'startup', 'business', 'profit per sale'],
    input: { price: { ...num('Price per unit'), required: true }, variableCost: { ...num('Cost of each unit sold (materials, delivery, fees)'), required: true }, fixedMonthly: num('Fixed costs per month'), capacity: num('Most units that can be made or served per month'), customerCost: num('Cost of getting one customer'), unitsPerCustomerMonth: num('Units each customer buys per month (default 1)') },
    output: 'contribution, margin, breakEvenUnits, paybackMonths and a list of flags.', permissions: ['compute'], run: (a) => tidy(unitEconomics(a as Parameters<typeof unitEconomics>[0])) },
  { name: 'convert_units', description: 'Convert between units of length, mass, volume, area, speed, time, data size and temperature.', tags: ['convert', 'conversion', 'unit', 'miles', 'kilometers', 'pounds', 'kilograms', 'celsius', 'fahrenheit', 'gallons', 'liters', 'inches', 'feet'],
    input: { value: { ...num('The amount'), required: true }, from: { type: 'string', description: 'Unit to convert from', required: true }, to: { type: 'string', description: 'Unit to convert to', required: true } },
    output: 'value, from, to, result.', permissions: ['compute'], run: (a) => tidy({ value: a.value, from: a.from, to: a.to, result: convert({ value: a.value, from: a.from, to: a.to }) }) },
  { name: 'date_math', description: 'Calendar arithmetic: add days, months or business days to a date, the days or business days between two dates, or the weekday of a date. Dates are YYYY-MM-DD.', tags: ['date', 'deadline', 'days between', 'business days', 'weekday', 'due date', 'calendar', 'add days', 'add months', 'how many days'],
    input: { operation: op(Object.keys(DATES), 'What to compute'), date: { type: 'string', description: 'The date, YYYY-MM-DD', required: true }, other: { type: 'string', description: 'A second date (days_between, business_days_between)' }, amount: num('How many days or months to add (negative goes back)', { min: -100_000, max: 100_000 }), holidays: { type: 'array', description: 'Holiday dates to skip as business days', items: { type: 'string' } } },
    output: 'A date and its weekday, or a count of days.', permissions: ['compute'], run: (a) => tidy(pick(DATES, a.operation)(a)) },
  { name: 'table_tools', description: 'Read CSV data: describe every column (type, gaps, repeated rows, ranges), group and total a column, convert to JSON, or sort. For a large file, name the file instead of pasting it.', tags: ['csv', 'table', 'spreadsheet', 'column', 'rows', 'group by', 'pivot', 'summarize data', 'missing values', 'duplicates', 'dataset'],
    input: { operation: op(Object.keys(TABLES), 'What to do'), csv: { type: 'string', description: 'The CSV text (small tables)', maxLength: 200_000 }, file: { type: 'string', description: 'Name of a file provided for this call' }, groupColumn: { type: 'string', description: 'Column to group or sort by' }, valueColumn: { type: 'string', description: 'Column to total (group)' }, how: { type: 'string', description: 'How to combine (group)', enum: ['sum', 'average', 'count', 'min', 'max'] } },
    output: 'A column profile, grouped totals, rows as objects, or sorted CSV.', permissions: ['compute'], run: (a, ctx) => tidy(pick(TABLES, a.operation)(a, ctx.files)) },
  { name: 'text_tools', description: 'Count words, characters and sentences; pull every match of a pattern out of a text; make a URL slug or title case; remove repeated lines or sort lines.', tags: ['word count', 'regex', 'extract', 'find all', 'slug', 'title case', 'sort lines', 'duplicates', 'characters', 'sentences'],
    input: { operation: op(Object.keys(TEXTS), 'What to do'), text: { type: 'string', description: 'The text', required: true, maxLength: 100_000 }, pattern: { type: 'string', description: 'Regular expression (extract)', maxLength: 300 }, flags: { type: 'string', description: 'Regular expression flags, such as i (extract)', maxLength: 5 } },
    output: 'Counts, a list of matches, or the changed text.', permissions: ['compute'], run: (a) => tidy(pick(TEXTS, a.operation)(a)) },
  { name: 'chart_data', description: 'Describe a line, bar, pie or scatter chart as checked data (labels, series, minimum, maximum and total of each series) that a screen, document or slide can draw.', tags: ['chart', 'graph', 'plot', 'bar chart', 'line chart', 'pie chart', 'visualize', 'visualise'],
    input: { type: { type: 'string', description: 'Chart type', required: true, enum: ['line', 'bar', 'pie', 'scatter'] }, title: { type: 'string', description: 'Chart title' }, labels: { type: 'array', description: 'One label per point', required: true, items: { type: 'string' } }, series: { type: 'array', description: 'Lists of {name, values}', required: true, items: { type: 'object', properties: { name: { type: 'string', required: true }, values: { type: 'array', required: true, items: { type: 'number' } } } } } },
    output: 'The chart spec with a summary of each series.', permissions: ['compute'], run: (a) => tidy(chartSpec({ type: a.type, title: a.title, labels: a.labels, series: a.series })) },
  ...OFFICE_TOOLS,
  ...TRANSLATE_TOOLS,
  ...EXPORT_TOOLS,
  ...PC_TOOLS,
  ...CARD_TOOLS,
  ...EXPENSE_TOOLS,
  ...HABIT_TOOLS,
  ...TRIP_TOOLS,
  ...PHONE_TOOLS,
  ...RESEARCH_TOOLS,
  ...PANEL_TOOLS,
  ...MEETING_TOOLS,
  ...FILE_TOOLS,
  ...STORY_TOOLS,
  ...VISUAL_TOOLS,
  ...GRAPH_TOOLS,
  ...ANALYST_TOOLS,
  ...APP_TOOLS,
];
