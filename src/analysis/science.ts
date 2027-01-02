/* eslint-disable max-lines -- Science methods with worked examples and notes stay in one file so they are easy to compare. */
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
  id: 'element', title: 'Periodic table', group: 'Science', branch: 'Chemistry', summary: 'Tap an element, or type its symbol, name or number.',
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
  id: 'molar-mass', title: 'Molar mass and moles', group: 'Science', branch: 'Chemistry', summary: 'Molar mass of a formula, and grams to moles either way.',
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
  id: 'ph', title: 'pH and pOH', group: 'Science', branch: 'Chemistry', summary: 'From the concentration of a strong acid or base.',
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
  id: 'constants', title: 'Physical constants', group: 'Science', branch: 'Physics', summary: 'The common constants with their units.',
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

/** Required number that may not be blank and must be finite. */
const needed = (text: string | undefined, label: string): number => {
  const n = numeric(text);
  if (!Number.isFinite(n)) throw new Error(`${label} must be a number.`);
  return n;
};
const positive = (n: number, label: string): number => {
  if (n <= 0) throw new Error(`${label} must be greater than zero.`);
  return n;
};
const nonNegative = (n: number, label: string): number => {
  if (n < 0) throw new Error(`${label} cannot be negative.`);
  return n;
};
const sci = (n: number, digits = 3): string => n.toExponential(digits);

/** Mean mass and radius of well-known bodies (NASA fact sheets), for astronomy and orbital sums. */
const BODIES: Record<string, { name: string; massKg: number; radiusKm: number }> = {
  earth: { name: 'Earth', massKg: 5.9722e24, radiusKm: 6371 },
  moon: { name: 'Moon', massKg: 7.342e22, radiusKm: 1737.4 },
  mars: { name: 'Mars', massKg: 6.4171e23, radiusKm: 3389.5 },
  jupiter: { name: 'Jupiter', massKg: 1.89813e27, radiusKm: 69911 },
  sun: { name: 'Sun', massKg: 1.98847e30, radiusKm: 695700 },
};
const gravity = Number(CONSTANTS.G.value);

function bodyOf(name: string): { name: string; massKg: number; radiusKm: number } {
  const key = name.trim().toLowerCase();
  if (!key) throw new Error('Name a body: earth, moon, mars, jupiter or sun, or give its mass and radius.');
  const body = BODIES[key];
  if (!body) throw new Error(`Unknown body "${name}". Use earth, moon, mars, jupiter or sun, or give mass and radius.`);
  return body;
}

/** Works out the missing value of V = I × R and checks a full set. Throws a plain error for bad input. */
function solveOhms(v: Values): { V: number; I: number; R: number; missing: string } {
  let voltage = optional(v.voltage);
  let current = optional(v.current);
  let resistance = optional(v.resistance);
  const given = [voltage, current, resistance].filter((x) => x !== undefined).length;
  if (given < 2) throw new Error('Give any two of voltage, current and resistance; the third is worked out.');
  if (resistance !== undefined && resistance < 0) throw new Error('Resistance cannot be negative.');
  if (given === 3) {
    const product = (current as number) * (resistance as number);
    const agree = Math.abs((voltage as number) - product) <= 1e-6 * Math.max(1, Math.abs(voltage as number), Math.abs(product));
    if (!agree) throw new Error(`These values do not agree: V = I × R would be ${fixed(product, 4)} V. Leave one field empty to work it out.`);
    return { V: voltage as number, I: current as number, R: resistance as number, missing: '' };
  }
  if (resistance === undefined && voltage !== undefined && current !== undefined) {
    if (current === 0) throw new Error('Current must not be zero to work out resistance.');
    return { V: voltage, I: current, R: voltage / current, missing: 'resistance' };
  }
  if (current === undefined && voltage !== undefined && resistance !== undefined) {
    if (resistance === 0) throw new Error('Resistance must not be zero to work out current.');
    return { V: voltage, I: voltage / resistance, R: resistance, missing: 'current' };
  }
  if (current !== undefined && resistance !== undefined) {
    return { V: current * resistance, I: current, R: resistance, missing: 'voltage' };
  }
  throw new Error('Give any two of voltage, current and resistance; the third is worked out.');
}

const ohmsLaw: Method = {
  id: 'ohms-law', title: 'Ohm\'s law and power', group: 'Science', branch: 'Physics',
  summary: 'Voltage, current, resistance and power from any two of the three values.',
  fields: [
    field('voltage', { label: 'Voltage (V)', help: 'Leave empty when it is the one to work out.', example: '12', optional: true }),
    field('current', { label: 'Current (A)', help: 'Leave empty when it is the one to work out.', example: '2', optional: true }),
    field('resistance', { label: 'Resistance (Ω)', help: 'Leave empty when it is the one to work out.', example: '', optional: true }),
  ],
  run: (v) => {
    const solved = solveOhms(v);
    const power = solved.V * solved.I;
    const detail: Record<string, { unit: string; value: number }> = {
      voltage: { unit: 'V', value: solved.V }, current: { unit: 'A', value: solved.I }, resistance: { unit: 'Ω', value: solved.R },
    };
    const headline = solved.missing
      ? `The ${solved.missing} is ${fixed(detail[solved.missing].value, 4)} ${detail[solved.missing].unit}. The power is ${fixed(power, 4)} W.`
      : `The three values agree. The power is ${fixed(power, 4)} W.`;
    return { ...answer(headline, 'Result', {
      'Voltage (V)': fixed(solved.V, 4), 'Current (A)': fixed(solved.I, 4), 'Resistance (Ω)': fixed(solved.R, 4), 'Power (W)': fixed(power, 4),
    }), notes: ['Uses Ohm\'s law (V = I × R) and power P = V × I for one steady resistor at constant temperature.'] };
  },
};

const kinematics: Method = {
  id: 'kinematics', title: 'Speed and distance (constant acceleration)', group: 'Science', branch: 'Physics',
  summary: 'Final velocity and distance from initial speed, acceleration and time.',
  fields: [
    field('initial', { label: 'Initial velocity (m/s)', help: 'Leave empty when starting from rest.', example: '0', optional: true }),
    field('acceleration', { label: 'Acceleration (m/s²)', help: 'For example 9.81 near the Earth\'s surface, or -9.81 upward.', example: '9.81' }),
    field('time', { label: 'Time (s)', help: 'How long the acceleration acts.', example: '3' }),
  ],
  run: (v) => {
    const u = optional(v.initial) ?? 0;
    const a = needed(v.acceleration, 'Acceleration');
    const t = nonNegative(needed(v.time, 'Time'), 'Time');
    const speed = u + a * t;
    const distance = u * t + 0.5 * a * t * t;
    return { ...answer(`After ${fixed(t, 2)} s the velocity is ${fixed(speed, 4)} m/s and the distance travelled is ${fixed(distance, 4)} m.`, 'Result', {
      'Final velocity (m/s)': fixed(speed, 4), 'Distance travelled (m)': fixed(distance, 4), 'Initial velocity (m/s)': fixed(u, 4),
      'Acceleration (m/s²)': fixed(a, 4), 'Time (s)': fixed(t, 4),
    }), notes: ['Assumes constant acceleration in a straight line, with no air resistance or other forces.', 'Uses v = u + a t and s = u t + ½ a t².'] };
  },
};

const dilution: Method = {
  id: 'dilution', title: 'Dilution (C1 × V1 = C2 × V2)', group: 'Science', branch: 'Chemistry',
  summary: 'Final concentration or final volume when a solution is diluted.',
  fields: [
    field('c1', { label: 'Starting concentration (C1)', help: 'Use the same unit as C2.', example: '2' }),
    field('v1', { label: 'Starting volume (V1)', help: 'Use the same unit as V2, such as mL or L.', example: '0.5' }),
    field('c2', { label: 'Final concentration (C2)', help: 'Leave empty to work it out.', example: '', optional: true }),
    field('v2', { label: 'Final volume (V2)', help: 'Leave empty to work it out.', example: '2', optional: true }),
  ],
  run: (v) => {
    const c1 = positive(needed(v.c1, 'Starting concentration'), 'Starting concentration');
    const v1 = positive(needed(v.v1, 'Starting volume'), 'Starting volume');
    let c2 = optional(v.c2);
    let v2 = optional(v.v2);
    if (c2 === undefined && v2 === undefined) throw new Error('Leave C2 or V2 empty to work it out, or give both to check them.');
    if (c2 !== undefined) positive(c2, 'Final concentration');
    if (v2 !== undefined) positive(v2, 'Final volume');
    const start = c1 * v1;
    if (c2 !== undefined && v2 !== undefined) {
      const end = c2 * v2;
      if (Math.abs(start - end) > 1e-6 * Math.max(1, start, end)) {
        throw new Error(`These values do not agree: C1 × V1 is ${fixed(start, 4)} and C2 × V2 is ${fixed(end, 4)}. Leave one field empty to work it out.`);
      }
      return { ...answer(`The values agree: C1 × V1 and C2 × V2 both equal ${fixed(start, 4)}.`, 'Result', {
        'C1 (concentration)': fixed(c1, 4), 'V1 (volume)': fixed(v1, 4), 'C2 (concentration)': fixed(c2, 4), 'V2 (volume)': fixed(v2, 4),
      }), notes: ['Uses C1 × V1 = C2 × V2. Keep both concentrations in the same unit and both volumes in the same unit.', 'Assumes the volumes add up and nothing reacts.'] };
    }
    let headline: string;
    if (c2 === undefined) { c2 = start / (v2 as number); headline = `The final concentration (C2) is ${fixed(c2, 4)}, in the same unit as C1.`; }
    else { v2 = start / c2; headline = `The final volume (V2) is ${fixed(v2, 4)}, in the same unit as V1.`; }
    const finalC2 = c2 as number;
    const finalV2 = v2 as number;
    return { ...answer(headline, 'Result', {
      'C1 (concentration)': fixed(c1, 4), 'V1 (volume)': fixed(v1, 4), 'C2 (concentration)': fixed(finalC2, 4), 'V2 (volume)': fixed(finalV2, 4),
    }), notes: ['Uses C1 × V1 = C2 × V2. Keep both concentrations in the same unit and both volumes in the same unit.', 'Assumes the volumes add up and nothing reacts.'] };
  },
};

const halfLife: Method = {
  id: 'half-life', title: 'Half-life', group: 'Science', branch: 'Physics',
  summary: 'How much of a substance remains after a number of half-lives.',
  fields: [
    field('amount', { label: 'Starting amount', help: 'Any unit, such as mg or counts.', example: '100' }),
    field('halfLife', { label: 'Half-life', help: 'Time for half of it to decay. Use the same time unit as the elapsed time.', example: '8' }),
    field('elapsed', { label: 'Elapsed time', help: 'Time passed, in the same unit as the half-life.', example: '24' }),
  ],
  run: (v) => {
    const amount = nonNegative(needed(v.amount, 'Starting amount'), 'Starting amount');
    const half = positive(needed(v.halfLife, 'Half-life'), 'Half-life');
    const elapsed = nonNegative(needed(v.elapsed, 'Elapsed time'), 'Elapsed time');
    const count = elapsed / half;
    const remaining = amount * Math.pow(0.5, count);
    const share = 100 * Math.pow(0.5, count);
    return { ...answer(`After ${fixed(elapsed, 4)} time units (${fixed(count, 4)} half-lives), ${fixed(remaining, 6)} of the starting ${fixed(amount, 4)} remains (${fixed(share, 4)}%).`, 'Result', {
      'Half-lives elapsed': fixed(count, 4), 'Amount remaining': fixed(remaining, 6), 'Share remaining (%)': fixed(share, 4),
      'Starting amount': fixed(amount, 4), 'Half-life': fixed(half, 4), 'Elapsed time': fixed(elapsed, 4),
    }), notes: ['Uses amount = start × (½)^(time ÷ half-life).', 'Radioactive decay is random per atom; this is the expected amount. Assumes no new material is added.'] };
  },
};

const escapeVelocity: Method = {
  id: 'escape-velocity', title: 'Escape velocity', group: 'Science', branch: 'Astronomy',
  summary: 'Speed needed to leave the gravity of a planet, moon or star.',
  fields: [
    field('body', { label: 'Body', help: 'earth, moon, mars, jupiter or sun. Leave empty when you give mass and radius.', example: 'earth', optional: true }),
    field('mass', { label: 'Mass (kg)', help: 'Only for another body; give radius too.', example: '', optional: true }),
    field('radius', { label: 'Mean radius (km)', help: 'Only for another body; give mass too.', example: '', optional: true }),
  ],
  run: (v) => {
    const mass = optional(v.mass);
    const radius = optional(v.radius);
    const hasMass = mass !== undefined;
    const hasRadius = radius !== undefined;
    if (hasMass !== hasRadius) throw new Error('Give both mass and radius for another body, or leave both empty and name earth, moon, mars, jupiter or sun.');
    const custom = hasMass && hasRadius;
    const known = custom ? null : bodyOf(v.body ?? '');
    const massKg = custom ? positive(mass as number, 'Mass') : (known as { massKg: number }).massKg;
    const radiusKm = custom ? positive(radius as number, 'Mean radius') : (known as { radiusKm: number }).radiusKm;
    const speed = Math.sqrt((2 * gravity * massKg) / (radiusKm * 1000));
    if (!Number.isFinite(speed)) throw new Error('These mass and radius values give no usable speed. Check them.');
    const where = custom ? 'the body you gave' : (known as { name: string }).name;
    return { ...answer(`The escape velocity from ${where} is ${fixed(speed / 1000, 4)} km/s.`, 'Result', {
      'Escape velocity (km/s)': fixed(speed / 1000, 4), 'Escape velocity (m/s)': fixed(speed, 2), 'Mass (kg)': sci(massKg, 3), 'Mean radius (km)': fixed(radiusKm, 2),
    }), notes: ['Surface value using the mean radius; it ignores air resistance and the rotation of the body.', 'Uses v = √(2GM ÷ R) with G = 6.6743e-11 m³ kg⁻¹ s⁻².'] };
  },
};

const orbitalPeriod: Method = {
  id: 'orbital-period', title: 'Orbital period', group: 'Science', branch: 'Astronomy',
  summary: 'How long a circular orbit takes and how fast it moves.',
  fields: [
    field('body', { label: 'Central body', help: 'earth, moon, mars, jupiter or sun: the body being orbited.', example: 'earth' }),
    field('distance', { label: 'Distance from the centre (km)', help: 'Not the height above the surface: add the body radius to a height.', example: '384400' }),
  ],
  run: (v) => {
    const central = bodyOf(v.body ?? '');
    const distance = positive(needed(v.distance, 'Distance'), 'Distance');
    const r = distance * 1000;
    const period = 2 * Math.PI * Math.sqrt((r * r * r) / (gravity * central.massKg));
    const speed = Math.sqrt((gravity * central.massKg) / r);
    const nice = period < 120 ? `${fixed(period, 2)} s` : period < 7200 ? `${fixed(period / 60, 2)} min` : period < 172800 ? `${fixed(period / 3600, 2)} h` : `${fixed(period / 86400, 2)} days`;
    return { ...answer(`An orbit at ${fixed(distance, 2)} km from the centre of ${central.name} takes ${nice}.`, 'Result', {
      'Orbital period (seconds)': fixed(period, 2), 'Orbital period (days)': fixed(period / 86400, 6), 'Orbital speed (km/s)': fixed(speed / 1000, 4), 'Central body': central.name,
    }), notes: ['Assumes a circular orbit and a satellite much lighter than the central body.', 'Uses T = 2π√(r³ ÷ GM) and v = √(GM ÷ r), with G = 6.6743e-11 m³ kg⁻¹ s⁻².'] };
  },
};

const populationGrowth: Method = {
  id: 'population-growth', title: 'Population growth', group: 'Science', branch: 'Biology',
  summary: 'Exponential growth or decline and the doubling time from a yearly rate.',
  fields: [
    field('initial', { label: 'Starting population', help: 'Any unit, such as people, bacteria or rabbits.', example: '1000' }),
    field('rate', { label: 'Growth rate (% per year)', help: 'A positive rate grows and a negative rate shrinks.', example: '2' }),
    field('years', { label: 'Years', help: 'Time over which the growth continues.', example: '50' }),
  ],
  run: (v) => {
    const initial = nonNegative(needed(v.initial, 'Starting population'), 'Starting population');
    const rate = needed(v.rate, 'Growth rate');
    if (rate <= -100) throw new Error('The growth rate must be above -100% a year.');
    const years = nonNegative(needed(v.years, 'Years'), 'Years');
    const r = rate / 100;
    const factor = Math.exp(r * years);
    const final = initial * factor;
    if (!Number.isFinite(final)) throw new Error('Those numbers give a result too large to show. Try fewer years or a smaller rate.');
    const doubling = r !== 0 ? Math.log(2) / Math.abs(r) : null;
    const direction = rate > 0 ? `grows to ${fixed(final, 4)} from ${fixed(initial, 4)}` : rate < 0 ? `shrinks to ${fixed(final, 4)} from ${fixed(initial, 4)}` : `stays at ${fixed(initial, 4)}`;
    const timeRow = doubling === null ? 'Never (no growth)' : fixed(doubling, 4);
    const growth = rate > 0 ? 'Doubling time (years)' : rate < 0 ? 'Halving time (years)' : 'Doubling / halving time (years)';
    return { ...answer(`At ${fixed(rate, 4)}% a year, the population ${direction} in ${fixed(years, 2)} years.`, 'Result', {
      'Final population': fixed(final, 4), 'Change (%)': fixed((factor - 1) * 100, 4), 'Growth factor': fixed(factor, 6), [growth]: timeRow,
    }), notes: ['Uses continuous exponential growth: N = N0 × e^(r t), where r is the yearly rate as a decimal.', 'Assumes a constant rate and unlimited resources; real populations slow down or crash.'] };
  },
};

const dewPoint: Method = {
  id: 'dew-point', title: 'Dew point', group: 'Science', branch: 'Meteorology',
  summary: 'The temperature at which air becomes saturated, from temperature and humidity.',
  fields: [
    field('temperature', { label: 'Air temperature (°C)', help: 'In degrees Celsius.', example: '25' }),
    field('humidity', { label: 'Relative humidity (%)', help: 'From 1 to 100.', example: '60' }),
  ],
  run: (v) => {
    const temp = needed(v.temperature, 'Air temperature');
    const rh = needed(v.humidity, 'Relative humidity');
    if (!(rh > 0 && rh <= 100)) throw new Error('Relative humidity must be above 0 and at most 100%.');
    const a = 17.62, b = 243.12;
    const gamma = Math.log(rh / 100) + (a * temp) / (b + temp);
    const dew = (b * gamma) / (a - gamma);
    if (!Number.isFinite(dew)) throw new Error('These temperature and humidity values give no usable dew point. Check them.');
    const notes = ['Uses the Magnus-Tetens approximation (about ±0.4 °C). Dew point is the temperature where the air would be saturated at the same moisture.'];
    if (temp < -45 || temp > 60) notes.push('Outside -45 to 60 °C this approximation is less accurate.');
    return { ...answer(`At ${fixed(temp, 2)} °C and ${fixed(rh, 1)}% humidity, the dew point is ${fixed(dew, 4)} °C.`, 'Result', {
      'Dew point (°C)': fixed(dew, 4), 'Air temperature (°C)': fixed(temp, 2), 'Relative humidity (%)': fixed(rh, 1),
    }), notes };
  },
};

const windChill: Method = {
  id: 'wind-chill', title: 'Wind chill', group: 'Science', branch: 'Meteorology',
  summary: 'How cold the air feels with wind, from temperature and wind speed.',
  fields: [
    field('temperature', { label: 'Air temperature (°C)', help: 'In degrees Celsius.', example: '-5' }),
    field('wind', { label: 'Wind speed (km/h)', help: 'At least 4.8 km/h.', example: '20' }),
  ],
  run: (v) => {
    const temp = needed(v.temperature, 'Air temperature');
    const wind = needed(v.wind, 'Wind speed');
    if (wind < 4.8) throw new Error('Wind chill is only defined at wind speeds of at least 4.8 km/h. When the air is calm, the air temperature is the best guide.');
    const s = Math.pow(wind, 0.16);
    const felt = 13.12 + 0.6215 * temp - 11.37 * s + 0.3965 * temp * s;
    const notes = ['Uses the Environment Canada / US NWS wind-chill formula for Celsius and km/h; it estimates how cold exposed skin feels.', 'Defined for temperatures at or below 10 °C and wind at least 4.8 km/h. It does not include sunshine.'];
    if (temp > 10) notes.push('Above 10 °C the wind-chill formula is only a rough guide.');
    return { ...answer(`At ${fixed(temp, 2)} °C with a ${fixed(wind, 1)} km/h wind, it feels like ${fixed(felt, 4)} °C.`, 'Result', {
      'Wind chill (°C)': fixed(felt, 4), 'Air temperature (°C)': fixed(temp, 2), 'Wind speed (km/h)': fixed(wind, 2),
    }), notes };
  },
};

const earthquakeEnergy: Method = {
  id: 'earthquake-energy', title: 'Earthquake energy', group: 'Science', branch: 'Earth science',
  summary: 'Energy released by an earthquake from its magnitude, in joules and TNT.',
  fields: [
    field('magnitude', { label: 'Magnitude', help: 'Moment magnitude, such as 6.0.', example: '6' }),
  ],
  run: (v) => {
    const magnitude = needed(v.magnitude, 'Magnitude');
    const energy = Math.pow(10, 4.8 + 1.5 * magnitude);
    if (!Number.isFinite(energy) || energy <= 0) throw new Error('That magnitude gives a value too large to show. Check it.');
    const tonnes = energy / 4.184e9;
    const friendly = (n: number): string => (n >= 1e6 ? sci(n, 2) : String(fixed(n, 2)));
    const notes = ['Uses the Gutenberg–Richter energy relation log10 E = 4.8 + 1.5 M, with 1 tonne of TNT = 4.184e9 J.', 'An estimate only: each unit of magnitude is about 31.6 times more energy.'];
    if (magnitude < 0 || magnitude > 10) notes.push('The relation is fitted to real earthquakes; this magnitude is an extrapolation.');
    return { ...answer(`Magnitude ${fixed(magnitude, 2)} releases about ${sci(energy, 2)} J, equal to ${friendly(tonnes)} tonnes of TNT.`, 'Result', {
      'Energy (J)': sci(energy, 3), 'Energy (tonnes of TNT)': sci(tonnes, 3), 'Energy (megatons of TNT)': sci(tonnes / 1e6, 3), 'Magnitude': fixed(magnitude, 2),
    }), notes };
  },
};

export const SCIENCE_METHODS: readonly Method[] = [
  element, molar, ph, constants, ohmsLaw, kinematics, dilution, halfLife, escapeVelocity, orbitalPeriod, populationGrowth, dewPoint, windChill, earthquakeEnergy,
  units, equation, percent, fractions, whole, shapes, dates, money,
];
export const NUMBER_METHODS: readonly Method[] = [summary, ttest, sample];
