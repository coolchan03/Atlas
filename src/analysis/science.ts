/**
 * Science and everyday maths, as analysis methods: the same code the assistant's science and study-maths tools run, with
 * named boxes to fill in and tables to read, so a person can use them without a model.
 */
import { CONSTANTS, ELEMENTS, constant, findElement, molarMass } from '../study/science';
import { convertUnits, dateMath, describe, fractionOps, geometry, numberOps, sampleSize, solveEquation, tTest, tvm } from '../study/mathTools';
import type { Field, Method, Output, Values } from './types';

const field = (id: string, spec: Omit<Field, 'id'>): Field => ({ id, ...spec });
const pairs = (title: string, row: object): Output['tables'][number] => ({
  title, columns: ['Item', 'Value'],
  rows: Object.entries(row).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v)]),
});
const answer = (headline: string, title: string, row: object): Output => ({ headline, tables: [pairs(title, row)], notes: [] });
const numbers = (text: string): number[] => {
  const out = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  if (!out.length || out.some((n) => !Number.isFinite(n))) throw new Error('Write numbers separated by commas.');
  return out;
};
/** A typed number. "1,200" is twelve hundred; powers of ten such as 1e-3 still work. */
const numeric = (text: string | undefined): number => Number((text ?? '').trim().replace(/,(?=\d{3}\b)/g, ''));
const optional = (text: string | undefined): number | undefined => {
  if (!text?.trim()) return undefined;
  const n = numeric(text);
  if (!Number.isFinite(n)) throw new Error(`Not a number: ${text}`);
  return n;
};
const fixed = (n: number, d = 4): number => Number(n.toFixed(d));

const element: Method = {
  id: 'element', title: 'Periodic table', group: 'Science', summary: 'Tap an element, or type its symbol, name or number.',
  fields: [field('element', { label: 'Element', help: 'A symbol, a name or an atomic number.', example: 'Fe' })],
  run: (v) => {
    const e = findElement(v.element);
    if (!e) throw new Error(`No element matches "${v.element}".`);
    return answer(`${e.name} (${e.symbol}), atomic mass ${e.mass}.`, e.name, {
      'Atomic number': e.number, Symbol: e.symbol, 'Atomic mass (g/mol)': e.mass, Category: e.category, Period: e.period,
      Group: e.group ?? 'f-block',
    });
  },
};

const molar: Method = {
  id: 'molar-mass', title: 'Molar mass and moles', group: 'Science', summary: 'Molar mass of a formula, and grams to moles either way.',
  fields: [
    field('formula', { label: 'Formula', help: 'Brackets and hydrates work, such as Ca(OH)2 or CuSO4.5H2O.', example: 'CuSO4.5H2O' }),
    field('grams', { label: 'Grams', help: 'Fill in to get moles.', example: '25', optional: true }),
    field('moles', { label: 'Moles', help: 'Fill in to get grams.', example: '', optional: true }),
  ],
  run: (v) => {
    const m = molarMass(v.formula);
    const grams = optional(v.grams);
    const moles = optional(v.moles);
    const parts = Object.entries(m.counts).map(([symbol, count]) => {
      const e = ELEMENTS.find((x) => x.symbol === symbol)!;
      return [symbol, String(count), String(e.mass), String(fixed(e.mass * count, 3)), `${fixed((100 * e.mass * count) / m.mass, 2)}%`];
    });
    const extra = grams !== undefined ? ` ${grams} g is ${fixed(grams / m.mass)} mol.` : moles !== undefined ? ` ${moles} mol is ${fixed(moles * m.mass)} g.` : '';
    return { headline: `${v.formula}: ${m.mass} g/mol.${extra}`, tables: [{ title: 'What it is made of', columns: ['Element', 'Atoms', 'Atomic mass', 'Mass', 'Share'], rows: parts }], notes: [] };
  },
};

const ph: Method = {
  id: 'ph', title: 'pH and pOH', group: 'Science', summary: 'From the concentration of a strong acid or base.',
  fields: [
    field('concentration', { label: 'Concentration (mol/L)', help: 'Above zero.', example: '0.01' }),
    field('of', { label: 'Of which ion', help: 'H+ (default) or OH-.', example: 'H+', optional: true }),
  ],
  run: (v) => {
    const c = numeric(v.concentration);
    if (Number.isNaN(c) || c <= 0) throw new Error('Concentration must be a number above zero.');
    const base = (v.of ?? '').trim().toLowerCase().startsWith('oh');
    const value = base ? 14 + Math.log10(c) : -Math.log10(c);
    const kind = value === 7 ? 'neutral' : value < 7 ? 'acidic' : 'basic';
    return { ...answer(`The pH is ${fixed(value, 2)}.`, 'Result', { pH: fixed(value), pOH: fixed(14 - value), Solution: kind }), notes: ['At 25 C, for a strong acid or base that dissociates fully.'] };
  },
};

const constants: Method = {
  id: 'constants', title: 'Physical constants', group: 'Science', summary: 'The common constants with their units.',
  fields: [field('name', { label: 'Constant', help: 'A symbol or name. Leave empty to see them all.', example: 'c', optional: true })],
  run: (v) => {
    const one = v.name?.trim() ? constant(v.name) : undefined;
    if (v.name?.trim() && !one) throw new Error(`No constant matches "${v.name}".`);
    const list = one ? [one] : Object.entries(CONSTANTS).map(([symbol, c]) => ({ symbol, ...c }));
    return {
      headline: one ? `${one.name}: ${one.value} ${one.unit}.` : `${list.length} common physical constants.`,
      tables: [{ title: 'Constants', columns: ['Symbol', 'Name', 'Value', 'Unit'], rows: list.map((c) => [c.symbol, c.name, c.value, c.unit]) }],
      notes: [],
    };
  },
};

const units: Method = {
  id: 'units', title: 'Unit converter', group: 'Maths', summary: 'Length, mass, volume, time, speed and temperature.',
  fields: [
    field('value', { label: 'Amount', help: 'A number.', example: '10' }),
    field('from', { label: 'From', help: 'm, km, cm, mm, mi, ft, in, yd, kg, g, lb, oz, l, ml, gal, qt, cup, s, min, h, day, mph, kph, m/s, c, f or k.', example: 'mi' }),
    field('to', { label: 'To', help: 'A unit of the same kind.', example: 'km' }),
  ],
  run: (v) => {
    const n = numeric(v.value);
    if (!Number.isFinite(n)) throw new Error('Amount must be a number.');
    const out = convertUnits(n, v.from.trim(), v.to.trim());
    return answer(`${n} ${v.from.trim()} is the same as ${out} ${v.to.trim()}.`, 'Result', { From: `${n} ${v.from.trim()}`, To: `${out} ${v.to.trim()}` });
  },
};

const equation: Method = {
  id: 'equation', title: 'Solve an equation', group: 'Maths', summary: 'Linear, quadratic, or two equations in two unknowns.',
  fields: [field('coefficients', { label: 'Coefficients', help: '2 numbers for ax + b = 0, 3 for ax² + bx + c = 0, 6 for a1, b1, c1, a2, b2, c2 (a x + b y = c).', example: '1, -3, 2' })],
  run: (v) => {
    const n = numbers(v.coefficients);
    const input = n.length === 2 ? { type: 'linear', a: n[0], b: n[1] }
      : n.length === 3 ? { type: 'quadratic', a: n[0], b: n[1], c: n[2] }
        : n.length === 6 ? { type: 'system', a1: n[0], b1: n[1], c1: n[2], a2: n[3], b2: n[4], c2: n[5] }
          : null;
    if (!input) throw new Error('Give 2, 3 or 6 numbers.');
    const out = solveEquation(input) as Record<string, unknown>;
    const headline = 'roots' in out ? `x = ${(out.roots as unknown[]).join(' or ')}.` : 'y' in out ? `x = ${out.x}, y = ${out.y}.` : `x = ${out.x}.`;
    return answer(`The solution is ${headline}`, 'Solution', out);
  },
};

const whole: Method = {
  id: 'whole-numbers', title: 'Whole numbers', group: 'Maths', summary: 'Factors, primes, factorial, greatest common divisor and least common multiple.',
  fields: [field('numbers', { label: 'One or two whole numbers', help: 'One for factors, two for the common divisor and multiple.', example: '24, 36' })],
  run: (v) => {
    const [a, b] = numbers(v.numbers);
    if (b !== undefined) {
      const row = { ...(numberOps({ op: 'gcd', a, b }) as object), ...(numberOps({ op: 'lcm', a, b }) as object) };
      return answer(`Results for ${a} and ${b}.`, 'Result', row);
    }
    const row = {
      ...(numberOps({ op: 'is_prime', n: a }) as object),
      ...(a >= 2 ? numberOps({ op: 'prime_factors', n: a }) as object : {}),
      ...(a >= 0 && a <= 170 ? numberOps({ op: 'factorial', n: a }) as object : {}),
    };
    return answer(`Results for ${a}.`, 'Result', row);
  },
};

const percent: Method = {
  id: 'percentages', title: 'Percentages', group: 'Maths', summary: 'The three percentage questions from two numbers.',
  fields: [field('a', { label: 'First number', help: 'Call it A.', example: '20' }), field('b', { label: 'Second number', help: 'Call it B.', example: '80' })],
  run: (v) => {
    const a = numeric(v.a); const b = numeric(v.b);
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('Both must be numbers.');
    return answer(`${a}% of ${b} is ${fixed((a / 100) * b)}.`, 'Result', {
      'A percent of B': fixed((a / 100) * b),
      'A as a percent of B': b === 0 ? undefined : `${fixed((a / b) * 100)}%`,
      'Change from A to B': a === 0 ? undefined : `${fixed(((b - a) / Math.abs(a)) * 100)}%`,
    });
  },
};

const shapes: Method = {
  id: 'geometry', title: 'Shapes', group: 'Maths', summary: 'Area, perimeter and volume.',
  fields: [
    field('shape', { label: 'Shape', help: 'circle, rectangle, triangle, right_triangle, sphere, cylinder or cone.', example: 'cylinder' }),
    field('measures', { label: 'Measurements', help: 'Such as r=3, h=10. Rectangle uses w and h; triangle uses base and height, or a, b, c.', example: 'r=3, h=10' }),
  ],
  run: (v) => {
    const measures = Object.fromEntries([...v.measures.matchAll(/([a-z]+)\s*=\s*(-?[\d.]+)/gi)].map((m) => [m[1].toLowerCase(), Number(m[2])]));
    const out = geometry({ shape: v.shape.trim().toLowerCase(), ...measures }) as object;
    return answer(`Measurements for the ${v.shape.trim().toLowerCase().replace('_', ' ')}.`, 'Result', out);
  },
};

const fractions: Method = {
  id: 'fractions', title: 'Fractions', group: 'Maths', summary: 'Add, subtract, multiply, divide or simplify.',
  fields: [
    field('a', { label: 'First fraction', help: 'Such as 3/4.', example: '3/4' }),
    field('op', { label: 'Operation', help: 'add, subtract, multiply, divide or simplify.', example: 'add' }),
    field('b', { label: 'Second fraction', help: 'Not needed to simplify.', example: '5/6', optional: true }),
  ],
  run: (v) => {
    const out = fractionOps({ op: v.op.trim().toLowerCase(), a: v.a, b: v.b?.trim() ? v.b : undefined }) as { fraction: string; decimal: number };
    return answer(`The answer is ${out.fraction}, or ${out.decimal}.`, 'Result', out);
  },
};

const dates: Method = {
  id: 'dates', title: 'Dates', group: 'Maths', summary: 'Days between two dates, a date some days on, or the weekday.',
  fields: [
    field('from', { label: 'Start date', help: 'YYYY-MM-DD.', example: '2027-01-15' }),
    field('to', { label: 'End date', help: 'For the days between.', example: '2027-04-15', optional: true }),
    field('add', { label: 'Days to add', help: 'For a later date. Use a minus sign to go back.', example: '', optional: true }),
  ],
  run: (v) => {
    const out = dateMath({ from: v.from.trim(), to: v.to?.trim() || undefined, add_days: optional(v.add) }) as Record<string, unknown>;
    const headline = 'days' in out ? `There are ${out.days} days between the two dates.` : 'date' in out ? `That is ${out.date}, a ${out.weekday}.` : `That date is a ${out.weekday}.`;
    return answer(headline, 'Result', out);
  },
};

const money: Method = {
  id: 'time-value', title: 'Loans and savings', group: 'Maths', summary: 'Present value, future value, payment, rate or number of periods.',
  fields: [
    field('pv', { label: 'Present value', help: 'Money received now is positive. Leave exactly one box empty.', example: '10000', optional: true }),
    field('fv', { label: 'Future value', help: '0 for a loan paid off.', example: '0', optional: true }),
    field('pmt', { label: 'Payment each period', help: 'Money paid out is negative.', example: '', optional: true }),
    field('rate', { label: 'Rate each period', help: '0.005 is 0.5% a month.', example: '0.005', optional: true }),
    field('nper', { label: 'Number of periods', help: 'Such as 60 months.', example: '60', optional: true }),
  ],
  run: (v: Values) => {
    const out = tvm({ pv: optional(v.pv), fv: optional(v.fv), pmt: optional(v.pmt), rate: optional(v.rate), nper: optional(v.nper) });
    const [key, value] = Object.entries(out)[0];
    const name = { pv: 'Present value', fv: 'Future value', pmt: 'Payment each period', rate: 'Rate each period', nper: 'Number of periods' }[key]!;
    return { ...answer(`${name}: ${value}.`, 'Result', { [name]: value }), notes: ['Payments are made at the end of each period.'] };
  },
};

const summary: Method = {
  id: 'summary', title: 'Summary of numbers', group: 'Statistics', summary: 'Mean, median, spread and range.',
  fields: [field('values', { label: 'Values', help: 'Separated by commas or new lines.', example: '12, 15, 11, 19, 14, 17', multiline: true })],
  run: (v) => {
    const d = describe(numbers(v.values));
    const row = { count: d.n, total: d.sum, mean: d.mean, median: d.median, min: d.min, max: d.max, 'sample variance': d.sampleVariance, 'sample standard deviation': d.sampleStdev, 'population standard deviation': d.populationStdev };
    return answer(`The mean is ${d.mean} and the median ${d.median}, from ${d.n} values.`, 'Summary', row);
  },
};

const ttest: Method = {
  id: 't-test', title: 't-test', group: 'Statistics', summary: 'Whether a mean differs from a number, or two groups differ.',
  fields: [
    field('first', { label: 'First sample', help: 'Numbers separated by commas.', example: '12, 15, 11, 19, 14, 17', multiline: true }),
    field('second', { label: 'Second sample', help: 'Leave empty to test the first against a fixed mean.', example: '9, 11, 10, 13, 8, 12', multiline: true, optional: true }),
    field('mu', { label: 'Fixed mean', help: 'Used only without a second sample. Default 0.', example: '', optional: true }),
  ],
  run: (v) => {
    const out = tTest(numbers(v.first), v.second?.trim() ? numbers(v.second) : undefined, { mu0: optional(v.mu) ?? 0 });
    return { ...answer(`The test gives t = ${out.t} and p = ${out.p}.`, 'Result', out), notes: ['A small p says the data would be unusual if there were no difference. It does not say how large or important the difference is.'] };
  },
};

const sample: Method = {
  id: 'sample-size', title: 'Sample size', group: 'Statistics', summary: 'How many answers a survey needs for a margin of error.',
  fields: [
    field('margin', { label: 'Margin of error', help: '0.05 is plus or minus 5 points.', example: '0.05' }),
    field('confidence', { label: 'Confidence', help: '0.80, 0.90, 0.95 (default) or 0.99.', example: '0.95', optional: true }),
  ],
  run: (v) => {
    const margin = numeric(v.margin);
    if (!(margin > 0 && margin < 1)) throw new Error('Margin of error is a number between 0 and 1.');
    const n = sampleSize(margin, optional(v.confidence) ?? 0.95);
    return { ...answer(`Ask at least ${n} people.`, 'Result', { 'Sample size': n }), notes: ['Assumes a random sample and the widest case, a 50/50 split.'] };
  },
};

export const SCIENCE_METHODS: readonly Method[] = [element, molar, ph, constants, units, equation, percent, fractions, whole, shapes, dates, money];
export const NUMBER_METHODS: readonly Method[] = [summary, ttest, sample];
