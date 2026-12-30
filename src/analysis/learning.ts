/** Clustering (k-means) and classification (logistic regression). */
import { classificationMetrics, fitLogistic, predictLogistic } from '../hypothesis/math';
import { numericColumns, parseDataText, parseNumberCell } from '../statistics/parse';
import type { DataTable } from '../statistics/types';
import { optionalNum, pct, show } from './input';
import { seeded } from './mathDist';
import type { Method, Values } from './types';

export function table(values: Values, id = 'data'): DataTable {
  const parsed = parseDataText(values[id] ?? '');
  if (!parsed.table) throw new Error(parsed.error ?? 'Paste a table with a header row.');
  return parsed.table;
}

export const names = (values: Values, id: string): string[] => (values[id] ?? '').split(',').map((c) => c.trim()).filter(Boolean);

/** The chosen columns as numbers, skipping rows with a blank or text cell. */
export function numbers(data: DataTable, columns: string[]): { x: number[][]; kept: number[] } {
  const at = columns.map((c) => {
    const i = data.columns.indexOf(c);
    if (i < 0) throw new Error(`There is no column called "${c}". The columns are ${data.columns.join(', ')}.`);
    return i;
  });
  const x: number[][] = [];
  const kept: number[] = [];
  data.rows.forEach((row, r) => {
    const cells = at.map((i) => parseNumberCell(row[i]));
    if (cells.every((c) => c !== null)) { x.push(cells as number[]); kept.push(r); }
  });
  return { x, kept };
}

const distance = (a: number[], b: number[]): number => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);

function kmeans(points: number[][], k: number, seed: number): { labels: number[]; inertia: number } {
  const random = seeded(seed);
  const centres = [points[Math.floor(random() * points.length)]];
  while (centres.length < k) {
    const d = points.map((p) => Math.min(...centres.map((c) => distance(p, c))));
    let pick = random() * d.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < d.length - 1 && pick > d[i]) { pick -= d[i]; i += 1; }
    centres.push(points[i]);
  }
  let labels: number[] = [];
  for (let round = 0; round < 100; round += 1) {
    const next = points.map((p) => centres.reduce((best, c, j) => (distance(p, c) < distance(p, centres[best]) ? j : best), 0));
    if (next.every((l, i) => l === labels[i])) break;
    labels = next;
    centres.forEach((_, j) => {
      const members = points.filter((__, i) => labels[i] === j);
      if (members.length) centres[j] = members[0].map((__, c) => members.reduce((s, p) => s + p[c], 0) / members.length);
    });
  }
  return { labels, inertia: points.reduce((s, p, i) => s + distance(p, centres[labels[i]]), 0) };
}

/** Mean silhouette: near 1 means tight, well separated groups. */
function silhouette(points: number[][], labels: number[], k: number): number {
  const scores = points.map((p, i) => {
    const average = Array.from({ length: k }, (_, c) => {
      const others = points.filter((__, j) => j !== i && labels[j] === c);
      return others.length ? others.reduce((s, q) => s + Math.sqrt(distance(p, q)), 0) / others.length : null;
    });
    const own = average[labels[i]];
    const rest = average.filter((a, c): a is number => a !== null && c !== labels[i]);
    if (own === null || !rest.length) return 0;
    const near = Math.min(...rest);
    return (near - own) / Math.max(near, own);
  });
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

export const clustering: Method = {
  id: 'cluster', title: 'Clustering (find groups)', group: 'Statistics',
  summary: 'Group similar clients, products or weeks without deciding the groups in advance.',
  fields: [
    { id: 'data', label: 'Data with a header row', help: 'Comma or tab separated.', example: 'client,revenue,hours\nA,500,4\nB,650,5\nC,4800,30\nD,5200,34\nE,600,4\nF,5100,29\nG,2400,45\nH,2200,50\nI,2600,48', multiline: true },
    { id: 'columns', label: 'Columns to compare', help: 'Blank uses every number column.', example: 'revenue, hours', optional: true },
    { id: 'groups', label: 'Number of groups', help: 'Blank picks the best from 2 to 6.', example: '', optional: true },
  ],
  run: (v) => {
    const data = table(v);
    const columns = names(v, 'columns').length ? names(v, 'columns') : numericColumns(data);
    if (!columns.length) throw new Error('No number columns were found.');
    const { x, kept } = numbers(data, columns);
    if (x.length < 4) throw new Error('At least 4 complete rows are needed.');
    if (x.length > 2000) throw new Error('Clustering handles up to 2000 rows. Sample your data.');
    const centre = columns.map((_, c) => x.reduce((s, r) => s + r[c], 0) / x.length);
    const spread = columns.map((_, c) => Math.sqrt(x.reduce((s, r) => s + (r[c] - centre[c]) ** 2, 0) / x.length) || 1);
    const z = x.map((r) => r.map((value, c) => (value - centre[c]) / spread[c]));
    const best = (k: number) => {
      const run = Array.from({ length: 8 }, (_, s) => kmeans(z, k, s + 1)).reduce((a, b) => (b.inertia < a.inertia ? b : a));
      return { ...run, k, score: silhouette(z, run.labels, k) };
    };
    const chosen = Math.trunc(optionalNum(v.groups, 'Number of groups', 0));
    if (chosen && (chosen < 2 || chosen >= x.length)) throw new Error('Choose at least 2 groups and fewer than the number of rows.');
    const tries = chosen ? [best(chosen)] : Array.from({ length: Math.min(5, x.length - 2) }, (_, i) => best(i + 2));
    const result = tries.reduce((a, b) => (b.score > a.score ? b : a));
    const labelColumn = data.columns.findIndex((c) => !columns.includes(c));
    const profile = Array.from({ length: result.k }, (_, g) => {
      const members = x.filter((_r, i) => result.labels[i] === g);
      return [`Group ${g + 1}`, String(members.length), ...columns.map((_name, c) => show(members.reduce((s, r) => s + r[c], 0) / (members.length || 1)))];
    });
    return {
      headline: `${result.k} groups found. Separation score ${show(result.score)} (${result.score > 0.5 ? 'clear' : result.score > 0.25 ? 'weak' : 'very weak'}).`,
      tables: [
        { title: 'Average of each group', columns: ['Group', 'Rows', ...columns], rows: profile },
        { title: 'Which group each row is in', columns: [labelColumn >= 0 ? data.columns[labelColumn] : 'Row', 'Group'],
          rows: kept.map((r, i) => [labelColumn >= 0 ? data.rows[r][labelColumn] : String(r + 1), `Group ${result.labels[i] + 1}`]) },
      ],
      notes: ['Columns are put on the same scale first, so large numbers do not dominate.', 'Groups describe the data you gave; they do not explain why rows are alike.'],
    };
  },
};

export const classification: Method = {
  id: 'classify', title: 'Classification (predict yes or no)', group: 'Statistics',
  summary: 'Learn from past yes/no outcomes, such as paid late, and score new cases.',
  fields: [
    { id: 'data', label: 'Past cases with a header row', help: 'The outcome column holds 0 or 1.', example: 'invoice,days_to_due,past_late,late\n200,30,0,0\n4000,15,3,1\n350,30,0,0\n5200,10,2,1\n900,30,1,0\n4500,15,4,1\n250,45,0,0\n3800,15,2,1\n700,30,0,0\n4100,10,3,1\n300,30,1,0\n4700,15,1,1', multiline: true },
    { id: 'target', label: 'Outcome column', help: '', example: 'late' },
    { id: 'columns', label: 'Columns to predict from', help: '', example: 'invoice, days_to_due, past_late' },
    { id: 'score', label: 'New cases to score', help: 'One per line: values in the same column order.', example: '3000, 15, 2\n400, 30, 0', multiline: true, optional: true },
  ],
  run: (v) => {
    const data = table(v);
    const columns = names(v, 'columns');
    const target = (v.target ?? '').trim();
    if (!columns.length || columns.includes(target)) throw new Error('Choose columns to predict from, not including the outcome.');
    const { x: all } = numbers(data, [...columns, target]);
    if (all.length < 10) throw new Error('At least 10 complete rows are needed.');
    if (all.some((r) => r[columns.length] !== 0 && r[columns.length] !== 1)) throw new Error('The outcome column must hold only 0 and 1.');
    const x = all.map((r) => r.slice(0, columns.length));
    const y = all.map((r) => r[columns.length]);
    // Every row is scored by a model that never saw it (5 folds).
    const held = x.map((_, i) => {
      const train = x.map((__row, j) => j).filter((j) => j % 5 !== i % 5);
      return predictLogistic(fitLogistic({ x: train.map((j) => x[j]), y: train.map((j) => y[j]) }), [x[i]])[0];
    });
    const metrics = classificationMetrics({ actual: y, probability: held });
    const cell = (actual: number, predicted: number) => String(y.filter((a, i) => a === actual && (held[i] >= 0.5 ? 1 : 0) === predicted).length);
    const baseline = Math.max(metrics.positiveRate, 1 - metrics.positiveRate);
    const model = fitLogistic({ x, y });
    const fresh = (v.score ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
      const cells = l.split(/[,|\t]/).map((c) => parseNumberCell(c.trim()));
      if (cells.length !== columns.length || cells.some((c) => c === null)) throw new Error(`New case ${i + 1} needs ${columns.length} numbers.`);
      return cells as number[];
    });
    return {
      headline: `Right ${pct(metrics.accuracy)} of the time on cases it had not seen. Always guessing the common answer would be right ${pct(baseline)}.`,
      tables: [
        { title: 'Hits and misses', columns: ['', 'Predicted no', 'Predicted yes'], rows: [['Actually no', cell(0, 0), cell(0, 1)], ['Actually yes', cell(1, 0), cell(1, 1)]] },
        { title: 'What pushes toward yes', columns: ['Column', 'Weight'], rows: columns.map((c, i) => [c, show(model.coefficients[i])]) },
        ...(fresh.length ? [{ title: 'New cases', columns: [...columns, 'Chance of yes'], rows: predictLogistic(model, fresh).map((p, i) => [...fresh[i].map(show), pct(p)]) }] : []),
      ],
      notes: ['Weights are on a common scale; a bigger size means a stronger pull, not a cause.',
        ...(metrics.accuracy <= baseline ? ['The model is no better than guessing. Do not use it for decisions.'] : []),
        ...(y.length < 50 ? ['Fewer than 50 cases: treat the scores as rough.'] : [])],
    };
  },
};
