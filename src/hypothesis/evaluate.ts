/**
 * Runs one locked protocol on one user dataset: validates config and leakage, sorts by time, makes train,
 * validation and holdout splits, fits the baseline (with optional walk-forward retraining), scores it,
 * runs a paper-only backtest for trading hypotheses, and records a reproducible manifest and report.
 * No trades are sent anywhere. A failed hypothesis is reported as a valid result.
 */
import { Platform } from 'react-native';
import { currentTarget } from '../platform/featureSupport';
import { dateMs } from './dataset';
import { forecastSplit } from './forecast';
import { classificationMetrics, regressionMetrics, tradingMetrics } from './math';
import { configErrors, protocolComplete } from './protocol';
import type {
  ClassificationMetrics, EvalConfig, EvaluationResult, ParsedDataset, PredictionRow, PreparedSeries,
  Protocol, RegressionMetrics, SensitivityRow, SplitReport, TradingMetrics,
} from './types';
import { renderReport } from './report';

export const ENGINE_VERSION = '1.0.0';
export const APP_VERSION = '0.0.609';
const MIN_SPLIT_ROWS = 2;

export interface SeriesInput { dataset: ParsedDataset; config: EvalConfig; baseline: EvalConfig['baseline'] }

function orderedRows(dataset: ParsedDataset, dateColumn?: string): { rows: Array<{ row: Record<string, unknown>; original: number }>; warnings: string[] } {
  const warnings: string[] = [];
  const numbered = dataset.rows.map((row, original) => ({ row, original }));
  if (!dateColumn) {
    warnings.push('No time column was chosen. The app uses the file order as time order. Check that rows are oldest first.');
    return { rows: numbered, warnings };
  }
  let unsorted = 0;
  for (let i = 1; i < numbered.length; i++) {
    if (dateMs(String(numbered[i].row[dateColumn])) < dateMs(String(numbered[i - 1].row[dateColumn]))) unsorted++;
  }
  if (unsorted) warnings.push(`${unsorted} rows were out of date order and were sorted oldest first before testing.`);
  const rows = [...numbered].sort((a, b) => dateMs(String(a.row[dateColumn])) - dateMs(String(b.row[dateColumn])) || a.original - b.original);
  return { rows, warnings };
}

/** Builds a leak-checked, time-ordered numeric series. Rows with missing target or features are dropped and counted. */
export function prepareSeries(input: SeriesInput): PreparedSeries {
  const { dataset, config, baseline } = input;
  const targetKind = baseline === 'logistic' ? 'classification' : 'regression';
  const errors = configErrors(dataset, config);
  if (errors.length) return { ok: false, error: errors[0], rows: [], warnings: [], targetKind };
  const ordered = orderedRows(dataset, config.dateColumn);
  const warnings = [...ordered.warnings];
  const kept: PreparedSeries['rows'] = [];
  let dropped = 0;
  for (const item of ordered.rows) {
    const raw = item.row;
    const target = raw[config.target];
    const featureValues = config.features.map((name) => raw[name]);
    if (typeof target !== 'number' || featureValues.some((v) => typeof v !== 'number')) { dropped++; continue; }
    const date = config.dateColumn ? String(raw[config.dateColumn]) : undefined;
    let availability: number | undefined;
    if (config.availabilityColumn) {
      const availRaw = raw[config.availabilityColumn];
      if (!date || typeof availRaw !== 'string') {
        return { ok: false, error: `Row ${item.original + 1} has no availability date. Every row needs one so future data cannot leak in.`, rows: [], warnings, targetKind };
      }
      availability = dateMs(availRaw);
      if (availability > dateMs(date)) {
        return { ok: false, error: `Future-data leak: row ${item.original + 1} was not available until ${availRaw}, after its prediction date ${date}. Remove that row or choose another availability column.`, rows: [], warnings, targetKind };
      }
    }
    kept.push({ index: item.original + 1, date, actual: target, features: featureValues as number[], availability });
  }
  if (dropped) warnings.push(`${dropped} rows had a missing target or feature value and were left out of the test.`);
  if (config.availabilityColumn) warnings.push('Each row availability date was checked against its prediction date. Missing release dates are refused. For revised macro series, enter the vintage that was actually available at prediction time.');
  if (targetKind === 'classification' && kept.some((row) => row.actual !== 0 && row.actual !== 1)) {
    return { ok: false, error: 'Logistic regression needs an event target with only 0 and 1 in every usable row.', rows: [], warnings, targetKind };
  }
  const minRows = Math.max(8, config.features.length + 3);
  if (kept.length < minRows) return { ok: false, error: `Only ${kept.length} usable rows remain. Need at least ${minRows} for time-ordered train, validation and holdout tests.`, rows: [], warnings, targetKind };
  return { ok: true, rows: kept, warnings, targetKind };
}

interface SplitBounds { trainEnd: number; valEnd: number }
function splitBounds(total: number, config: EvalConfig): SplitBounds | string {
  const trainEnd = Math.floor(total * config.trainFraction);
  const valEnd = config.validationFraction > 0 ? trainEnd + Math.floor(total * config.validationFraction) : trainEnd;
  const trainMin = Math.max(4, config.features.length + 2);
  if (trainEnd < trainMin) return `The training part has ${trainEnd} rows but needs at least ${trainMin} for ${config.features.length} features.`;
  if (config.validationFraction > 0 && valEnd - trainEnd < MIN_SPLIT_ROWS) return `The validation part has ${valEnd - trainEnd} rows; need at least ${MIN_SPLIT_ROWS}.`;
  if (total - valEnd < MIN_SPLIT_ROWS) return `The holdout part has ${total - valEnd} rows; need at least ${MIN_SPLIT_ROWS}. Lower the train or validation share.`;
  return { trainEnd, valEnd };
}

interface SplitInput { series: PreparedSeries; config: EvalConfig; name: SplitReport['name']; from: number; to: number; trainCount: number }

function predictRows(input: SplitInput): PredictionRow[] {
  const { series, config, from, to, trainCount } = input;
  const forecast = forecastSplit({ series, config, trainCount, from, to });
  return series.rows.slice(from, to).map((row, n) => {
    const out: PredictionRow = { index: row.index, actual: row.actual, predicted: forecast.predicted[n] };
    if (row.date) out.date = row.date;
    if (forecast.lower) out.lower = forecast.lower[n];
    if (forecast.upper) out.upper = forecast.upper[n];
    if (forecast.probability) out.probability = forecast.probability[n];
    return out;
  });
}

function regressionOf(rows: PredictionRow[]): RegressionMetrics | undefined {
  if (!rows.length) return undefined;
  return regressionMetrics({
    actual: rows.map((r) => r.actual), predicted: rows.map((r) => r.predicted),
    lower: rows.map((r) => r.lower ?? r.predicted), upper: rows.map((r) => r.upper ?? r.predicted),
  });
}

function classificationOf(rows: PredictionRow[]): ClassificationMetrics | undefined {
  return rows.length ? classificationMetrics({ actual: rows.map((r) => r.actual), probability: rows.map((r) => r.probability ?? r.predicted) }) : undefined;
}

function makeSplit(input: SplitInput): SplitReport {
  const predictions = predictRows(input);
  const report: SplitReport = { name: input.name, from: input.from, to: input.to, predictions };
  if (input.series.targetKind === 'classification') report.classification = classificationOf(predictions);
  else report.regression = regressionOf(predictions);
  return report;
}

function naiveHoldoutRmse(series: PreparedSeries, from: number, to: number): number {
  let sq = 0;
  let n = 0;
  for (let i = Math.max(1, from); i < to; i++) {
    const error = series.rows[i].actual - series.rows[i - 1].actual;
    sq += error * error; n++;
  }
  return n ? Math.sqrt(sq / n) : 0;
}

function tradingOutcome(holdout: SplitReport, config: EvalConfig): { metrics: TradingMetrics; sensitivity: SensitivityRow[] } | undefined {
  const rows = holdout.predictions;
  if (rows.length < 1) return undefined;
  const predicted = rows.map((r) => r.predicted);
  const actual = rows.map((r) => r.actual);
  const base = tradingMetrics({ predictedReturns: predicted, actualReturns: actual, costBps: config.costBps, slippageBps: config.slippageBps });
  const zero = tradingMetrics({ predictedReturns: predicted, actualReturns: actual, costBps: 0, slippageBps: 0 });
  const double = tradingMetrics({ predictedReturns: predicted, actualReturns: actual, costBps: config.costBps * 2, slippageBps: config.slippageBps * 2 });
  return {
    metrics: base,
    sensitivity: [
      { label: 'Paper return at your costs', netReturn: base.netReturn },
      { label: 'Paper return with doubled costs', netReturn: double.netReturn },
      { label: 'Paper return with zero costs', netReturn: zero.netReturn },
      { label: 'Buy-and-hold benchmark return', netReturn: base.benchmarkReturn },
    ],
  };
}

interface OutcomeInput { series: PreparedSeries; splits: SplitReport[]; protocol: Protocol; config: EvalConfig; bounds: SplitBounds }
interface Outcome { trading?: TradingMetrics; sensitivity: SensitivityRow[]; warnings: string[]; failed: boolean }

function regressionOutcome(input: OutcomeInput, sensitivity: SensitivityRow[]): { failed: boolean; warning?: string } {
  const { series, splits, bounds } = input;
  const holdout = splits.find((s) => s.name === 'holdout');
  const validation = splits.find((s) => s.name === 'validation');
  const rmse = holdout?.regression?.rmse ?? 0;
  const naive = naiveHoldoutRmse(series, bounds.valEnd, series.rows.length);
  sensitivity.push({ label: 'Holdout RMSE', rmse });
  if (validation?.regression?.rmse !== undefined) sensitivity.push({ label: 'Validation RMSE', rmse: validation.regression.rmse });
  sensitivity.push({ label: 'Naive holdout RMSE', rmse: naive });
  return rmse >= naive ? { failed: true, warning: 'The model did not beat the naive forecast on holdout error.' } : { failed: false };
}

function classificationOutcome(splits: SplitReport[], sensitivity: SensitivityRow[]): boolean {
  const holdout = splits.find((s) => s.name === 'holdout');
  const validation = splits.find((s) => s.name === 'validation');
  const metrics = holdout?.classification;
  if (!metrics) return true;
  sensitivity.push({ label: 'Holdout accuracy', value: metrics.accuracy, unit: 'share' });
  sensitivity.push({ label: 'Holdout Brier score', value: metrics.brierScore, unit: 'lower is better' });
  if (validation?.classification) sensitivity.push({ label: 'Validation accuracy', value: validation.classification.accuracy, unit: 'share' });
  return metrics.accuracy <= Math.max(metrics.positiveRate, 1 - metrics.positiveRate);
}

function assessOutcome(input: OutcomeInput): Outcome {
  const { series, splits, protocol, config } = input;
  const holdout = splits.find((s) => s.name === 'holdout');
  const warnings: string[] = [];
  const trading = protocol.kind === 'trading' && series.targetKind === 'regression' && holdout ? tradingOutcome(holdout, config) : undefined;
  if (trading) {
    warnings.push(`Paper trading only: the target is read as a per-period return (0.01 means 1%). Costs ${config.costBps} bps and slippage ${config.slippageBps} bps apply when the long-only position changes. No order was sent.`);
    warnings.push('Use split- and dividend-adjusted returns: raw prices can jump around splits, dividends and other corporate actions and create fake signals.');
  }
  const sensitivity: SensitivityRow[] = trading ? [...trading.sensitivity] : [];
  let failed: boolean;
  if (series.targetKind === 'regression') {
    const outcome = regressionOutcome(input, sensitivity);
    failed = trading ? trading.metrics.netReturn <= trading.metrics.benchmarkReturn : outcome.failed;
    if (outcome.warning) warnings.push(outcome.warning);
  } else {
    failed = classificationOutcome(splits, sensitivity);
  }
  if (failed) warnings.push('Verdict: the holdout result did not beat the stated baseline. A failed hypothesis is a valid outcome; record it and move on.');
  return { ...(trading ? { trading: trading.metrics } : {}), sensitivity, warnings, failed };
}

function runSplits(series: PreparedSeries, config: EvalConfig, bounds: SplitBounds): SplitReport[] | string {
  try {
    const splits: SplitReport[] = [makeSplit({ series, config, name: 'train', from: 0, to: bounds.trainEnd, trainCount: bounds.trainEnd })];
    if (bounds.valEnd > bounds.trainEnd) splits.push(makeSplit({ series, config, name: 'validation', from: bounds.trainEnd, to: bounds.valEnd, trainCount: bounds.trainEnd }));
    splits.push(makeSplit({ series, config, name: 'holdout', from: bounds.valEnd, to: series.rows.length, trainCount: bounds.trainEnd }));
    return splits;
  } catch (error: any) {
    return String(error?.message ?? error);
  }
}

/** The version of the app a run was made on. The web and Windows builds report an Android shim, so ask which build this is. */
function platformLabel(): string {
  const target = currentTarget();
  return target === 'android' && Platform.Version !== undefined ? `android ${String(Platform.Version)}` : target;
}

/** Runs the full evaluation. Pure except for the platform name and clock default in the manifest. */
export function evaluateHypothesis(input: { dataset: ParsedDataset; protocol: Protocol; config: EvalConfig; now?: string; platform?: string; appVersion?: string }): EvaluationResult {
  const { dataset, protocol, config } = input;
  const baseline = config.baseline;
  const targetKind = baseline === 'logistic' ? 'classification' : 'regression';
  const fail = (error: string): EvaluationResult => ({ ok: false, error, baseline, targetKind, splits: [], sensitivity: [], warnings: [], report: '' });
  if (!protocolComplete(protocol) || !protocol.lockedAt) return fail('Lock the research protocol before you evaluate. Record the prediction and success criteria first.');
  const series = prepareSeries({ dataset, config, baseline });
  if (!series.ok) return fail(series.error ?? 'The data could not be prepared.');
  const bounds = splitBounds(series.rows.length, config);
  if (typeof bounds === 'string') return fail(bounds);
  const splits = runSplits(series, config, bounds);
  if (typeof splits === 'string') return fail(splits);
  const outcome = assessOutcome({ series, splits, protocol, config, bounds });
  const warnings = [
    ...series.warnings,
    'Time order only: train, validation and holdout are contiguous date ranges; no row is ever shuffled across them.',
    'Multiple-testing caution: trying many hypotheses or settings makes a lucky result more likely. One good test is a clue, not proof.',
    'Survivorship caution: assets or firms that failed or delisted may be missing from your file.',
    ...outcome.warnings,
  ];
  const platform = input.platform ?? platformLabel();
  const manifest: NonNullable<EvaluationResult['manifest']> = {
    protocolId: protocol.id, protocolVersion: protocol.version, baseline, dataHash: dataset.hash, rowCount: series.rows.length,
    config: { ...config, features: [...config.features] }, appVersion: input.appVersion ?? APP_VERSION, engineVersion: ENGINE_VERSION,
    evaluatedAt: input.now ?? new Date().toISOString(), platform, source: dataset.source, warnings,
  };
  const base: EvaluationResult = {
    ok: true, baseline, targetKind, splits, sensitivity: outcome.sensitivity, warnings, failedHypothesis: outcome.failed, manifest, report: '',
  };
  if (outcome.trading) base.trading = outcome.trading;
  base.report = renderReport({ protocol, dataset, result: base, config });
  return base;
}

export interface ReproduceResult { reproducible: boolean; differences: string[]; result?: EvaluationResult; error?: string }

const resultCore = (result: EvaluationResult): string => JSON.stringify({
  splits: result.splits, trading: result.trading, sensitivity: result.sensitivity, failedHypothesis: result.failedHypothesis,
});

/** Re-runs the same dataset, locked protocol and config with the stored time and platform and compares results. */
export function reproduceEvaluation(input: { dataset: ParsedDataset; protocol: Protocol; config: EvalConfig; stored: EvaluationResult }): ReproduceResult {
  const { dataset, protocol, config, stored } = input;
  const manifest = stored.manifest;
  if (!manifest) return { reproducible: false, differences: ['The saved run has no manifest to reproduce.'] };
  const rerun = evaluateHypothesis({ dataset, protocol, config, now: manifest.evaluatedAt, platform: manifest.platform, appVersion: manifest.appVersion });
  if (!rerun.ok || !rerun.manifest) return { reproducible: false, differences: [rerun.error ?? 'The rerun failed.'], ...(rerun.ok ? { result: rerun } : {}) };
  const differences: string[] = [];
  if (rerun.manifest.dataHash !== manifest.dataHash) differences.push('The data hash changed; the file is not the same.');
  if (rerun.manifest.protocolId !== manifest.protocolId || rerun.manifest.protocolVersion !== manifest.protocolVersion) differences.push('The protocol or version changed.');
  if (JSON.stringify(rerun.manifest.config) !== JSON.stringify(manifest.config)) differences.push('The model settings changed.');
  if (resultCore(rerun) !== resultCore(stored)) differences.push('The recalculated results do not match the saved run.');
  return { reproducible: differences.length === 0, differences, result: rerun };
}

/** Export helper: the saved run as formatted JSON text. */
export function evaluationToJson(result: EvaluationResult): string {
  return JSON.stringify({ engineVersion: ENGINE_VERSION, ...result }, null, 2);
}
