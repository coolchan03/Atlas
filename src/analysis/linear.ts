/** Linear programming by the two-phase simplex method, with Bland's rule so it cannot cycle. */
import { num, rows, show } from './input';
import type { Method } from './types';

const EPS = 1e-9;
export interface Constraint { a: number[]; op: '<=' | '>=' | '='; b: number }

function pivot(t: number[][], basis: number[], [row, col]: [number, number]): void {
  const p = t[row][col];
  t[row] = t[row].map((x) => x / p);
  for (let i = 0; i < t.length; i += 1) {
    if (i !== row && Math.abs(t[i][col]) > EPS) { const f = t[i][col]; t[i] = t[i].map((x, j) => x - f * t[row][j]); }
  }
  basis[row] = col;
}

/** Maximises cost·x over the tableau. False when the value can grow without limit. */
function climb(t: number[][], basis: number[], { cost, usable }: { cost: number[]; usable: number }): boolean {
  for (let guard = 0; guard < 5000; guard += 1) {
    const gain = (j: number) => cost[j] - basis.reduce((s, b, i) => s + cost[b] * t[i][j], 0);
    let col = -1;
    for (let j = 0; j < usable; j += 1) if (gain(j) > EPS) { col = j; break; }
    if (col < 0) return true;
    let row = -1;
    let ratio = Infinity;
    for (let i = 0; i < t.length; i += 1) {
      if (t[i][col] <= EPS) continue;
      const r = t[i][t[i].length - 1] / t[i][col];
      if (r < ratio - EPS || (Math.abs(r - ratio) <= EPS && basis[i] < basis[row])) { row = i; ratio = r; }
    }
    if (row < 0) return false;
    pivot(t, basis, [row, col]);
  }
  throw new Error('The problem did not settle. Check the constraints.');
}

/** Best non-negative x for max (or min) objective·x under the constraints. */
export function simplex(objective: number[], constraints: Constraint[], maximise: boolean): { x: number[]; value: number } {
  const n = objective.length;
  const rowsIn = constraints.map((c) => (c.b < 0 ? { a: c.a.map((x) => -x), b: -c.b, op: c.op === '<=' ? '>=' as const : c.op === '>=' ? '<=' as const : '=' as const } : c));
  const slacks = rowsIn.filter((c) => c.op !== '=').length;
  const artificials = rowsIn.filter((c) => c.op !== '<=').length;
  const firstArtificial = n + slacks;
  const width = firstArtificial + artificials;
  let s = n;
  let art = firstArtificial;
  const basis: number[] = [];
  const t = rowsIn.map((c) => {
    const row = new Array<number>(width + 1).fill(0);
    c.a.forEach((x, j) => { row[j] = x; });
    row[width] = c.b;
    if (c.op === '<=') { row[s] = 1; basis.push(s); s += 1; } else {
      if (c.op === '>=') { row[s] = -1; s += 1; }
      row[art] = 1; basis.push(art); art += 1;
    }
    return row;
  });
  const phaseOne = new Array<number>(width).fill(0).map((_, j) => (j >= firstArtificial ? -1 : 0));
  climb(t, basis, { cost: phaseOne, usable: width });
  if (basis.some((b, i) => b >= firstArtificial && t[i][width] > 1e-7)) throw new Error('No solution meets every constraint at once.');
  basis.forEach((b, i) => {
    if (b < firstArtificial) return;
    const col = t[i].findIndex((x, j) => j < firstArtificial && Math.abs(x) > EPS);
    if (col >= 0) pivot(t, basis, [i, col]);
  });
  const cost = new Array<number>(width).fill(0).map((_, j) => (j < n ? (maximise ? objective[j] : -objective[j]) : 0));
  if (!climb(t, basis, { cost, usable: firstArtificial })) throw new Error(`The ${maximise ? 'profit can grow' : 'cost can fall'} without limit. A constraint is missing.`);
  const x = new Array<number>(n).fill(0);
  basis.forEach((b, i) => { if (b < n) x[b] = t[i][width]; });
  return { x, value: objective.reduce((sum, c, j) => sum + c * x[j], 0) };
}

export const linearProgram: Method = {
  id: 'linear', title: 'Linear programming (best mix)', group: 'Operations',
  summary: 'The most profit or least cost within limits on hours, money or stock.',
  fields: [
    { id: 'goal', label: 'Goal', help: 'max or min', example: 'max' },
    { id: 'choices', label: 'Choices and value of one of each', help: 'One per line: name | profit or cost', example: 'Tax returns | 300\nBookkeeping clients | 200', multiline: true },
    { id: 'limits', label: 'Limits', help: 'One per line: name | amount used by one of each choice, in order | <=, >= or = | limit', example: 'Hours | 6, 4 | <= | 160\nReview hours | 2, 1 | <= | 45\nMinimum bookkeeping | 0, 1 | >= | 10', multiline: true },
  ],
  run: (v) => {
    const goal = (v.goal ?? '').trim().toLowerCase();
    if (goal !== 'max' && goal !== 'min') throw new Error('Goal must be max or min.');
    const choices = rows(v, 'choices').map((r, i) => ({ name: r[0], value: num(r[1], `Value on choice line ${i + 1}`) }));
    const limits = rows(v, 'limits').map((r, i) => {
      const [name, use, op, limit] = r;
      if (op !== '<=' && op !== '>=' && op !== '=') throw new Error(`Limit line ${i + 1}: use <=, >= or =.`);
      const a = (use ?? '').split(',').map((x) => num(x, `Use on limit line ${i + 1}`));
      if (a.length !== choices.length) throw new Error(`Limit line ${i + 1} needs ${choices.length} amounts.`);
      return { name, a, op: op as Constraint['op'], b: num(limit, `Limit on line ${i + 1}`) };
    });
    if (choices.length > 50 || limits.length > 50) throw new Error('Use at most 50 choices and 50 limits.');
    const solved = simplex(choices.map((c) => c.value), limits, goal === 'max');
    return {
      headline: `${goal === 'max' ? 'Most' : 'Least'}: ${show(solved.value)} with ${choices.map((c, i) => `${show(solved.x[i])} ${c.name}`).join(', ')}.`,
      tables: [
        { title: 'Best mix', columns: ['Choice', 'Amount', 'Contribution'], rows: choices.map((c, i) => [c.name, show(solved.x[i]), show(c.value * solved.x[i])]) },
        { title: 'Limits', columns: ['Limit', 'Used', 'Allowed', 'Spare'], rows: limits.map((l) => {
          const used = l.a.reduce((s, x, j) => s + x * solved.x[j], 0);
          return [l.name, show(used), `${l.op} ${show(l.b)}`, show(Math.abs(l.b - used))];
        }) },
      ],
      notes: ['Amounts can be fractions. If you can only take whole units, round down and check the limits again.'],
    };
  },
};
