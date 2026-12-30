/** Time series: several forecasting methods are compared on data they did not see, and the best one forecasts. */
import { optionalNum, series, show } from './input';
import type { Method } from './types';

/** One-step predictions for y[t] from earlier values only, plus the forecast for the periods after the end. */
type Model = { name: string; fitted: (number | null)[]; ahead: (h: number) => number };

const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

function movingAverage(y: number[], w: number): Model {
  const fitted = y.map((_, t) => (t >= w ? mean(y.slice(t - w, t)) : null));
  const last = mean(y.slice(-w));
  return { name: `Moving average (${w})`, fitted, ahead: () => last };
}

/** Holt-Winters additive; beta 0 gives no trend, season 0 gives no season. */
function smoothing(y: number[], { alpha, beta, gamma, season }: { alpha: number; beta: number; gamma: number; season: number }): Model {
  const m = season;
  let level = m ? mean(y.slice(0, m)) : y[0];
  let trend = beta ? (m ? (mean(y.slice(m, 2 * m)) - level) / m : y[1] - y[0]) : 0;
  const seasonal = m ? y.slice(0, m).map((v) => v - level) : [];
  const fitted: (number | null)[] = [];
  for (let t = 0; t < y.length; t += 1) {
    const s = m ? seasonal[t % m] : 0;
    if (t < (m || 1)) { fitted.push(null); continue; }
    fitted.push(level + trend + s);
    const before = level;
    level = alpha * (y[t] - s) + (1 - alpha) * (level + trend);
    trend = beta ? beta * (level - before) + (1 - beta) * trend : 0;
    if (m) seasonal[t % m] = gamma * (y[t] - level) + (1 - gamma) * s;
  }
  const name = m ? 'Seasonal smoothing (Holt-Winters)' : beta ? 'Trend smoothing (Holt)' : 'Exponential smoothing';
  return { name, fitted, ahead: (h) => level + h * trend + (m ? seasonal[(y.length + h - 1) % m] : 0) };
}

const GRID = [0.1, 0.3, 0.5, 0.7, 0.9];
const errors = (y: number[], m: Model, from: number): number[] => y.slice(from).map((v, i) => Math.abs(v - (m.fitted[from + i] ?? v)));

/** The best smoothing weights, chosen only on the training part. */
function tuned(y: number[], train: number, { trend, season }: { trend: boolean; season: number }): (data: number[]) => Model {
  let best = { alpha: 0.5, beta: 0, gamma: 0, score: Infinity };
  for (const alpha of GRID) for (const beta of trend ? GRID : [0]) for (const gamma of season ? GRID : [0]) {
    const model = smoothing(y.slice(0, train), { alpha, beta, gamma, season });
    const score = mean(errors(y.slice(0, train), model, season || 1));
    if (score < best.score) best = { alpha, beta, gamma, score };
  }
  return (data) => smoothing(data, { ...best, season });
}

export const timeSeries: Method = {
  id: 'forecast', title: 'Time series forecast', group: 'Statistics',
  summary: 'Forecast sales or workload. Averages, trend and seasonal methods are tested on the latest data and the most accurate one is used.',
  fields: [
    { id: 'values', label: 'Values, oldest first', help: 'One number per period.', example: '12, 14, 30, 18, 13, 16, 33, 20, 15, 17, 36, 22, 16, 19, 38, 23', multiline: true },
    { id: 'season', label: 'Periods in a season', help: '12 for months, 4 for quarters.', example: '4', optional: true },
    { id: 'ahead', label: 'Periods to forecast', help: '', example: '4', optional: true },
  ],
  run: (v) => {
    const y = series(v, 'values', 6);
    const season = Math.trunc(optionalNum(v.season, 'Season', 0));
    const ahead = Math.trunc(optionalNum(v.ahead, 'Periods to forecast', 3));
    if (ahead < 1 || ahead > 120) throw new Error('Forecast between 1 and 120 periods.');
    if (season && (season < 2 || y.length < season * 3)) throw new Error('A season needs at least 2 periods and three full seasons of data.');
    const test = Math.max(2, Math.min(season || Math.round(y.length * 0.2), Math.floor(y.length / 3)));
    const train = y.length - test;
    const builders: Array<(data: number[]) => Model> = [
      (d) => ({ name: 'Last value', fitted: d.map((_, t) => (t ? d[t - 1] : null)), ahead: () => d[d.length - 1] }),
      (d) => movingAverage(d, Math.min(3, train - 1)),
      tuned(y, train, { trend: false, season: 0 }),
      tuned(y, train, { trend: true, season: 0 }),
      ...(season && train >= season * 2 ? [tuned(y, train, { trend: true, season })] : []),
    ];
    const scored = builders.map((build) => {
      // Forecast the held-out periods from the training part alone.
      const model = build(y.slice(0, train));
      const misses = y.slice(train).map((actual, i) => actual - model.ahead(i + 1));
      return { build, name: model.name, mae: mean(misses.map(Math.abs)), rmse: Math.sqrt(mean(misses.map((e) => e * e))),
        mape: y.slice(train).every((a) => a !== 0) ? mean(misses.map((e, i) => Math.abs(e / y[train + i]))) * 100 : null };
    }).sort((a, b) => a.mae - b.mae);
    const winner = scored[0];
    const model = winner.build(y);
    const forecast = Array.from({ length: ahead }, (_, i) => ({ period: y.length + i + 1, value: model.ahead(i + 1), band: 1.28 * winner.rmse * Math.sqrt(1 + i / test) }));
    return {
      headline: `Next period: about ${show(forecast[0].value)} (${model.name}, typically off by ${show(winner.mae)}).`,
      tables: [
        { title: 'Forecast', columns: ['Period', 'Forecast', 'Likely low (80%)', 'Likely high (80%)'], rows: forecast.map((f) => [String(f.period), show(f.value), show(f.value - f.band), show(f.value + f.band)]) },
        { title: `Accuracy on the last ${test} periods`, columns: ['Method', 'Mean miss', 'Root mean square', 'Percent miss'], rows: scored.map((s) => [s.name, show(s.mae), show(s.rmse), s.mape === null ? 'not defined' : `${show(s.mape)}%`]) },
      ],
      notes: ['Assumes the pattern continues. It cannot foresee a new client, price change or rule change.', 'The range is approximate and widens further ahead.'],
    };
  },
};
