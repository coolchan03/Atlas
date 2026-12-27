/**
 * Time-ordered forecasts for the baselines. A model only ever sees rows that come before the row it predicts;
 * walk-forward retraining repeats the fit at each block using all earlier rows. No function shuffles the data.
 */
import { fitLogistic, fitRegression, predictLogistic, predictRegression, quantile } from './math';
import type { EvalConfig, PreparedSeries } from './types';

export const INTERVAL_COVERAGE = 0.8;

export interface ForecastOutput {
  predicted: number[];
  lower?: number[];
  upper?: number[];
  probability?: number[];
}

interface ForecastRequest {
  series: PreparedSeries;
  config: EvalConfig;
  trainCount: number;
  from: number;
  to: number;
}

const featureRows = (series: PreparedSeries, indexes: number[]): number[][] => indexes.map((i) => series.rows[i].features);

export function forecastBlockSize(count: number): number {
  return Math.max(1, Math.ceil(count / 20));
}

interface BaselineInputs { series: PreparedSeries; config: EvalConfig }

function pastOnlyForecast(input: BaselineInputs & { targetIndex: number; fallback: number }): number {
  const { series, config, targetIndex } = input;
  const past = series.rows.slice(0, targetIndex).map((row) => row.actual);
  if (!past.length) return input.fallback;
  if (config.baseline === 'moving_average') {
    const window = past.slice(-Math.max(1, config.movingAverageWindow));
    return window.reduce((sum, v) => sum + v, 0) / window.length;
  }
  return past[past.length - 1];
}

function pastForecast(input: BaselineInputs & { indexes: number[]; trainIndexes: number[] }): ForecastOutput {
  const { series, config, indexes, trainIndexes } = input;
  const fallback = trainIndexes.length ? trainIndexes.reduce((sum, i) => sum + series.rows[i].actual, 0) / trainIndexes.length : 0;
  const predicted = indexes.map((i) => pastOnlyForecast({ series, config, targetIndex: i, fallback }));
  const trainPredicted = trainIndexes.map((i) => pastOnlyForecast({ series, config, targetIndex: i, fallback }));
  const residuals = trainIndexes.map((i, n) => Math.abs(series.rows[i].actual - (trainPredicted[n] ?? fallback)));
  const q = quantile(residuals, INTERVAL_COVERAGE);
  const logistic = config.baseline === 'logistic';
  return logistic
    ? { predicted: predicted.map((p) => (p >= 0.5 ? 1 : 0)), probability: predicted.map((p) => Math.min(1, Math.max(0, p))) }
    : { predicted, lower: predicted.map((p) => p - q), upper: predicted.map((p) => p + q) };
}

function fitModel(series: PreparedSeries, config: EvalConfig, trainIndexes: number[]) {
  const x = featureRows(series, trainIndexes);
  const y = trainIndexes.map((i) => series.rows[i].actual);
  if (config.baseline === 'logistic') return { kind: 'logistic' as const, model: fitLogistic({ x, y, alpha: config.ridgeAlpha }) };
  return { kind: 'linear' as const, model: fitRegression({ x, y, alpha: config.baseline === 'ridge' ? config.ridgeAlpha : 0, interval: INTERVAL_COVERAGE }) };
}

function runFitted(input: { series: PreparedSeries; config: EvalConfig; trainIndexes: number[]; indexes: number[] }): ForecastOutput {
  const { series, config, trainIndexes, indexes } = input;
  const fitted = fitModel(series, config, trainIndexes);
  const x = featureRows(series, indexes);
  if (fitted.kind === 'logistic') {
    const probability = predictLogistic(fitted.model, x);
    return { predicted: probability.map((p) => (p >= 0.5 ? 1 : 0)), probability };
  }
  const out = predictRegression(fitted.model, x);
  return { predicted: out.map((p) => p.prediction), lower: out.map((p) => p.lower), upper: out.map((p) => p.upper) };
}

function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
}

function appendForecast(target: ForecastOutput, block: ForecastOutput): void {
  target.predicted.push(...block.predicted);
  if (block.probability) { target.probability = target.probability ?? []; target.probability.push(...block.probability); }
  if (block.lower) { target.lower = target.lower ?? []; target.lower.push(...block.lower); }
  if (block.upper) { target.upper = target.upper ?? []; target.upper.push(...block.upper); }
}

function walkForwardForecast(input: BaselineInputs & { trainIndexes: number[]; indexes: number[] }): ForecastOutput {
  const { series, config, indexes } = input;
  const out: ForecastOutput = { predicted: [] };
  const size = forecastBlockSize(indexes.length);
  for (let start = 0; start < indexes.length; start += size) {
    const block = indexes.slice(start, start + size);
    const earlier = range(0, block[0]);
    if (earlier.length < Math.max(3, config.features.length + 1)) throw new Error('Not enough earlier rows to retrain for walk-forward testing. Use fewer features or a longer file.');
    appendForecast(out, runFitted({ series, config, trainIndexes: earlier, indexes: block }));
  }
  return out;
}

/** Forecasts one split. The training rows are always before the first predicted row. Pure. */
export function forecastSplit(request: ForecastRequest): ForecastOutput {
  const { series, config, trainCount, from, to } = request;
  const trainIndexes = range(0, from === 0 ? to : Math.min(trainCount, from));
  const indexes = range(from, to);
  const baseTrain = range(0, trainCount);
  if (config.baseline === 'naive' || config.baseline === 'moving_average') {
    return pastForecast({ series, config, indexes, trainIndexes: baseTrain });
  }
  if (from === 0) return runFitted({ series, config, trainIndexes: baseTrain, indexes: trainIndexes });
  if (config.walkForward) return walkForwardForecast({ series, config, trainIndexes: baseTrain, indexes });
  return runFitted({ series, config, trainIndexes: baseTrain, indexes });
}
