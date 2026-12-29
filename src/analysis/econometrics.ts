/** Regression, difference-in-differences and two-stage least squares, on the shared QR regression core. */
import { fitCore, type CoreFit } from '../statistics/core';
import { names, numbers, table } from './learning';
import { show } from './input';
import { invertMatrix } from './matrixInverse';
import type { Method, Table } from './types';

const coefficientTable = (fit: CoreFit, title: string): Table => ({
  title, columns: ['Term', 'Estimate', 'Std error', '95% low', '95% high', 'p value'],
  rows: fit.coefficients.map((c) => [c.name, show(c.estimate), c.stdError === null ? '' : show(c.stdError), c.ciLower === null ? '' : show(c.ciLower), c.ciUpper === null ? '' : show(c.ciUpper), c.pValue === null ? '' : show(c.pValue)]),
});

const SALES = 'month,ads,price,sales\n1,10,20,120\n2,12,20,132\n3,9,21,108\n4,15,19,160\n5,14,20,148\n6,18,19,181\n7,11,22,111\n8,16,21,155\n9,20,19,196\n10,13,20,141\n11,17,18,182\n12,19,20,184';

export const regression: Method = {
  id: 'regression', title: 'Regression', group: 'Econometrics',
  summary: 'How much each factor moves an outcome, with errors that allow for uneven spread.',
  fields: [
    { id: 'data', label: 'Data with a header row', help: 'Comma or tab separated.', example: SALES, multiline: true },
    { id: 'target', label: 'Outcome column', help: '', example: 'sales' },
    { id: 'columns', label: 'Explaining columns', help: '', example: 'ads, price' },
  ],
  run: (v) => {
    const columns = names(v, 'columns');
    const { x } = numbers(table(v), [...columns, (v.target ?? '').trim()]);
    const fit = fitCore(x.map((r) => r[columns.length]), x.map((r) => r.slice(0, columns.length)), { names: columns, includeIntercept: true, confidence: 0.95, robust: true });
    const e = fit.residuals;
    const dw = e.slice(1).reduce((s, value, i) => s + (value - e[i]) ** 2, 0) / (e.reduce((s, value) => s + value * value, 0) || 1);
    return {
      headline: `The model explains ${show(fit.rSquared * 100)}% of the variation in ${v.target.trim()}.`,
      tables: [coefficientTable(fit, 'Coefficients (robust errors)'), { title: 'Fit', columns: ['Measure', 'Value'], rows: [['Rows', String(fit.n)], ['R squared', show(fit.rSquared)], ['Adjusted R squared', show(fit.adjustedRSquared)], ['Typical error', show(fit.rmse)], ['Durbin-Watson', show(dw)]] }],
      notes: ['A coefficient is the change in the outcome for one more unit, holding the other columns still. It is not proof of cause.',
        'Durbin-Watson matters for data in time order: far below 2 or above 2 means errors follow each other. Use Statistics for charts and diagnostics.', ...fit.warnings],
    };
  },
};

export const diffInDiff: Method = {
  id: 'did', title: 'Difference in differences', group: 'Econometrics',
  summary: 'Estimate the effect of a change by comparing who got it with who did not, before and after.',
  fields: [
    { id: 'data', label: 'Data with a header row', help: 'treated and after hold 0 or 1.', example: 'treated,after,sales\n0,0,100\n0,0,104\n0,0,98\n0,1,108\n0,1,111\n0,1,105\n1,0,120\n1,0,123\n1,0,117\n1,1,145\n1,1,150\n1,1,142', multiline: true },
    { id: 'target', label: 'Outcome column', help: '', example: 'sales' },
    { id: 'treated', label: 'Column: got the change', help: '', example: 'treated' },
    { id: 'after', label: 'Column: after the change', help: '', example: 'after' },
  ],
  run: (v) => {
    const { x } = numbers(table(v), [(v.treated ?? '').trim(), (v.after ?? '').trim(), (v.target ?? '').trim()]);
    if (x.some((r) => ![0, 1].includes(r[0]) || ![0, 1].includes(r[1]))) throw new Error('The treated and after columns must hold only 0 and 1.');
    const cell = (t: number, a: number): number => {
      const values = x.filter((r) => r[0] === t && r[1] === a).map((r) => r[2]);
      if (!values.length) throw new Error('Rows are needed for both groups, both before and after.');
      return values.reduce((s, value) => s + value, 0) / values.length;
    };
    const means = [['Did not get the change', cell(0, 0), cell(0, 1)], ['Got the change', cell(1, 0), cell(1, 1)]] as const;
    const fit = fitCore(x.map((r) => r[2]), x.map((r) => [r[0], r[1], r[0] * r[1]]), { names: ['treated', 'after', 'effect of the change'], includeIntercept: true, confidence: 0.95, robust: true });
    const effect = fit.coefficients[3];
    return {
      headline: `Estimated effect of the change: ${show(effect.estimate)}${effect.pValue === null ? '' : ` (p = ${show(effect.pValue)})`}.`,
      tables: [{ title: 'Average outcome', columns: ['Group', 'Before', 'After', 'Change'], rows: means.map(([g, b, a]) => [g, show(b), show(a), show(a - b)]) }, coefficientTable(fit, 'Regression')],
      notes: ['Valid only if both groups would have moved in parallel without the change. Check that with earlier periods.'],
    };
  },
};

export const twoStage: Method = {
  id: 'iv', title: 'Instrumental variables (2SLS)', group: 'Econometrics',
  summary: 'Estimate an effect when the factor is tangled with the outcome, using an outside instrument.',
  fields: [
    { id: 'data', label: 'Data with a header row', help: '', example: 'cost_shock,price,quantity\n1,11,88\n2,12,85\n3,14,79\n4,15,77\n5,16,71\n6,18,66\n7,19,64\n8,20,58\n9,22,53\n10,23,52', multiline: true },
    { id: 'target', label: 'Outcome column', help: '', example: 'quantity' },
    { id: 'factor', label: 'Tangled factor', help: '', example: 'price' },
    { id: 'instrument', label: 'Instrument columns', help: 'They move the factor but affect the outcome only through it.', example: 'cost_shock' },
    { id: 'controls', label: 'Other columns', help: '', example: '', optional: true },
  ],
  run: (v) => {
    const instruments = names(v, 'instrument');
    const controls = names(v, 'controls');
    if (!instruments.length) throw new Error('Name at least one instrument.');
    const factor = (v.factor ?? '').trim();
    const { x: all } = numbers(table(v), [(v.target ?? '').trim(), factor, ...instruments, ...controls]);
    const y = all.map((r) => r[0]);
    const d = all.map((r) => r[1]);
    const z = all.map((r) => r.slice(2, 2 + instruments.length));
    const c = all.map((r) => r.slice(2 + instruments.length));
    const options = { includeIntercept: true, confidence: 0.95, robust: false };
    const first = fitCore(d, z.map((r, i) => [...r, ...c[i]]), { ...options, names: [...instruments, ...controls] });
    const restricted = controls.length ? fitCore(d, c, { ...options, names: controls }).residuals : d.map((value) => value - d.reduce((s, w) => s + w, 0) / d.length);
    const sse = (e: number[]) => e.reduce((s, value) => s + value * value, 0);
    const f = sse(first.residuals) > 0 ? ((sse(restricted) - sse(first.residuals)) / instruments.length) / (sse(first.residuals) / first.df) : Infinity;
    // Second stage uses the fitted factor; errors use the real factor.
    const hat = d.map((_, i) => [1, first.fitted[i], ...c[i]]);
    const second = fitCore(y, hat.map((r) => r.slice(1)), { ...options, names: [factor, ...controls] });
    const real = d.map((value, i) => [1, value, ...c[i]]);
    const residuals = y.map((value, i) => value - real[i].reduce((s, w, j) => s + w * second.beta[j], 0));
    const k = hat[0].length;
    const inverse = invertMatrix(Array.from({ length: k }, (_, a) => Array.from({ length: k }, (__, b) => hat.reduce((s, r) => s + r[a] * r[b], 0))));
    const variance = sse(residuals) / (y.length - k);
    const labels = ['(intercept)', factor, ...controls];
    const naive = fitCore(y, d.map((value, i) => [value, ...c[i]]), { ...options, names: [factor, ...controls] });
    return {
      headline: `One more unit of ${factor} changes ${v.target.trim()} by ${show(second.beta[1])} (ordinary regression says ${show(naive.beta[1])}).`,
      tables: [
        { title: 'Two-stage estimates', columns: ['Term', 'Estimate', 'Std error', 't'], rows: labels.map((label, j) => {
          const se = Math.sqrt(Math.max(0, variance * inverse[j][j]));
          return [label, show(second.beta[j]), show(se), se ? show(second.beta[j] / se) : ''];
        }) },
        { title: 'Instrument strength', columns: ['Measure', 'Value'], rows: [['First-stage F', show(f)], ['First-stage R squared', show(first.rSquared)]] },
      ],
      notes: [f < 10 ? 'The instrument is weak (F below 10). Do not rely on this estimate.' : 'The instrument is strong enough (F at least 10).',
        'The result depends on the instrument affecting the outcome only through the factor. No test can prove that.'],
    };
  },
};
