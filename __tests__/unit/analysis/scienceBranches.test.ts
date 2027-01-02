/** Science methods across the branches of science: standard formulas, units, edges and clear errors. */
import { METHODS, analysisTool, exampleValues, runMethod } from '../../../src/analysis';
import { SCIENCE_METHODS } from '../../../src/analysis/science';
import type { Method } from '../../../src/analysis/types';

const method = (id: string): Method => METHODS.find((m) => m.id === id)!;
const row = (id: string, inputs: Record<string, string>, label: string): string => {
  const out = runMethod(id, inputs);
  const found = out.tables.flatMap((t) => t.rows).find((r) => r[0] === label);
  if (!found) throw new Error(`No row ${label} in ${id}. Rows: ${out.tables.flatMap((t) => t.rows).map((r) => r[0]).join(', ')}`);
  return found[1];
};

const NEW_IDS = ['ohms-law', 'kinematics', 'dilution', 'half-life', 'escape-velocity', 'orbital-period', 'population-growth', 'dew-point', 'wind-chill', 'earthquake-energy'];

it('Science methods cover several branches and every branch is tagged', () => {
  const branches = new Set(SCIENCE_METHODS.filter((m) => m.group === 'Science' && m.branch).map((m) => m.branch as string));
  expect([...branches].sort()).toEqual(['Astronomy', 'Biology', 'Chemistry', 'Earth science', 'Meteorology', 'Physics']);
  for (const m of SCIENCE_METHODS) if (m.group === 'Science') expect(m.branch).toBeTruthy();
  for (const id of NEW_IDS) {
    const m = method(id);
    expect(m.group).toBe('Science');
    expect(m.branch).toBeTruthy();
  }
  expect(new Set(SCIENCE_METHODS.map((m) => m.id)).size).toBe(SCIENCE_METHODS.length);
});

it('runs each new science method on its example without NaN or missing values', () => {
  for (const id of NEW_IDS) {
    const out = runMethod(id, exampleValues(method(id)));
    expect(out.headline.length).toBeGreaterThan(10);
    expect(out.tables.length).toBeGreaterThan(0);
    expect(JSON.stringify(out)).not.toMatch(/NaN|undefined|Infinity/);
  }
});

it("Ohm's law works out the missing value, power, and rejects mismatched or impossible values", () => {
  const example = { voltage: '12', current: '2', resistance: '' };
  expect(row('ohms-law', example, 'Resistance (Ω)')).toBe('6');
  expect(row('ohms-law', example, 'Power (W)')).toBe('24');
  expect(runMethod('ohms-law', example).headline).toBe('The resistance is 6 Ω. The power is 24 W.');

  const fromVoltageResistance = { voltage: '12', current: '', resistance: '6' };
  expect(runMethod('ohms-law', fromVoltageResistance).headline).toBe('The current is 2 A. The power is 24 W.');
  const fromCurrentResistance = { voltage: '', current: '2', resistance: '6' };
  expect(runMethod('ohms-law', fromCurrentResistance).headline).toBe('The voltage is 12 V. The power is 24 W.');
  expect(runMethod('ohms-law', { voltage: '12', current: '2', resistance: '6' }).headline).toBe('The three values agree. The power is 24 W.');

  expect(() => runMethod('ohms-law', { voltage: '12', current: '2', resistance: '100' })).toThrow(/do not agree/);
  expect(() => runMethod('ohms-law', { voltage: '12', current: '0', resistance: '' })).toThrow(/Current must not be zero/);
  expect(() => runMethod('ohms-law', { voltage: '12', current: '', resistance: '0' })).toThrow(/Resistance must not be zero/);
  expect(() => runMethod('ohms-law', { voltage: '', current: '2', resistance: '-1' })).toThrow(/cannot be negative/);
  expect(() => runMethod('ohms-law', { voltage: '12', current: '', resistance: '' })).toThrow(/Give any two/);
  expect(() => runMethod('ohms-law', { voltage: 'twelve', current: '2', resistance: '' })).toThrow(/Not a number/);
});

it('kinematics gives speed and distance, treats a blank start speed as rest, and rejects negative time', () => {
  const inputs = { initial: '0', acceleration: '9.81', time: '3' };
  expect(row('kinematics', inputs, 'Final velocity (m/s)')).toBe('29.43');
  expect(row('kinematics', inputs, 'Distance travelled (m)')).toBe('44.145');
  expect(runMethod('kinematics', inputs).headline).toBe('After 3 s the velocity is 29.43 m/s and the distance travelled is 44.145 m.');

  const rest = { initial: '', acceleration: '2', time: '5' };
  expect(row('kinematics', rest, 'Final velocity (m/s)')).toBe('10');
  expect(row('kinematics', rest, 'Distance travelled (m)')).toBe('25');
  expect(() => runMethod('kinematics', { initial: '0', acceleration: '1', time: '-1' })).toThrow(/cannot be negative/);
  expect(() => runMethod('kinematics', { initial: '0', acceleration: 'fast', time: '1' })).toThrow(/Acceleration must be a number/);
});

it('dilution solves C2 or V2 and checks a full set of values', () => {
  const example = { c1: '2', v1: '0.5', c2: '', v2: '2' };
  expect(row('dilution', example, 'C2 (concentration)')).toBe('0.5');
  expect(runMethod('dilution', example).headline).toBe('The final concentration (C2) is 0.5, in the same unit as C1.');

  const volume = { c1: '2', v1: '0.5', c2: '0.25', v2: '' };
  expect(row('dilution', volume, 'V2 (volume)')).toBe('4');
  expect(runMethod('dilution', volume).headline).toBe('The final volume (V2) is 4, in the same unit as V1.');
  expect(runMethod('dilution', { c1: '2', v1: '0.5', c2: '0.5', v2: '2' }).headline).toMatch(/values agree/);

  expect(() => runMethod('dilution', { c1: '2', v1: '0.5', c2: '1', v2: '2' })).toThrow(/do not agree/);
  expect(() => runMethod('dilution', { c1: '2', v1: '0.5', c2: '', v2: '' })).toThrow(/Leave C2 or V2 empty/);
  expect(() => runMethod('dilution', { c1: '0', v1: '0.5', c2: '', v2: '2' })).toThrow(/greater than zero/);
  expect(() => runMethod('dilution', { c1: '2', v1: '0.5', c2: '-1', v2: '' })).toThrow(/greater than zero/);
});

it('half-life shows the remaining amount, half-lives and share', () => {
  const inputs = { amount: '100', halfLife: '8', elapsed: '24' };
  expect(row('half-life', inputs, 'Half-lives elapsed')).toBe('3');
  expect(row('half-life', inputs, 'Amount remaining')).toBe('12.5');
  expect(row('half-life', inputs, 'Share remaining (%)')).toBe('12.5');
  expect(runMethod('half-life', inputs).headline).toBe('After 24 time units (3 half-lives), 12.5 of the starting 100 remains (12.5%).');

  const none = { amount: '50', halfLife: '5', elapsed: '0' };
  expect(row('half-life', none, 'Amount remaining')).toBe('50');
  expect(row('half-life', none, 'Share remaining (%)')).toBe('100');
  expect(() => runMethod('half-life', { amount: '100', halfLife: '0', elapsed: '5' })).toThrow(/greater than zero/);
  expect(() => runMethod('half-life', { amount: '100', halfLife: '5', elapsed: '-1' })).toThrow(/cannot be negative/);
  expect(() => runMethod('half-life', { amount: '-1', halfLife: '5', elapsed: '1' })).toThrow(/cannot be negative/);
});

it('escape velocity uses standard bodies or custom mass and radius, and names bad input', () => {
  const earth = { body: 'earth', mass: '', radius: '' };
  expect(row('escape-velocity', earth, 'Escape velocity (km/s)')).toBe('11.1862');
  expect(runMethod('escape-velocity', earth).headline).toBe('The escape velocity from Earth is 11.1862 km/s.');
  expect(runMethod('escape-velocity', { body: 'moon', mass: '', radius: '' }).headline).toBe('The escape velocity from Moon is 2.3751 km/s.');
  expect(runMethod('escape-velocity', { body: 'sun', mass: '', radius: '' }).headline).toBe('The escape velocity from Sun is 617.684 km/s.');

  const custom = { body: '', mass: '5.9722e24', radius: '6371' };
  expect(runMethod('escape-velocity', custom).headline).toBe('The escape velocity from the body you gave is 11.1862 km/s.');
  expect(() => runMethod('escape-velocity', { body: 'pluto', mass: '', radius: '' })).toThrow(/Unknown body/);
  expect(() => runMethod('escape-velocity', { body: 'earth', mass: '1', radius: '' })).toThrow(/Give both mass and radius/);
  expect(() => runMethod('escape-velocity', { body: '', mass: '', radius: '' })).toThrow(/Name a body/);
  expect(() => runMethod('escape-velocity', { body: '', mass: '-1', radius: '6371' })).toThrow(/greater than zero/);
});

it('orbital period gives seconds, days and speed for a circular orbit', () => {
  const moon = { body: 'earth', distance: '384400' };
  expect(row('orbital-period', moon, 'Orbital period (seconds)')).toBe('2371837.35');
  expect(row('orbital-period', moon, 'Orbital period (days)')).toBe('27.451821');
  expect(row('orbital-period', moon, 'Orbital speed (km/s)')).toBe('1.0183');
  expect(runMethod('orbital-period', moon).headline).toBe('An orbit at 384400 km from the centre of Earth takes 27.45 days.');

  const low = runMethod('orbital-period', { body: 'earth', distance: '6771' });
  expect(low.headline).toContain('92.41 min');
  expect(row('orbital-period', { body: 'earth', distance: '6771' }, 'Orbital speed (km/s)')).toBe('7.6726');
  expect(() => runMethod('orbital-period', { body: 'pluto', distance: '1000' })).toThrow(/Unknown body/);
  expect(() => runMethod('orbital-period', { body: 'earth', distance: '0' })).toThrow(/greater than zero/);
});

it('population growth gives the final size and doubling or halving time', () => {
  const inputs = { initial: '1000', rate: '2', years: '50' };
  expect(row('population-growth', inputs, 'Final population')).toBe('2718.2818');
  expect(row('population-growth', inputs, 'Doubling time (years)')).toBe('34.6574');
  expect(runMethod('population-growth', inputs).headline).toBe('At 2% a year, the population grows to 2718.2818 from 1000 in 50 years.');

  const decline = { initial: '1000', rate: '-10', years: '10' };
  expect(row('population-growth', decline, 'Final population')).toBe('367.8794');
  expect(row('population-growth', decline, 'Halving time (years)')).toBe('6.9315');
  expect(runMethod('population-growth', decline).headline).toMatch(/shrinks/);

  const flat = { initial: '1000', rate: '0', years: '10' };
  expect(row('population-growth', flat, 'Doubling / halving time (years)')).toBe('Never (no growth)');
  expect(runMethod('population-growth', flat).headline).toBe('At 0% a year, the population stays at 1000 in 10 years.');
  expect(() => runMethod('population-growth', { initial: '1000', rate: '-100', years: '1' })).toThrow(/above -100%/);
  expect(() => runMethod('population-growth', { initial: '1000', rate: '2', years: '-1' })).toThrow(/cannot be negative/);
  expect(() => runMethod('population-growth', { initial: '1000', rate: '1000', years: '1000' })).toThrow(/too large/);
});

it('dew point follows the Magnus formula and checks humidity', () => {
  const inputs = { temperature: '25', humidity: '60' };
  expect(row('dew-point', inputs, 'Dew point (°C)')).toBe('16.6931');
  expect(runMethod('dew-point', inputs).headline).toBe('At 25 °C and 60% humidity, the dew point is 16.6931 °C.');
  expect(Number(row('dew-point', { temperature: '20', humidity: '100' }, 'Dew point (°C)'))).toBeCloseTo(20, 2);
  expect(runMethod('dew-point', { temperature: '-60', humidity: '50' }).notes.join(' ')).toMatch(/less accurate/);

  expect(() => runMethod('dew-point', { temperature: '25', humidity: '0' })).toThrow(/above 0 and at most 100/);
  expect(() => runMethod('dew-point', { temperature: '25', humidity: '101' })).toThrow(/above 0 and at most 100/);
  expect(() => runMethod('dew-point', { temperature: 'warm', humidity: '50' })).toThrow(/Air temperature must be a number/);
  expect(() => runMethod('dew-point', { temperature: '25', humidity: 'lots' })).toThrow(/Relative humidity must be a number/);
});

it('wind chill follows the NWS formula, warns above 10 C and refuses calm air', () => {
  const inputs = { temperature: '-5', wind: '20' };
  expect(row('wind-chill', inputs, 'Wind chill (°C)')).toBe('-11.5514');
  expect(runMethod('wind-chill', inputs).headline).toBe('At -5 °C with a 20 km/h wind, it feels like -11.5514 °C.');
  expect(Number(row('wind-chill', { temperature: '0', wind: '10' }, 'Wind chill (°C)'))).toBeCloseTo(-3.3147, 3);
  expect(runMethod('wind-chill', { temperature: '15', wind: '20' }).notes.join(' ')).toMatch(/rough guide/);

  expect(() => runMethod('wind-chill', { temperature: '-5', wind: '4.7' })).toThrow(/at least 4.8 km\/h/);
  expect(() => runMethod('wind-chill', { temperature: '-5', wind: '0' })).toThrow(/at least 4.8 km\/h/);
  expect(() => runMethod('wind-chill', { temperature: '-5', wind: 'windy' })).toThrow(/Wind speed must be a number/);
});

it('earthquake energy uses the Gutenberg-Richter relation and notes extrapolation', () => {
  const six = runMethod('earthquake-energy', { magnitude: '6' });
  expect(row('earthquake-energy', { magnitude: '6' }, 'Energy (J)')).toBe('6.310e+13');
  expect(row('earthquake-energy', { magnitude: '6' }, 'Energy (tonnes of TNT)')).toBe('1.508e+4');
  expect(six.headline).toBe('Magnitude 6 releases about 6.31e+13 J, equal to 15080.24 tonnes of TNT.');

  const nine = runMethod('earthquake-energy', { magnitude: '9' });
  expect(nine.headline).toContain('2.00e+18');
  expect(row('earthquake-energy', { magnitude: '9' }, 'Energy (J)')).toBe('1.995e+18');
  expect(row('earthquake-energy', { magnitude: '9' }, 'Energy (megatons of TNT)')).toBe('4.769e+2');
  expect(runMethod('earthquake-energy', { magnitude: '12' }).notes.join(' ')).toMatch(/extrapolation/);
  expect(() => runMethod('earthquake-energy', { magnitude: 'big' })).toThrow(/Magnitude must be a number/);
  expect(() => runMethod('earthquake-energy', { magnitude: '1000' })).toThrow(/too large/);
});

it('the assistant tool lists branches with each science method', () => {
  const list = analysisTool({});
  expect(list).toContain('escape-velocity: Escape velocity (Science, Astronomy)');
  expect(list).toContain('ew-point: Dew point'.replace('ew', 'dew'));
  const out = analysisTool({ method: 'dew-point', inputs: JSON.stringify({ temperature: '25', humidity: '60' }) });
  expect(out).toContain('## Dew point');
  expect(out).toContain('16.6931');
});
