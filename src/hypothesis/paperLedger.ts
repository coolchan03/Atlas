/**
 * Optional daily paper test (S3-02). Windows-first scheduled runs collect newly available observations, make a
 * forward prediction with a frozen prior model, append it to an append-only ledger, and later append a score only
 * when ground truth is actually available. No missing quote is invented, no trade is placed. Android and web can
 * view history, change pause/stop, and run manual paper evaluations; they do not run a daily background schedule.
 */
import type { EvalConfig, PreparedSeries } from './types';
import { fitLogistic, fitRegression, predictLogistic, predictRegression } from './math';
import { forecastSplit } from './forecast';
import { isDateKey } from './paperDates';

export type FrozenModel =
  | { kind: 'linear' | 'ridge'; means: number[]; stds: number[]; coefficients: number[]; intercept: number; residualQuantile: number }
  | { kind: 'logistic'; means: number[]; stds: number[]; coefficients: number[]; intercept: number }
  | { kind: 'naive'; lastValue: number; residualQuantile: number }
  | { kind: 'moving_average'; window: number; history: number[]; residualQuantile: number };

export interface PaperExperiment {
  id: string;
  protocolId: string;
  protocolVersion: number;
  title: string;
  kind: 'trading' | 'macro' | 'valuation';
  target: string;
  features: string[];
  dateColumn?: string;
  availabilityColumn?: string;
  frozen: FrozenModel;
  naiveBaseline: number;
  trainingMae: number;
  trainingRmse: number;
  frozenAt: string;
}

export interface PredictionRecord {
  type: 'prediction';
  id: string;
  experimentId: string;
  protocolId: string;
  dateKey: string;
  datasetAsOf: string;
  dataHash: string;
  predicted: number;
  baselinePredicted: number;
  lower?: number;
  upper?: number;
  probability?: number;
  source: string;
  createdAt: string;
}

export interface ScoreRecord {
  type: 'score';
  id: string;
  predictionId: string;
  experimentId: string;
  dateKey: string;
  actual: number;
  error: number;
  absoluteError: number;
  baselineAbsoluteError: number;
  directionHit: boolean;
  groundTruthAsOf: string;
  scoredAt: string;
}

export interface RunLogRecord {
  type: 'run';
  id: string;
  experimentId?: string;
  dateKey: string;
  at: string;
  ok: boolean;
  message: string;
}

export type LedgerEvent = PredictionRecord | ScoreRecord | RunLogRecord;

export interface PaperObservation {
  dateKey: string;
  availableAt: string;
  features: number[];
  source?: string;
  dataHash?: string;
}

export interface PaperTruth {
  dateKey: string;
  actual: number;
  availableAt: string;
  groundTruthAsOf?: string;
}

export interface PaperScheduleState {
  enabled: boolean;
  paused: boolean;
  timezone: string;
  runAtLocal: string;
  lastRunDateKey?: string;
  lastRunAt?: string;
  failures: number;
  nextRetryAt?: string;
  lastError?: string;
}

export type PaperPlan = {
  action: 'run' | 'skip';
  reason: string;
  runDateKey: string;
  catchUp: boolean;
  nextRetryAt?: string;
  retryDelayMs?: number;
};

export const DEFAULT_PAPER_SCHEDULE: PaperScheduleState = {
  enabled: false, paused: false, timezone: 'UTC', runAtLocal: '09:00', failures: 0,
};

interface FreezeInput { series: PreparedSeries; config: EvalConfig; trainEnd: number }

/** Trains the frozen model on the training rows only and captures a naive baseline for later comparison. */
export function freezeExperiment(input: FreezeInput & { id: string; protocolId: string; protocolVersion: number; title: string; kind: PaperExperiment['kind']; now?: string }): PaperExperiment {
  const { series, config, trainEnd } = input;
  const train = series.rows.slice(0, trainEnd);
  const x = train.map((row) => row.features);
  const y = train.map((row) => row.actual);
  const fallback = y.reduce((sum, v) => sum + v, 0) / Math.max(1, y.length);
  const naiveBaseline = config.baseline === 'logistic' ? (y.filter((v) => v >= 0.5).length / Math.max(1, y.length) >= 0.5 ? 1 : 0) : y[y.length - 1] ?? fallback;
  let frozen: FrozenModel;
  let trainPredicted: number[];
  if (config.baseline === 'logistic') {
    const model = fitLogistic({ x, y, alpha: config.ridgeAlpha });
    frozen = { kind: 'logistic', means: model.means, stds: model.stds, coefficients: model.coefficients, intercept: model.intercept };
    trainPredicted = predictLogistic(model, x).map((p) => (p >= 0.5 ? 1 : 0));
  } else if (config.baseline === 'linear' || config.baseline === 'ridge') {
    const model = fitRegression({ x, y, alpha: config.baseline === 'ridge' ? config.ridgeAlpha : 0 });
    frozen = {
      kind: config.baseline, means: model.means, stds: model.stds, coefficients: model.coefficients,
      intercept: model.intercept, residualQuantile: model.residualQuantile,
    };
    trainPredicted = predictRegression(model, x).map((p) => p.prediction);
  } else {
    const window = Math.max(1, config.movingAverageWindow);
    frozen = config.baseline === 'moving_average'
      ? { kind: 'moving_average', window, history: y.slice(-window), residualQuantile: 0 }
      : { kind: 'naive', lastValue: naiveBaseline, residualQuantile: 0 };
    const base = config.baseline === 'naive'
      ? { predicted: Array(y.length).fill(naiveBaseline), lower: [], upper: [] }
      : forecastSplit({ series, config, trainCount: trainEnd, from: 0, to: trainEnd });
    trainPredicted = base.predicted;
    const residuals = y.map((actual, i) => Math.abs(actual - (trainPredicted[i] ?? naiveBaseline)));
    const q = residualQuantileOf(residuals);
    if (frozen.kind === 'naive' || frozen.kind === 'moving_average') frozen.residualQuantile = q;
  }
  const errors = y.map((actual, i) => Math.abs(actual - (trainPredicted[i] ?? naiveBaseline)));
  const sq = y.map((actual, i) => (actual - (trainPredicted[i] ?? naiveBaseline)) ** 2);
  return {
    id: input.id, protocolId: input.protocolId, protocolVersion: input.protocolVersion, title: input.title, kind: input.kind,
    target: config.target, features: [...config.features], ...(config.dateColumn ? { dateColumn: config.dateColumn } : {}),
    ...(config.availabilityColumn ? { availabilityColumn: config.availabilityColumn } : {}),
    frozen, naiveBaseline, trainingMae: errors.reduce((s, v) => s + v, 0) / Math.max(1, errors.length),
    trainingRmse: Math.sqrt(sq.reduce((s, v) => s + v, 0) / Math.max(1, sq.length)), frozenAt: input.now ?? new Date().toISOString(),
  };
}

function residualQuantileOf(abs: number[]): number {
  if (!abs.length) return 0;
  const sorted = [...abs].sort((a, b) => a - b);
  const position = 0.8 * (sorted.length - 1);
  const low = Math.floor(position); const high = Math.ceil(position);
  return low === high ? sorted[low] : sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

export interface FrozenPrediction { predicted: number; baselinePredicted: number; lower?: number; upper?: number; probability?: number }

/** Predicts with a frozen model. Pure; throws when the feature count does not match. */
export function predictFrozen(experiment: PaperExperiment, features: number[]): FrozenPrediction {
  const model = experiment.frozen;
  if (features.length !== experiment.features.length || features.some((v) => !Number.isFinite(v))) {
    throw new Error(`This experiment needs ${experiment.features.length} finite feature values: ${experiment.features.join(', ')}.`);
  }
  if (model.kind === 'naive' || model.kind === 'moving_average') {
    const predicted = model.kind === 'naive' ? model.lastValue : model.history.reduce((s, v) => s + v, 0) / Math.max(1, model.history.length);
    return { predicted, baselinePredicted: experiment.naiveBaseline, lower: predicted - model.residualQuantile, upper: predicted + model.residualQuantile };
  }
  if (model.kind === 'logistic') {
    const probability = predictLogistic({ means: model.means, stds: model.stds, coefficients: model.coefficients, intercept: model.intercept }, [features])[0];
    return { predicted: probability >= 0.5 ? 1 : 0, baselinePredicted: experiment.naiveBaseline, probability };
  }
  const out = predictRegression({
    kind: model.kind, means: model.means, stds: model.stds, coefficients: model.coefficients, intercept: model.intercept,
    residualQuantile: model.residualQuantile, intervalCoverage: 0.8,
  }, [features])[0];
  return { predicted: out.prediction, baselinePredicted: experiment.naiveBaseline, lower: out.lower, upper: out.upper };
}

export interface AppendPredictionsInput {
  experiment: PaperExperiment;
  ledger: LedgerEvent[];
  observations: PaperObservation[];
  runDateKey: string;
  now: string;
  sourceLabel: string;
}

export interface AppendResult { added: number; skipped: number; reasons: string[]; events: Array<PredictionRecord | ScoreRecord> }

/** Appends one forward prediction for each new observation whose data was available on or before the run day. */
export function appendPredictions(input: AppendPredictionsInput): AppendResult {
  const { experiment, ledger, observations, runDateKey, now } = input;
  if (!isDateKey(runDateKey)) throw new Error('Run date must look like YYYY-MM-DD.');
  const existing = new Set(ledger.filter((e): e is PredictionRecord => e.type === 'prediction').map((e) => `${e.experimentId}|${e.dateKey}`));
  const events: PredictionRecord[] = [];
  const reasons: string[] = [];
  let skipped = 0;
  for (const obs of observations) {
    if (!isDateKey(obs.dateKey) || !isDateKey(obs.availableAt)) { skipped++; reasons.push('A row had a date that is not YYYY-MM-DD and was skipped.'); continue; }
    if (obs.dateKey > runDateKey) { skipped++; reasons.push(`${obs.dateKey}: that date is after the run day and cannot be predicted yet.`); continue; }
    if (obs.availableAt > runDateKey) { skipped++; reasons.push(`${obs.dateKey}: its data was not available by ${runDateKey} (available ${obs.availableAt}); skipped to prevent look-ahead.`); continue; }
    const key = `${experiment.id}|${obs.dateKey}`;
    if (existing.has(key) || events.some((e) => e.dateKey === obs.dateKey)) { skipped++; reasons.push(`${obs.dateKey}: already in the ledger for this experiment; no duplicate was added.`); continue; }
    let prediction: FrozenPrediction;
    try { prediction = predictFrozen(experiment, obs.features); } catch (error: any) { skipped++; reasons.push(`${obs.dateKey}: ${String(error?.message ?? error)}`); continue; }
    const record: PredictionRecord = {
      type: 'prediction', id: `${experiment.id}-${obs.dateKey}`, experimentId: experiment.id, protocolId: experiment.protocolId,
      dateKey: obs.dateKey, datasetAsOf: obs.availableAt, dataHash: obs.dataHash ?? '', predicted: prediction.predicted,
      baselinePredicted: prediction.baselinePredicted, source: obs.source ?? input.sourceLabel, createdAt: now,
    };
    if (prediction.lower !== undefined) record.lower = prediction.lower;
    if (prediction.upper !== undefined) record.upper = prediction.upper;
    if (prediction.probability !== undefined) record.probability = prediction.probability;
    events.push(record);
  }
  return { added: events.length, skipped, reasons, events };
}

/** Appends scores for pending predictions only when ground truth is available on or before the scoring day. */
export function appendScores(input: { ledger: LedgerEvent[]; truths: PaperTruth[]; runDateKey: string; now: string; experimentId?: string }): AppendResult {
  const { ledger, truths, runDateKey, now } = input;
  const predictions = ledger.filter((e): e is PredictionRecord => e.type === 'prediction' && (!input.experimentId || e.experimentId === input.experimentId));
  const scored = new Set(ledger.filter((e): e is ScoreRecord => e.type === 'score').map((e) => e.predictionId));
  const events: ScoreRecord[] = [];
  const reasons: string[] = [];
  let skipped = 0;
  for (const truth of truths) {
    if (!Number.isFinite(truth.actual)) { skipped++; reasons.push(`${truth.dateKey}: ground truth is missing or not a number; the prediction stays open.`); continue; }
    if (!isDateKey(truth.availableAt) || truth.availableAt > runDateKey) { skipped++; reasons.push(`${truth.dateKey}: ground truth is not available until ${truth.availableAt}; it was not scored early.`); continue; }
    const matches = predictions.filter((p) => p.dateKey === truth.dateKey && !scored.has(p.id));
    if (!matches.length) { skipped++; reasons.push(`${truth.dateKey}: no open prediction matches this ground truth.`); continue; }
    for (const prediction of matches) {
      const error = prediction.predicted - truth.actual;
      const actualSign = Math.sign(truth.actual); const predictedSign = Math.sign(prediction.predicted);
      events.push({
        type: 'score', id: `score-${prediction.id}`, predictionId: prediction.id, experimentId: prediction.experimentId, dateKey: prediction.dateKey,
        actual: truth.actual, error, absoluteError: Math.abs(error), baselineAbsoluteError: Math.abs(prediction.baselinePredicted - truth.actual),
        directionHit: actualSign === predictedSign, groundTruthAsOf: truth.groundTruthAsOf ?? truth.availableAt, scoredAt: now,
      });
      scored.add(prediction.id);
    }
  }
  return { added: events.length, skipped, reasons, events };
}

export interface LedgerRow { prediction: PredictionRecord; score?: ScoreRecord }
export interface PaperSummary {
  rows: LedgerRow[];
  total: number;
  settled: number;
  pending: number;
  dueToday: number;
  settledToday: number;
  rollingMae?: number;
  rollingRmse?: number;
  baselineRollingMae?: number;
  baselineDelta?: number;
  directionalAccuracy?: number;
  driftAlerts: string[];
}

function round(value: number, digits = 4): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

/** Daily summary: due and settled rows, rolling error over the last 20 settled predictions, baseline delta and drift. */
export function paperSummary(input: { ledger: LedgerEvent[]; dayKey: string; experimentId?: string }): PaperSummary {
  const { ledger, dayKey } = input;
  const scores = new Map(ledger.filter((e): e is ScoreRecord => e.type === 'score').map((s) => [s.predictionId, s]));
  const predictions = ledger.filter((e): e is PredictionRecord => e.type === 'prediction' && (!input.experimentId || e.experimentId === input.experimentId));
  const rows: LedgerRow[] = predictions.map((prediction) => {
    const score = scores.get(prediction.id);
    return score ? { prediction, score } : { prediction };
  }).sort((a, b) => b.prediction.dateKey.localeCompare(a.prediction.dateKey));
  const settledRows = rows.filter((r) => r.score).slice(0, 20);
  const summary: PaperSummary = {
    rows, total: rows.length, settled: rows.filter((r) => r.score).length, pending: rows.filter((r) => !r.score).length,
    dueToday: rows.filter((r) => !r.score && r.prediction.dateKey <= dayKey).length,
    settledToday: rows.filter((r) => r.score?.scoredAt.slice(0, 10) === dayKey).length,
    driftAlerts: [],
  };
  if (!settledRows.length) return summary;
  const abs = settledRows.map((r) => r.score!.absoluteError);
  const baselineAbs = settledRows.map((r) => r.score!.baselineAbsoluteError);
  const sq = settledRows.map((r) => r.score!.error ** 2);
  summary.rollingMae = round(abs.reduce((s, v) => s + v, 0) / abs.length);
  summary.baselineRollingMae = round(baselineAbs.reduce((s, v) => s + v, 0) / baselineAbs.length);
  summary.rollingRmse = round(Math.sqrt(sq.reduce((s, v) => s + v, 0) / sq.length));
  summary.baselineDelta = round(summary.rollingMae - summary.baselineRollingMae);
  summary.directionalAccuracy = round(settledRows.filter((r) => r.score!.directionHit).length / settledRows.length);
  if (settledRows.length >= 5) {
    if (summary.rollingMae > 1.25 * Math.max(1e-9, summary.baselineRollingMae)) summary.driftAlerts.push('Rolling error is more than 25% worse than the frozen naive baseline.');
    if ((summary.directionalAccuracy ?? 0) < 0.4) summary.driftAlerts.push('Directional accuracy is below 40% over the last settled predictions.');
  }
  return summary;
}

function parseTime(value: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return 9 * 60;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

const partsCache = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  const key = timeZone || 'UTC';
  let f = partsCache.get(key);
  if (!f) {
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: key, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch { f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    partsCache.set(key, f);
  }
  return f;
}

/** Local date key (YYYY-MM-DD) and minutes since midnight in the chosen time zone, DST safe. */
export function localTimeParts(now: Date, timeZone: string): { dateKey: string; minutes: number } {
  const parts = formatter(timeZone).formatToParts(now);
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const dateKey = `${get('year')}-${String(get('month')).padStart(2, '0')}-${String(get('day')).padStart(2, '0')}`;
  const hour = get('hour') % 24;
  return { dateKey, minutes: hour * 60 + get('minute') };
}

export function localDateKey(now: Date, timeZone: string): string {
  return localTimeParts(now, timeZone).dateKey;
}

export const backoffMs = (failures: number): number => Math.min(240 * 60_000, 15 * 60_000 * 2 ** Math.max(0, Math.min(4, failures)));

export interface PlanInput { now: Date; schedule: PaperScheduleState; online: boolean; alreadyRunning?: boolean }

/** Decides whether the daily job should run now. Catch-up runs once after missed days; no overlap or backoff bypass. */
export function planPaperRun(input: PlanInput): PaperPlan {
  const { now, schedule, online } = input;
  const local = localTimeParts(now, schedule.timezone);
  const base: PaperPlan = { action: 'skip', reason: '', runDateKey: local.dateKey, catchUp: false };
  if (!schedule.enabled) return { ...base, reason: 'disabled' };
  if (schedule.paused) return { ...base, reason: 'paused by the person' };
  if (input.alreadyRunning) return { ...base, reason: 'another paper-test run is still active' };
  if (!online) {
    const delay = backoffMs(schedule.failures);
    return { ...base, reason: 'offline; waiting for a connection', retryDelayMs: delay, nextRetryAt: new Date(now.getTime() + delay).toISOString() };
  }
  if (schedule.failures > 0 && schedule.nextRetryAt) {
    const retryAt = Date.parse(schedule.nextRetryAt);
    if (Number.isFinite(retryAt) && now.getTime() < retryAt) return { ...base, reason: 'waiting before a retry', nextRetryAt: schedule.nextRetryAt };
  }
  if (schedule.lastRunDateKey === local.dateKey) return { ...base, reason: 'already ran today' };
  if (schedule.lastRunDateKey && schedule.lastRunDateKey < local.dateKey) {
    return { ...base, action: 'run', reason: 'catch-up after missed days (runs once, not once per missed day)', catchUp: true };
  }
  if (local.minutes >= parseTime(schedule.runAtLocal)) {
    return { ...base, action: 'run', reason: schedule.failures > 0 ? 'retry after a failed run' : 'scheduled time reached' };
  }
  return { ...base, reason: `before the scheduled local time ${schedule.runAtLocal}` };
}

export interface RunResultInput {
  schedule: PaperScheduleState;
  plan: PaperPlan;
  now: Date;
  ok: boolean;
  message?: string;
}

/** Records a finished or failed run: success stamps the local day; failure sets a backoff time. */
export function recordPaperRunResult(input: RunResultInput): PaperScheduleState {
  const completedAt = input.now.toISOString();
  if (input.ok) {
    return {
      ...input.schedule, lastRunDateKey: input.plan.runDateKey, lastRunAt: completedAt, failures: 0,
      nextRetryAt: undefined, lastError: undefined,
    };
  }
  const failures = input.schedule.failures + 1;
  return {
    ...input.schedule, failures, nextRetryAt: new Date(input.now.getTime() + backoffMs(input.schedule.failures)).toISOString(),
    lastError: input.message ?? 'The paper-test run failed.',
  };
}

/** Pause or stop switches for the person. Stopping turns the schedule off; pausing keeps it set for later. */
export function setPaperScheduleMode(schedule: PaperScheduleState, mode: 'on' | 'paused' | 'off'): PaperScheduleState {
  if (mode === 'on') return { ...schedule, enabled: true, paused: false, failures: 0, nextRetryAt: undefined, lastError: undefined };
  if (mode === 'paused') return { ...schedule, paused: true };
  return { ...schedule, enabled: false, paused: false };
}

/** Default evaluation config copy for paper-test display. */
export const describePaperOnly = (): string => 'Paper test only. Predictions are simulated and scored later. There is no broker, no order placement, no leverage and no real money.';
