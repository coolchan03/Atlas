/**
 * The exact-calculation libraries behind the AI's tools. Each is checked against answers worked out independently (by hand, or the standard
 * published figure), because the whole point is that the AI does not estimate these.
 */
import { chartSpec } from '../../src/aitools/builtin/chart';
import { addBusinessDays, addDays, addMonths, businessDaysBetween, daysBetween, formatDate, parseDate, weekday } from '../../src/aitools/builtin/dates';
import { amortize, cagr, compound, depreciate, futureValue, irr, npv, payment, presentValue, ratios, unitEconomics } from '../../src/aitools/builtin/finance';
import { tidy } from '../../src/aitools/builtin';
import { correlation, describe as describeNumbers, outliers, percentile, regression } from '../../src/aitools/builtin/stats';
import { groupBy, parseCsv, profileTable, toCsv, toNumber } from '../../src/aitools/builtin/tables';
import { countText, dedupeLines, extractMatches, slugify, sortLines, titleCase } from '../../src/aitools/builtin/text';
import { convert } from '../../src/aitools/builtin/units';

const close = (a: number, b: number, places = 2) => expect(a).toBeCloseTo(b, places);

describe('statistics', () => {
  it('describes a list the way a statistics course would', () => {
    const d = describeNumbers([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(d).toMatchObject({ n: 8, sum: 40, mean: 5, median: 4.5, modes: [4], min: 2, max: 9, range: 7, q1: 4, q3: 5.5, iqr: 1.5, populationStdev: 2 });
    close(d.stdev, Math.sqrt(32 / 7), 6); // the sample figure divides by n - 1
    close(d.variance, 32 / 7, 6);
    expect(describeNumbers([1, 2, 3]).modes).toEqual([]); // no value repeats: no mode
    expect(describeNumbers([1, 1, 2, 2]).modes).toEqual([1, 2]);
  });

  it('finds correlation, the best-fit line and outliers', () => {
    const [x, y] = [[1, 2, 3, 4, 5], [2, 4, 5, 4, 5]];
    close(correlation(x, y), 0.774597, 5);
    const r = regression(x, y);
    close(r.slope, 0.6, 9); close(r.intercept, 2.2, 9); close(r.r2, 0.6, 9);
    expect(outliers([10, 12, 11, 13, 12, 100])).toEqual([{ index: 5, value: 100 }]);
    expect(outliers([10, 11, 12, 13])).toEqual([]);
    expect(percentile([1, 2, 3, 4, 5], 90)).toBeCloseTo(4.6, 9);
  });
});

describe('finance', () => {
  it('works out the payment and the whole cost of a mortgage', () => {
    close(payment({ rate: 0.05 / 12, n: 360, pv: 200_000 }), 1073.64);
    close(payment({ rate: 0, n: 12, pv: 1200 }), 100);
    const a = amortize({ principal: 200_000, annualRate: 0.05, years: 30 });
    close(a.payment, 1073.64);
    close(a.totalInterest, 186_511.57, 0);
    expect(a.years).toHaveLength(30);
    close(a.years[29].endBalance, 0, 6);
    close(a.years[0].interest + a.years[0].principal, 12 * a.payment, 6); // a year's payments are all interest and principal
    close(a.years[0].interest, 9933, 0); // the first year of interest on this loan in published schedules
  });

  it('values money over time', () => {
    close(futureValue({ rate: 0.05, n: 10, pv: 1000 }), 1628.89);
    close(futureValue({ rate: 0.05, n: 10, pv: 1000, pmt: 100 }), 1628.89 + 1257.79);
    close(presentValue({ rate: 0.05, n: 10, fv: 1628.894627 }), 1000, 4);
    close(compound({ principal: 1000, annualRate: 0.06, years: 10, perYear: 12 }), 1819.4);
    close(npv(0.1, [-100, 60, 60]), 4.13);
    close(irr([-100, 60, 60])!, 0.130662, 5);
    expect(irr([100, 50])).toBeNull(); // no money out: no rate exists
    expect(irr([-100, -50])).toBeNull();
    close(cagr(100, 200, 5), 0.148698, 5);
  });

  it('depreciates an asset three ways without going below its salvage value', () => {
    expect(depreciate({ cost: 10_000, salvage: 1000, life: 5, method: 'straight_line' }).map((r) => r.expense)).toEqual([1800, 1800, 1800, 1800, 1800]);
    const db = depreciate({ cost: 10_000, salvage: 1000, life: 5, method: 'declining_balance' });
    expect(db.map((r) => r.expense)).toEqual([4000, 2400, 1440, 864, 296]); // the last year stops at the salvage value
    expect(db[4].bookValue).toBe(1000);
    expect(depreciate({ cost: 10_000, salvage: 1000, life: 5, method: 'sum_of_years' }).map((r) => r.expense)).toEqual([3000, 2400, 1800, 1200, 600]);
  });

  it('computes every ratio the figures allow, and gives null for a zero denominator', () => {
    const out = ratios({ revenue: 500_000, cogs: 300_000, netIncome: 50_000, currentAssets: 200_000, currentLiabilities: 100_000, inventory: 50_000 });
    const get = (n: string) => out.find((r) => r.name === n)?.value;
    expect(get('grossMargin')).toBeCloseTo(0.4, 9);
    expect(get('netMargin')).toBeCloseTo(0.1, 9);
    expect(get('currentRatio')).toBe(2);
    expect(get('quickRatio')).toBe(1.5);
    expect(get('inventoryTurnover')).toBe(6);
    expect(out.find((r) => r.name === 'returnOnEquity')).toBeUndefined(); // no equity figure
    expect(ratios({ revenue: 0, cogs: 0 }).find((r) => r.name === 'grossMargin')?.value).toBeNull();
  });

  it('finds what each sale earns, the break-even and the warnings', () => {
    const u = unitEconomics({ price: 50, variableCost: 30, fixedMonthly: 4000, capacity: 150, customerCost: 100 });
    expect(u).toMatchObject({ contribution: 20, margin: 0.4, breakEvenUnits: 200, paybackMonths: 5 });
    expect(u.flags).toEqual(['Break-even needs more sales per month than can be made or served.']);
    expect(unitEconomics({ price: 25, variableCost: 30, fixedMonthly: 1000 }).flags[0]).toMatch(/loses money/);
    expect(unitEconomics({ price: 100, variableCost: 90 }).flags[0]).toMatch(/under 20 percent/);
    expect(unitEconomics({ price: 50, variableCost: 40, customerCost: 500 }).flags.join(' ')).toMatch(/more than 12 months/);
  });
});

describe('units', () => {
  it('converts within a family and between temperatures', () => {
    close(convert({ value: 1, from: 'mile', to: 'km' }), 1.609344, 6);
    close(convert({ value: 5, from: 'kilometers', to: 'miles' }), 3.10686, 4);
    close(convert({ value: 1, from: 'gal', to: 'l' }), 3.785412, 5);
    close(convert({ value: 2.5, from: 'lb', to: 'kg' }), 1.13398, 4);
    close(convert({ value: 90, from: 'min', to: 'h' }), 1.5, 9);
    close(convert({ value: 100, from: 'celsius', to: 'fahrenheit' }), 212, 9);
    close(convert({ value: 32, from: 'f', to: 'c' }), 0, 9);
    close(convert({ value: 0, from: 'c', to: 'k' }), 273.15, 9);
    close(convert({ value: 1, from: 'GiB', to: 'MB' }), 1073.741824, 6);
  });
  it('says what is wrong when it cannot convert', () => {
    expect(() => convert({ value: 1, from: 'kg', to: 'km' })).toThrow(/Cannot convert mass .* to length/);
    expect(() => convert({ value: 1, from: 'smoots', to: 'km' })).toThrow(/Unknown unit "smoots"\. Known: length: /);
  });
});

describe('dates', () => {
  it('adds days and months across leap years and month ends', () => {
    expect(formatDate(addDays(parseDate('2024-02-28'), 2))).toBe('2024-03-01');
    expect(formatDate(addDays(parseDate('2023-02-28'), 1))).toBe('2023-03-01');
    expect(formatDate(addMonths(parseDate('2024-01-31'), 1))).toBe('2024-02-29');
    expect(formatDate(addMonths(parseDate('2023-01-31'), 1))).toBe('2023-02-28');
    expect(formatDate(addMonths(parseDate('2024-11-15'), 3))).toBe('2025-02-15');
    expect(weekday(parseDate('2024-03-15'))).toBe('Friday');
    expect(daysBetween(parseDate('2024-01-01'), parseDate('2024-12-31'))).toBe(365);
  });
  it('counts business days, skipping weekends and listed holidays', () => {
    const friday = parseDate('2024-03-15');
    expect(formatDate(addBusinessDays({ from: friday, days: 1 }))).toBe('2024-03-18');
    expect(formatDate(addBusinessDays({ from: friday, days: 1, holidays: ['2024-03-18'] }))).toBe('2024-03-19');
    expect(formatDate(addBusinessDays({ from: friday, days: 5 }))).toBe('2024-03-22');
    expect(formatDate(addBusinessDays({ from: parseDate('2024-03-18'), days: -1 }))).toBe('2024-03-15');
    expect(businessDaysBetween({ a: parseDate('2024-03-11'), b: parseDate('2024-03-18') })).toBe(5);
    expect(businessDaysBetween({ a: parseDate('2024-03-18'), b: parseDate('2024-03-11') })).toBe(-5);
  });
  it('refuses a date that is not real', () => {
    for (const bad of ['2024-02-30', '15/03/2024', 'tomorrow', '2024-13-01', '']) expect(() => parseDate(bad)).toThrow(/YYYY-MM-DD/);
  });
});

describe('tables', () => {
  it('reads CSV with quotes, doubled quotes, line breaks inside quotes and other separators', () => {
    const t = parseCsv('name,note,amount\n"Smith, J","said ""hi""",10\nLee,"two\nlines",20\n');
    expect(t.header).toEqual(['name', 'note', 'amount']);
    expect(t.rows).toEqual([['Smith, J', 'said "hi"', '10'], ['Lee', 'two\nlines', '20']]);
    expect(parseCsv('a;b\n1;2').rows).toEqual([['1', '2']]);
    expect(parseCsv('a\tb\r\n1\t2\r\n\r\n').rows).toEqual([['1', '2']]);
    expect(parseCsv(toCsv(t.header, t.rows))).toEqual(t); // writing it out and reading it back changes nothing
  });
  it('reads numbers as a spreadsheet does', () => {
    expect([toNumber('$1,234.50'), toNumber('(500)'), toNumber('12%'), toNumber(' 7 '), toNumber('abc'), toNumber('')]).toEqual([1234.5, -500, 12, 7, null, null]);
  });
  it('describes the columns by counting, so the AI never reads every row', () => {
    const rows = Array.from({ length: 1000 }, (_x, i) => [`2024-01-${String((i % 28) + 1).padStart(2, '0')}`, String(i % 10), i % 7 === 0 ? '' : `item ${i % 3}`]);
    rows.push(rows[0].slice());
    const p = profileTable({ header: ['date', 'qty', 'item'], rows });
    expect(p).toMatchObject({ rowCount: 1001, columnCount: 3 });
    expect(p.columns[0]).toMatchObject({ type: 'date', filled: 1001, min: '2024-01-01', max: '2024-01-28' });
    expect(p.columns[1]).toMatchObject({ type: 'number', min: 0, max: 9, distinct: 10 });
    expect(p.columns[1].mean).toBeCloseTo(4.5, 1);
    expect(p.columns[2]).toMatchObject({ type: 'text', missing: 144 });
    expect(p.duplicateRows).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(p).length).toBeLessThan(3000); // a thousand rows, a few hundred words
  });
  it('groups and totals, and names the columns when one is missing', () => {
    const t = parseCsv('region,sales\nEast,100\nWest,50\nEast,"1,000"\nWest,\n');
    expect(groupBy(t, { group: 'region', value: 'sales', how: 'sum' })).toEqual([{ group: 'East', result: 1100, rows: 2 }, { group: 'West', result: 50, rows: 2 }]);
    expect(groupBy(t, { group: 'region', value: 'sales', how: 'average' })[1]).toEqual({ group: 'West', result: 50, rows: 2 });
    expect(groupBy(t, { group: 'region', value: 'sales', how: 'count' })[0].result).toBe(2);
    expect(() => groupBy(t, { group: 'area', value: 'sales', how: 'sum' })).toThrow(/no column called "area"\. The columns are: region, sales/);
  });
});

describe('text and charts', () => {
  it('counts, extracts, cleans, and refuses a pattern that can run for ever', () => {
    expect(countText('Hello there. How are you?\nFine!')).toEqual({ characters: 31, words: 6, lines: 2, sentences: 3 });
    expect(extractMatches({ text: 'Call 555-1234 or 555-9876.', pattern: '(\\d{3}-\\d{4})' })).toEqual(['555-1234', '555-9876']);
    expect(extractMatches({ text: 'A b A', pattern: 'a', flags: 'i' })).toEqual(['A', 'A']);
    expect(() => extractMatches({ text: 'aaaa', pattern: '(a+)+$' })).toThrow(/far too long/);
    expect(() => extractMatches({ text: 'a'.repeat(200_000), pattern: 'a' })).toThrow(/longer than/);
    expect([slugify('  Héllo, World! 2024 '), titleCase('the QUICK brown-fox'), dedupeLines('a\nb\na'), sortLines('b\nc\na')]).toEqual(['hello-world-2024', 'The Quick Brown-Fox', 'a\nb', 'a\nb\nc']);
  });
  it('checks a chart and summarises its series', () => {
    const c = chartSpec({ type: 'bar', labels: ['Q1', 'Q2'], series: [{ name: 'Sales', values: [10, 30] }] });
    expect(c.summary).toEqual([{ name: 'Sales', min: 10, max: 30, total: 40 }]);
    expect(() => chartSpec({ type: 'line', labels: ['a', 'b', 'c'], series: [{ name: 'S', values: [1, 2] }] })).toThrow(/2 values but there are 3 labels/);
    expect(() => chartSpec({ type: 'pie', labels: ['a'], series: [{ name: 'S', values: [1] }, { name: 'T', values: [2] }] })).toThrow(/one series/);
    expect(() => chartSpec({ type: 'pie', labels: ['a', 'b'], series: [{ name: 'S', values: [1, -2] }] })).toThrow(/negative/);
    expect(() => chartSpec({ type: 'bar', labels: [], series: [] })).toThrow(/at least one series/);
  });
  it('removes floating-point noise before a result reaches the model', () => {
    expect(tidy({ a: 0.1 + 0.2, b: [1 / 3], c: NaN, d: 'x' })).toEqual({ a: 0.3, b: [0.333333333333], c: 'NaN', d: 'x' });
  });
});

describe('review fixes', () => {

  it('reads numbers written with decimal commas as well as thousands commas', () => {
    expect(toNumber('1,5')).toBe(1.5);
    expect(toNumber('1,234')).toBe(1234);
    expect(toNumber('$1,234.50')).toBe(1234.5);
    expect(toNumber('1.234,50')).toBe(1234.5);
    expect(toNumber('(500)')).toBe(-500);
    expect(toNumber('abc')).toBeNull();
  });
  it('groups a large table and counts a long text without slowing down', () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => [i % 2 ? 'a' : 'b', '1']);
    const t0 = Date.now();
    expect(groupBy({ header: ['k', 'v'], rows }, { group: 'k', value: 'v', how: 'max' })).toHaveLength(2);
    expect(countText('word '.repeat(60_000)).sentences).toBe(0);
    expect(Date.now() - t0).toBeLessThan(3000);
  });
  it('refuses unequal or empty lists', () => {
    expect(() => correlation([1, 2, 3], [1, 2])).toThrow(/same length/);
    expect(() => regression([1], [1])).toThrow(/two points/);
    expect(() => describeNumbers([])).toThrow(/at least one/);
  });
  it('refuses a date that only looks real', () => {
    expect(() => parseDate('0024-02-30')).toThrow();
    expect(() => parseDate('0050-05-05')).not.toThrow();
  });
  it('keeps small values when tidying', () => {
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    expect(tidy(0.0000000123)).toBe(0.0000000123);
  });
});
