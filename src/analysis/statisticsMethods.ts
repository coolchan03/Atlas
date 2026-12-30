/** A/B testing and chi-square tests. */
import { num, optionalNum, pct, rows, show } from './input';
import { chiSquareUpper, normalQuantile, normalTwoSided } from './mathDist';
import type { Method } from './types';

/** People needed in each group to detect a change from p1 to p2 (two-sided). */
export function sampleSizePerGroup(p1: number, p2: number, { alpha, power }: { alpha: number; power: number }): number {
  const za = normalQuantile(1 - alpha / 2);
  const zb = normalQuantile(power);
  const mid = (p1 + p2) / 2;
  return Math.ceil((za * Math.sqrt(2 * mid * (1 - mid)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2);
}

export const abTest: Method = {
  id: 'abtest', title: 'A/B test', group: 'Statistics',
  summary: 'Did version B really convert better than version A, and how many people does a test need?',
  fields: [
    { id: 'a', label: 'Version A: successes, people', help: 'For example replies, sent.', example: '40, 1000' },
    { id: 'b', label: 'Version B: successes, people', help: '', example: '65, 1000' },
    { id: 'change', label: 'Smallest change worth detecting (percentage points)', help: 'For the sample size.', example: '2', optional: true },
  ],
  run: (v) => {
    const group = (text: string, name: string) => {
      const [x, n] = (text ?? '').split(',');
      const people = num(n, `People in ${name}`, { min: 1 });
      return { x: num(x, `Successes in ${name}`, { min: 0, max: people }), n: people };
    };
    const a = group(v.a, 'version A');
    const b = group(v.b, 'version B');
    const pa = a.x / a.n;
    const pb = b.x / b.n;
    const pooled = (a.x + b.x) / (a.n + b.n);
    const se = Math.sqrt(pooled * (1 - pooled) * (1 / a.n + 1 / b.n));
    const z = se ? (pb - pa) / se : 0;
    const p = se ? normalTwoSided(z) : 1;
    const half = 1.959963985 * Math.sqrt((pa * (1 - pa)) / a.n + (pb * (1 - pb)) / b.n);
    const change = optionalNum(v.change, 'Change', 0) / 100;
    const needed = change > 0 && pa + change < 1 ? sampleSizePerGroup(pa, pa + change, { alpha: 0.05, power: 0.8 }) : null;
    const small = Math.min(a.x, b.x, a.n - a.x, b.n - b.x) < 5;
    return {
      headline: p < 0.05 ? `Version ${pb > pa ? 'B' : 'A'} is better: the difference is unlikely to be chance (p = ${show(p)}).` : `No clear winner yet (p = ${show(p)}). The difference could be chance.`,
      tables: [{ title: 'Result', columns: ['Measure', 'Value'], rows: [
        ['Rate A', pct(pa)], ['Rate B', pct(pb)], ['Difference (B minus A)', pct(pb - pa)], ['95% confidence interval', `${pct(pb - pa - half)} to ${pct(pb - pa + half)}`],
        ['Relative lift', pa ? pct((pb - pa) / pa) : 'not defined'], ['z', show(z)], ['p value (two-sided)', show(p)],
        ...(needed ? [['People needed per group (80% power)', String(needed)]] : []),
      ] }],
      notes: ['Decide the sample size before the test; stopping as soon as it looks significant gives false winners.',
        ...(small ? ['Fewer than 5 successes or failures in a group: the test is not reliable.'] : [])],
    };
  },
};

export const chiSquare: Method = {
  id: 'chisquare', title: 'Chi-square test', group: 'Statistics',
  summary: 'Are two categories related, for example client type and whether they pay late?',
  fields: [
    { id: 'columns', label: 'Column names', help: 'Separated by |', example: 'Paid on time | Paid late' },
    { id: 'counts', label: 'Counts', help: 'One row per line: row name | count | count', example: 'Individuals | 80 | 20\nBusinesses | 45 | 35', multiline: true },
  ],
  run: (v) => {
    const columns = (v.columns ?? '').split('|').map((c) => c.trim()).filter(Boolean);
    if (columns.length < 2) throw new Error('Name at least two columns.');
    const data = rows(v, 'counts', 2).map((r, i) => {
      if (r.length !== columns.length + 1) throw new Error(`Count line ${i + 1} needs ${columns.length} counts.`);
      return { name: r[0], counts: r.slice(1).map((c) => num(c, `A count on line ${i + 1}`, { min: 0 })) };
    });
    const total = data.reduce((s, r) => s + r.counts.reduce((a, b) => a + b, 0), 0);
    const colTotals = columns.map((_, j) => data.reduce((s, r) => s + r.counts[j], 0));
    if (colTotals.some((c) => c === 0) || data.some((r) => r.counts.every((c) => c === 0))) throw new Error('A row or column is all zero. Remove it.');
    let statistic = 0;
    let smallest = Infinity;
    const expected = data.map((r) => {
      const rowTotal = r.counts.reduce((a, b) => a + b, 0);
      return [r.name, ...r.counts.map((c, j) => {
        const e = (rowTotal * colTotals[j]) / total;
        smallest = Math.min(smallest, e);
        statistic += (c - e) ** 2 / e;
        return show(e);
      })];
    });
    const df = (data.length - 1) * (columns.length - 1);
    const p = chiSquareUpper(statistic, df);
    const strength = Math.sqrt(statistic / (total * Math.min(data.length - 1, columns.length - 1)));
    return {
      headline: p < 0.05 ? `The categories are related (p = ${show(p)}).` : `No clear relationship (p = ${show(p)}).`,
      tables: [
        { title: 'Test', columns: ['Measure', 'Value'], rows: [['Chi-square', show(statistic)], ['Degrees of freedom', String(df)], ['p value', show(p)], ["Cramér's V (strength, 0 to 1)", show(strength)]] },
        { title: 'Counts expected if unrelated', columns: ['', ...columns], rows: expected },
      ],
      notes: smallest < 5 ? [`An expected count is ${show(smallest)}. Below 5 the test is not reliable; combine categories.`] : [],
    };
  },
};
