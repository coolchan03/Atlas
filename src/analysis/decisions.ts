/** Sensitivity analysis, decision analysis, the Delphi method and cash flow appraisal. */
import { formula, lines, num, optionalNum, pct, rows, series, show } from './input';
import type { Method } from './types';

export const sensitivity: Method = {
  id: 'sensitivity', title: 'Sensitivity analysis', group: 'Decisions',
  summary: 'Move each input from low to high and see which ones change the answer most (tornado table).',
  fields: [
    { id: 'formula', label: 'Formula', help: 'Names go in braces.', example: '{units} * ({price} - {cost}) - {fixed}' },
    { id: 'inputs', label: 'Inputs', help: 'One per line: name | low | base | high', example: 'units | 800 | 1000 | 1200\nprice | 18 | 20 | 22\ncost | 10 | 12 | 14\nfixed | 4000 | 5000 | 6000', multiline: true },
  ],
  run: (v) => {
    const f = formula(v.formula);
    const inputs = rows(v, 'inputs').map((r, i) => {
      if (r.length !== 4) throw new Error(`Input line ${i + 1}: use name | low | base | high.`);
      return { name: r[0].toLowerCase(), low: num(r[1], `Low on line ${i + 1}`), base: num(r[2], `Base on line ${i + 1}`), high: num(r[3], `High on line ${i + 1}`) };
    });
    const base = Object.fromEntries(inputs.map((x) => [x.name, x.base]));
    const missing = f.names.filter((n) => !(n in base));
    if (missing.length) throw new Error(`Add an input line for: ${missing.join(', ')}.`);
    const result = f.evaluate(base);
    const swings = inputs.map((x) => {
      const atLow = f.evaluate({ ...base, [x.name]: x.low });
      const atHigh = f.evaluate({ ...base, [x.name]: x.high });
      return { ...x, atLow, atHigh, swing: Math.abs(atHigh - atLow) };
    }).sort((a, b) => b.swing - a.swing);
    const total = swings.reduce((s, x) => s + x.swing ** 2, 0);
    const flips = swings.filter((x) => Math.sign(x.atLow) !== Math.sign(result) || Math.sign(x.atHigh) !== Math.sign(result));
    return {
      headline: `Base case ${show(result)}. The answer depends most on ${swings[0].name} (swing ${show(swings[0].swing)}).`,
      tables: [{ title: 'Tornado', columns: ['Input', 'Low to high', 'Result at low', 'Result at high', 'Swing', 'Share of variation'],
        rows: swings.map((x) => [x.name, `${show(x.low)} to ${show(x.high)}`, show(x.atLow), show(x.atHigh), show(x.swing), total ? pct(x.swing ** 2 / total) : '0%']) }],
      notes: ['Each input is moved alone; inputs that move together can change the answer by more.',
        ...(flips.length ? [`The sign of the result changes within the range of: ${flips.map((x) => x.name).join(', ')}.`] : [])],
    };
  },
};

export const decisionAnalysis: Method = {
  id: 'decision', title: 'Decision analysis', group: 'Decisions',
  summary: 'Payoff table: expected value, value of perfect information, maximin, maximax, Hurwicz and minimax regret.',
  fields: [
    { id: 'states', label: 'States and probabilities', help: 'One per line: state | probability (0 to 1). Probabilities must add to 1.', example: 'Strong demand | 0.3\nAverage demand | 0.5\nWeak demand | 0.2', multiline: true },
    { id: 'options', label: 'Options and payoffs', help: 'One per line: option | payoff in each state, in the same order', example: 'Large plant | 200 | 80 | -100\nSmall plant | 100 | 60 | -20\nDo nothing | 0 | 0 | 0', multiline: true },
    { id: 'optimism', label: 'Optimism (0 to 1)', help: 'Used by the Hurwicz rule.', example: '0.5', optional: true },
  ],
  run: (v) => {
    const states = rows(v, 'states', 2).map((r, i) => ({ name: r[0], p: num(r[1], `Probability on line ${i + 1}`, { min: 0, max: 1 }) }));
    const sum = states.reduce((s, x) => s + x.p, 0);
    if (Math.abs(sum - 1) > 0.001) throw new Error(`Probabilities add to ${show(sum)}; they must add to 1.`);
    const options = rows(v, 'options', 2).map((r, i) => {
      if (r.length !== states.length + 1) throw new Error(`Option line ${i + 1} needs ${states.length} payoffs.`);
      return { name: r[0], payoffs: r.slice(1).map((c, j) => num(c, `Payoff ${j + 1} on option line ${i + 1}`)) };
    });
    const alpha = optionalNum(v.optimism, 'Optimism', 0.5);
    if (alpha < 0 || alpha > 1) throw new Error('Optimism must be between 0 and 1.');
    const best = states.map((_, j) => Math.max(...options.map((o) => o.payoffs[j])));
    const scored = options.map((o) => ({
      name: o.name,
      emv: o.payoffs.reduce((s, x, j) => s + x * states[j].p, 0),
      min: Math.min(...o.payoffs), max: Math.max(...o.payoffs),
      hurwicz: alpha * Math.max(...o.payoffs) + (1 - alpha) * Math.min(...o.payoffs),
      regret: Math.max(...o.payoffs.map((x, j) => best[j] - x)),
    }));
    const top = (key: 'emv' | 'min' | 'max' | 'hurwicz' | 'regret') => scored.reduce((a, b) => ((key === 'regret' ? b[key] < a[key] : b[key] > a[key]) ? b : a));
    const evpi = best.reduce((s, x, j) => s + x * states[j].p, 0) - top('emv').emv;
    return {
      headline: `Highest expected value: ${top('emv').name} (${show(top('emv').emv)}). Perfect information would be worth at most ${show(evpi)}.`,
      tables: [
        { title: 'Scores', columns: ['Option', 'Expected value', 'Worst', 'Best', 'Hurwicz', 'Largest regret'],
          rows: scored.map((o) => [o.name, show(o.emv), show(o.min), show(o.max), show(o.hurwicz), show(o.regret)]) },
        { title: 'Choice by rule', columns: ['Rule', 'Choice'],
          rows: [['Expected value', top('emv').name], ['Maximin (cautious)', top('min').name], ['Maximax (hopeful)', top('max').name], ['Hurwicz', top('hurwicz').name], ['Minimax regret', top('regret').name]] },
      ],
      notes: ['Payoffs are treated as gains. Enter costs as negative numbers.', 'Expected value ignores how much risk you can bear; compare the worst column.'],
    };
  },
};

const quantile = (sorted: number[], q: number): number => {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(sorted.length - 1, low + 1)] - sorted[low]) * (at - low);
};

export const delphi: Method = {
  id: 'delphi', title: 'Delphi method', group: 'Decisions',
  summary: 'Summarise expert ratings round by round: median, spread, consensus and whether opinion has settled.',
  fields: [
    { id: 'ratings', label: 'Ratings', help: 'One per line: round | item | rating, rating, rating', example: '1 | Raise prices | 3, 5, 2, 4, 5\n1 | Add payroll service | 4, 4, 5, 4, 3\n2 | Raise prices | 4, 4, 3, 4, 5\n2 | Add payroll service | 4, 4, 5, 4, 4', multiline: true },
    { id: 'consensus', label: 'Consensus when the middle half spans at most', help: 'Interquartile range, in rating points.', example: '1', optional: true },
  ],
  run: (v) => {
    const limit = optionalNum(v.consensus, 'Consensus limit', 1);
    const data = lines(v, 'ratings').map((l, i) => {
      const [round, item, list] = l.split('|').map((c) => c.trim());
      if (!list) throw new Error(`Line ${i + 1}: use round | item | ratings.`);
      const ratings = list.split(/[\s,;]+/).filter(Boolean).map((r) => num(r, `A rating on line ${i + 1}`)).sort((a, b) => a - b);
      if (ratings.length < 3) throw new Error(`Line ${i + 1}: at least 3 ratings are needed.`);
      const median = quantile(ratings, 0.5);
      return { round: num(round, `Round on line ${i + 1}`, { min: 1 }), item, n: ratings.length, median, iqr: quantile(ratings, 0.75) - quantile(ratings, 0.25) };
    });
    const items = [...new Set(data.map((d) => d.item))];
    const latest = items.map((item) => {
      const history = data.filter((d) => d.item === item).sort((a, b) => a.round - b.round);
      const last = history[history.length - 1];
      const before = history[history.length - 2];
      const shift = before ? Math.abs(last.median - before.median) : null;
      return { ...last, shift, agreed: last.iqr <= limit, stable: shift !== null && shift <= limit / 2 };
    }).sort((a, b) => b.median - a.median || a.iqr - b.iqr);
    const open = latest.filter((x) => !x.agreed || !x.stable);
    return {
      headline: open.length ? `Another round is needed for: ${open.map((x) => x.item).join(', ')}.` : 'Every item has reached a stable consensus.',
      tables: [{ title: 'Latest round, ranked by median', columns: ['Item', 'Round', 'Experts', 'Median', 'Interquartile range', 'Change in median', 'Consensus', 'Stable'],
        rows: latest.map((x) => [x.item, String(x.round), String(x.n), show(x.median), show(x.iqr), x.shift === null ? 'first round' : show(x.shift), x.agreed ? 'yes' : 'no', x.stable ? 'yes' : 'no']) }],
      notes: ['In the next round, show each expert the median and range and ask those outside it to say why.', 'Keep answers anonymous between experts.'],
    };
  },
};

const npvAt = (rate: number, flows: number[]): number => flows.reduce((s, f, t) => s + f / (1 + rate) ** t, 0);

export const cashFlows: Method = {
  id: 'npv', title: 'Investment appraisal (NPV, IRR, payback)', group: 'Decisions',
  summary: 'Judge a purchase or project from its cash flows.',
  fields: [
    { id: 'rate', label: 'Discount rate per period (%)', help: '10 for 10 percent.', example: '10' },
    { id: 'flows', label: 'Cash flows', help: 'Period 0 first (usually the cost, negative), then each period.', example: '-10000, 3000, 4000, 4000, 3000' },
  ],
  run: (v) => {
    const rate = num(v.rate, 'Discount rate', { min: -99 }) / 100;
    const flows = series(v, 'flows');
    const npv = npvAt(rate, flows);
    const signs = flows.filter((f) => f !== 0).map(Math.sign);
    const signChanges = signs.slice(1).filter((sign, i) => sign !== signs[i]).length;
    let irr: number | null = null;
    let low = -0.99;
    let high = 10;
    if (npvAt(low, flows) * npvAt(high, flows) < 0) {
      for (let i = 0; i < 200; i += 1) { const mid = (low + high) / 2; if (npvAt(low, flows) * npvAt(mid, flows) <= 0) high = mid; else low = mid; }
      irr = (low + high) / 2;
    }
    let running = 0;
    let payback: number | null = null;
    const table = flows.map((f, t) => {
      const before = running;
      running += f;
      if (payback === null && t > 0 && before < 0 && running >= 0) payback = t - 1 + -before / f;
      return [String(t), show(f), show(f / (1 + rate) ** t), show(running)];
    });
    const investment = -flows.filter((f) => f < 0).reduce((s, f, i) => s + f / (1 + rate) ** i, 0);
    return {
      headline: `Net present value ${show(npv)}: ${npv > 0 ? 'worth doing at this rate' : 'not worth doing at this rate'}. ${irr === null ? 'No internal rate of return exists for these flows.' : `Internal rate of return ${pct(irr)}.`}`,
      tables: [
        { title: 'Summary', columns: ['Measure', 'Value'], rows: [['NPV', show(npv)], ['IRR', irr === null ? 'none' : pct(irr)], ['Payback (periods, undiscounted)', payback === null ? 'never' : show(payback)], ['Profitability index', investment > 0 ? show((npv + investment) / investment) : 'not defined']] },
        { title: 'Flows', columns: ['Period', 'Cash flow', 'Present value', 'Cumulative'], rows: table },
      ],
      notes: signChanges > 1 ? ['The cash flows change sign more than once, so there may be several rates of return. Rely on NPV.'] : [],
    };
  },
};
