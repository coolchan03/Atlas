/** Monte Carlo simulation of a formula with uncertain inputs. Seeded, so a run can be repeated. */
import { formula, num, optionalNum, pct, rows, show } from './input';
import { seeded } from './mathDist';
import type { Method } from './types';

type Draw = (random: () => number) => number;

function distribution(kind: string, p: number[], where: string): Draw {
  const need = (n: number) => { if (p.length !== n) throw new Error(`${where}: ${kind} needs ${n} number${n === 1 ? '' : 's'}.`); };
  if (kind === 'fixed') { need(1); return () => p[0]; }
  if (kind === 'uniform') { need(2); if (p[1] < p[0]) throw new Error(`${where}: give low then high.`); return (r) => p[0] + r() * (p[1] - p[0]); }
  if (kind === 'normal') {
    need(2);
    if (p[1] < 0) throw new Error(`${where}: the spread cannot be negative.`);
    return (r) => p[0] + p[1] * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  }
  if (kind === 'triangular') {
    need(3);
    const [low, mode, high] = p;
    if (!(low <= mode && mode <= high && low < high)) throw new Error(`${where}: give low, likely, high in order.`);
    return (r) => {
      const u = r();
      return u < (mode - low) / (high - low) ? low + Math.sqrt(u * (high - low) * (mode - low)) : high - Math.sqrt((1 - u) * (high - low) * (high - mode));
    };
  }
  throw new Error(`${where}: use fixed, uniform, normal or triangular.`);
}

export const simulation: Method = {
  id: 'simulation', title: 'Simulation (Monte Carlo)', group: 'Operations',
  summary: 'Run thousands of possible futures to see the range of profit, time or cash and the chance of falling short.',
  fields: [
    { id: 'formula', label: 'Formula', help: 'Names go in braces.', example: '{clients} * {fee} - {costs}' },
    { id: 'inputs', label: 'Uncertain inputs', help: 'One per line: name | fixed, uniform, normal or triangular | numbers', example: 'clients | triangular | 20, 30, 45\nfee | uniform | 250, 350\ncosts | normal | 6000, 500', multiline: true },
    { id: 'target', label: 'Level to check', help: 'The chance of ending below this.', example: '0', optional: true },
    { id: 'runs', label: 'Runs', help: 'Up to 100000.', example: '10000', optional: true },
  ],
  run: (v) => {
    const f = formula(v.formula);
    const inputs = rows(v, 'inputs').map((r, i) => {
      const where = `Input line ${i + 1}`;
      const numbers = (r[2] ?? '').split(',').filter((x) => x.trim()).map((x) => num(x, where));
      return { name: r[0].toLowerCase(), draw: distribution((r[1] ?? '').toLowerCase(), numbers, where) };
    });
    const missing = f.names.filter((n) => !inputs.some((x) => x.name === n));
    if (missing.length) throw new Error(`Add an input line for: ${missing.join(', ')}.`);
    const runs = Math.trunc(optionalNum(v.runs, 'Runs', 10000));
    if (runs < 100 || runs > 100000) throw new Error('Use between 100 and 100000 runs.');
    const random = seeded(12345);
    const results = Array.from({ length: runs }, () => f.evaluate(Object.fromEntries(inputs.map((x) => [x.name, x.draw(random)])))).sort((a, b) => a - b);
    const average = results.reduce((s, x) => s + x, 0) / runs;
    const sd = Math.sqrt(results.reduce((s, x) => s + (x - average) ** 2, 0) / (runs - 1));
    const at = (q: number) => results[Math.min(runs - 1, Math.floor(q * runs))];
    const target = optionalNum(v.target, 'Level to check', NaN);
    const below = Number.isNaN(target) ? null : results.filter((x) => x < target).length / runs;
    return {
      headline: `Average ${show(average)}; 90% of runs fall between ${show(at(0.05))} and ${show(at(0.95))}.${below === null ? '' : ` Chance of ending below ${show(target)}: ${pct(below)}.`}`,
      tables: [{ title: 'Range of results', columns: ['Point', 'Value'], rows: [['Lowest', show(results[0])], ['5%', show(at(0.05))], ['25%', show(at(0.25))], ['Median', show(at(0.5))], ['75%', show(at(0.75))], ['95%', show(at(0.95))], ['Highest', show(results[runs - 1])], ['Standard deviation', show(sd)]] }],
      notes: ['The answer is only as good as the ranges you gave. Inputs are treated as independent of each other.', `${runs} runs with a fixed seed, so the same inputs give the same answer.`],
    };
  },
};
