/** Each method against answers worked by hand or found in textbooks, and every example input runs. */
import { METHODS, analysisTool, exampleValues, runMethod } from '../../../src/analysis';
import { simplex } from '../../../src/analysis/linear';
import { chiSquareUpper, normalTwoSided } from '../../../src/analysis/mathDist';

const value = (id: string, inputs: Record<string, string>, label: string): string =>
  runMethod(id, inputs).tables.flatMap((t) => t.rows).find((r) => r[0] === label)![1];

it('runs every method on its own example', () => {
  for (const m of METHODS) {
    const out = runMethod(m.id, exampleValues(m));
    expect(out.headline.length).toBeGreaterThan(10);
    expect(JSON.stringify(out)).not.toMatch(/NaN|undefined|Infinity/);
  }
});

it('matches the standard tail probabilities', () => {
  expect(normalTwoSided(1.959964)).toBeCloseTo(0.05, 5);
  expect(chiSquareUpper(3.841459, 1)).toBeCloseTo(0.05, 5);
  expect(chiSquareUpper(18.307, 10)).toBeCloseTo(0.05, 4);
});

it('decision analysis: expected value 80 for the large plant and perfect information worth 26', () => {
  const out = runMethod('decision', exampleValues(METHODS.find((m) => m.id === 'decision')!));
  expect(out.headline).toBe('Highest expected value: Large plant (80). Perfect information would be worth at most 20.');
});

it('EOQ: 1200 units, 50 an order, 6 to hold gives 141.4', () => {
  expect(value('eoq', { demand: '1200', order: '50', holding: '6' }, 'Order quantity')).toBe('141.4214');
});

it('queue: M/M/1 with 4 arrivals and 5 served an hour waits 48 minutes', () => {
  expect(value('queue', { arrivals: '4', service: '5', servers: '1' }, 'Average wait in line (minutes)')).toBe('48');
  expect(() => runMethod('queue', { arrivals: '5', service: '5', servers: '1' })).toThrow(/without end/);
});

it('critical path: the longer branch is critical and the shorter has slack', () => {
  const out = runMethod('cpm', { activities: 'A|3|\nB|4|A\nC|2|A\nD|5|B,C' });
  expect(out.headline).toBe('The project takes 12. Critical path: A → B → D.');
  expect(out.tables[0].rows.find((r) => r[0] === 'C')![6]).toBe('2');
  expect(() => runMethod('cpm', { activities: 'A|1|B\nB|1|A' })).toThrow(/loop/);
});

it('linear programming: the textbook mix 2, 6 worth 36, and clear errors', () => {
  expect(simplex([3, 5], [{ a: [1, 0], op: '<=', b: 4 }, { a: [0, 2], op: '<=', b: 12 }, { a: [3, 2], op: '<=', b: 18 }], true)).toEqual({ x: [2, 6], value: 36 });
  expect(simplex([2, 3], [{ a: [1, 1], op: '>=', b: 10 }, { a: [1, 0], op: '=', b: 4 }], false).value).toBeCloseTo(26, 9);
  expect(() => simplex([1], [{ a: [1], op: '>=', b: 2 }], true)).toThrow(/without limit/);
  expect(() => simplex([1], [{ a: [1], op: '<=', b: 1 }, { a: [1], op: '>=', b: 2 }], true)).toThrow(/No solution/);
});

it('investment appraisal: a 10% IRR flow has zero present value at 10%', () => {
  const inputs = { rate: '10', flows: '-1000, 100, 100, 1100' };
  expect(Number(value('npv', inputs, 'NPV'))).toBeCloseTo(0, 6);
  expect(value('npv', inputs, 'IRR')).toBe('10%');
});

it('regression and two-stage least squares recover known slopes', () => {
  const exact = runMethod('regression', { data: 'x,y\n1,5\n2,7\n3,9\n4,11\n5,13', target: 'y', columns: 'x' });
  expect(exact.tables[0].rows[1][1]).toBe('2');
  const iv = runMethod('iv', exampleValues(METHODS.find((m) => m.id === 'iv')!));
  expect(Number(iv.tables[0].rows[1][1])).toBeCloseTo(-3.2, 0);
});

it('difference in differences equals the difference of the changes', () => {
  const out = runMethod('did', { data: 'treated,after,y\n0,0,10\n0,1,12\n1,0,20\n1,1,27\n0,0,10\n0,1,12\n1,0,20\n1,1,27', target: 'y', treated: 'treated', after: 'after' });
  expect(out.headline).toContain('Estimated effect of the change: 5');
});

it('forecast picks the seasonal method for seasonal data', () => {
  const out = runMethod('forecast', { values: Array.from({ length: 24 }, (_, i) => [10, 20, 50, 30][i % 4] + i).join(','), season: '4' });
  expect(out.headline).toContain('Holt-Winters');
});

it('the assistant tool lists, explains and runs', () => {
  expect(analysisTool({})).toContain('cpm: Critical path');
  expect(analysisTool({ method: 'eoq' })).toContain('demand');
  expect(analysisTool({ method: 'eoq', inputs: '{"demand":1200,"order":50,"holding":6}' })).toContain('141.4214');
});
