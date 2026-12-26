/** Paper test: frozen models, append-only ledger, scoring only when available, summaries, schedule and time zones. */
import { parseDataset } from '../../../src/hypothesis/dataset';
import { defaultEvalConfig } from '../../../src/hypothesis/protocol';
import { prepareSeries } from '../../../src/hypothesis/evaluate';
import {
  appendPredictions, appendScores, backoffMs, DEFAULT_PAPER_SCHEDULE, describePaperOnly, freezeExperiment, localDateKey,
  localTimeParts, paperSummary, planPaperRun, predictFrozen, recordPaperRunResult, setPaperScheduleMode,
  type LedgerEvent, type PaperExperiment, type PaperObservation, type PaperTruth,
} from '../../../src/hypothesis/paperLedger';
import { parsePaperCsv, filterAvailableObservations } from '../../../src/hypothesis/paperCsv';
import type { BaselineKind, EvalConfig, ParsedDataset } from '../../../src/hypothesis/types';

function pad(n: number): string { return String(n).padStart(2, '0'); }
function monthDate(i: number): string { return `${2020 + Math.floor(i / 12)}-${pad((i % 12) + 1)}-01`; }
function csv(rows: Array<Record<string, string | number>>): string {
  return `${Object.keys(rows[0]).join(',')}\n${rows.map((row) => Object.values(row).join(',')).join('\n')}\n`;
}

function datasetFor(baseline: BaselineKind, rows = 24): ParsedDataset {
  const data: Array<Record<string, string | number>> = [];
  for (let i = 0; i < rows; i++) {
    const spread = i - rows / 2;
    const ret = baseline === 'logistic' ? (spread > 0 ? 1 : 0) : 1 + 0.5 * spread + (i % 3) * 0.1;
    data.push({ date: monthDate(i), spread, available: monthDate(i), ret });
  }
  const parsed = parseDataset({ text: csv(data) });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.dataset;
}

function experimentFor(baseline: BaselineKind, rows = 24): PaperExperiment {
  const dataset = datasetFor(baseline, rows);
  const config: EvalConfig = { ...defaultEvalConfig(dataset, baseline), target: 'ret', features: ['spread'], availabilityColumn: 'available' };
  const series = prepareSeries({ dataset, config, baseline });
  if (!series.ok) throw new Error(series.error);
  return freezeExperiment({
    series, config, trainEnd: Math.floor(rows * 0.6), id: 'paper-1', protocolId: 'proto-1', protocolVersion: 2,
    title: 'Spread test', kind: baseline === 'logistic' ? 'macro' : 'trading', now: '2026-01-01T00:00:00.000Z',
  });
}

const observation = (dateKey: string, features: number[], availableAt = dateKey): PaperObservation => ({ dateKey, availableAt, features });
const truth = (dateKey: string, actual: number, availableAt = dateKey): PaperTruth => ({ dateKey, actual, availableAt });

describe('frozen experiment', () => {
  it('freezes linear, ridge, logistic, naive and moving average models with training error and baseline', () => {
    const ridge = experimentFor('ridge');
    expect(ridge.frozen.kind).toBe('ridge');
    expect(ridge.protocolId).toBe('proto-1');
    expect(ridge.protocolVersion).toBe(2);
    expect(ridge.trainingMae).toBeGreaterThanOrEqual(0);
    expect(ridge.trainingRmse).toBeGreaterThanOrEqual(0);
    expect(ridge.naiveBaseline).toBe(1.6);
    const ridgePred = predictFrozen(ridge, [4]);
    expect(ridgePred.predicted).toBeGreaterThan(2);
    expect(ridgePred.lower).toBeLessThanOrEqual(ridgePred.predicted);
    expect(ridgePred.upper).toBeGreaterThanOrEqual(ridgePred.predicted);

    const linear = experimentFor('linear');
    expect(linear.frozen.kind).toBe('linear');
    const linearPrediction = predictFrozen(linear, [0]);
    expect(linearPrediction).toMatchObject({ lower: expect.any(Number), upper: expect.any(Number) });
    expect(Number(linearPrediction.lower)).toBeLessThan(Number(linearPrediction.upper));

    const naive = experimentFor('naive');
    expect(naive.frozen).toMatchObject({ kind: 'naive', lastValue: 1.6 });
    expect(predictFrozen(naive, [99]).predicted).toBe(1.6);

    const moving = experimentFor('moving_average');
    expect(moving.frozen.kind).toBe('moving_average');
    expect(predictFrozen(moving, [99]).predicted).toBeCloseTo((0.7 + 1 + 1.6) / 3, 6);

    const logistic = experimentFor('logistic');
    expect(logistic.frozen.kind).toBe('logistic');
    expect(logistic.naiveBaseline).toBe(0);
    const positive = predictFrozen(logistic, [8]);
    expect(positive.predicted).toBe(1);
    expect(positive.probability).toBeGreaterThan(0.5);
    expect(predictFrozen(logistic, [-8]).predicted).toBe(0);
    expect(() => predictFrozen(ridge, [1, 2])).toThrow(/1 finite feature values/);
    expect(() => predictFrozen(ridge, [Number.NaN])).toThrow(/finite/);
    expect(describePaperOnly()).toMatch(/no broker/i);
  });
});

describe('append-only predictions and scores', () => {
  const exp = experimentFor('ridge');
  const now = '2026-01-05T09:00:00.000Z';

  it('appends only new, available observations and never mutates the old ledger', () => {
    const ledger: LedgerEvent[] = [];
    const obs = [observation('2026-01-02', [1]), observation('2026-01-02', [1]), observation('2026-01-03', [2], '2026-01-06'), observation('2026-01-09', [3]), observation('bad', [1])];
    const made = appendPredictions({ experiment: exp, ledger, observations: obs, runDateKey: '2026-01-05', now, sourceLabel: 'manual' });
    expect(made.added).toBe(1);
    expect(made.skipped).toBe(4);
    expect(made.events[0]).toMatchObject({ type: 'prediction', experimentId: 'paper-1', dateKey: '2026-01-02', datasetAsOf: '2026-01-02', source: 'manual', createdAt: now });
    expect((made.events[0] as any).lower).toBeDefined();
    expect(ledger).toHaveLength(0);
    expect(made.reasons.join(' ')).toMatch(/already in the ledger/);
    expect(made.reasons.join(' ')).toMatch(/not available by 2026-01-05/);
    expect(made.reasons.join(' ')).toMatch(/after the run day/);
    expect(made.reasons.join(' ')).toMatch(/not YYYY-MM-DD/);

    const ledgerWith = [...ledger, ...made.events];
    const again = appendPredictions({ experiment: exp, ledger: ledgerWith, observations: [observation('2026-01-02', [1])], runDateKey: '2026-01-05', now, sourceLabel: 'manual' });
    expect(again.added).toBe(0);
    expect(again.reasons[0]).toMatch(/already in the ledger/);
    expect(() => appendPredictions({ experiment: exp, ledger, observations: [], runDateKey: '05-01-2026', now, sourceLabel: 'x' })).toThrow(/YYYY-MM-DD/);

    const badFeature = appendPredictions({ experiment: exp, ledger, observations: [{ dateKey: '2026-01-04', availableAt: '2026-01-04', features: [] }], runDateKey: '2026-01-05', now, sourceLabel: 'x' });
    expect(badFeature.added).toBe(0);
    expect(badFeature.reasons[0]).toMatch(/needs 1 finite feature/);
  });

  it('scores only when ground truth is available and only once, and keeps missing values open', () => {
    const made = appendPredictions({ experiment: exp, ledger: [], observations: [observation('2026-01-02', [1]), observation('2026-01-03', [2])], runDateKey: '2026-01-05', now, sourceLabel: 'manual' });
    const ledger = [...made.events];
    const early = appendScores({ ledger, truths: [truth('2026-01-02', 2, '2026-02-01')], runDateKey: '2026-01-10', now });
    expect(early.added).toBe(0);
    expect(early.reasons[0]).toMatch(/not available until 2026-02-01/);
    const missing = appendScores({ ledger, truths: [{ dateKey: '2026-01-02', actual: Number.NaN, availableAt: '2026-01-02' }], runDateKey: '2026-01-10', now });
    expect(missing.added).toBe(0);
    expect(missing.reasons[0]).toMatch(/stays open/);
    const unmatched = appendScores({ ledger, truths: [truth('2026-01-09', 1)], runDateKey: '2026-01-10', now });
    expect(unmatched.added).toBe(0);
    expect(unmatched.reasons[0]).toMatch(/no open prediction/);

    const scored = appendScores({ ledger, truths: [truth('2026-01-02', 2), truth('2026-01-03', 3.5, '2026-01-06')], runDateKey: '2026-01-10', now, experimentId: 'paper-1' });
    expect(scored.added).toBe(2);
    expect(scored.events[0]).toMatchObject({ type: 'score', predictionId: 'paper-1-2026-01-02', dateKey: '2026-01-02', actual: 2, directionHit: true, scoredAt: now });
    const predicted = (ledger[0] as any).predicted;
    expect((scored.events[0] as any).absoluteError).toBeCloseTo(Math.abs(predicted - 2), 10);
    expect((scored.events[0] as any).baselineAbsoluteError).toBeCloseTo(Math.abs(exp.naiveBaseline - 2), 10);
    const both = [...ledger, ...scored.events];
    const duplicate = appendScores({ ledger: both, truths: [truth('2026-01-02', 2)], runDateKey: '2026-01-11', now });
    expect(duplicate.added).toBe(0);
    expect(duplicate.reasons[0]).toMatch(/no open prediction/);
  });
});

describe('daily summary', () => {
  const prediction = (dateKey: string, predicted: number, baseline = 0.1): any => ({
    type: 'prediction', id: `p-${dateKey}`, experimentId: 'e1', protocolId: 'p1', dateKey, datasetAsOf: dateKey, dataHash: 'h',
    predicted, baselinePredicted: baseline, source: 'test', createdAt: `${dateKey}T09:00:00.000Z`,
  });
  const score = (dateKey: string, actual: number, predicted: number, baseline = 0.1, scoredAt = `${dateKey}T10:00:00.000Z`): any => ({
    type: 'score', id: `s-${dateKey}`, predictionId: `p-${dateKey}`, experimentId: 'e1', dateKey, actual, error: predicted - actual,
    absoluteError: Math.abs(predicted - actual), baselineAbsoluteError: Math.abs(baseline - actual),
    directionHit: Math.sign(predicted) === Math.sign(actual), groundTruthAsOf: dateKey, scoredAt,
  });

  it('counts due, pending and settled rows and computes rolling error, baseline delta and drift alerts', () => {
    const empty = paperSummary({ ledger: [], dayKey: '2026-01-10' });
    expect(empty).toMatchObject({ total: 0, settled: 0, pending: 0, dueToday: 0, settledToday: 0, driftAlerts: [] });
    expect(empty.rollingMae).toBeUndefined();

    const ledger: LedgerEvent[] = [prediction('2026-01-02', 0.2), prediction('2026-01-03', 0.2), prediction('2026-01-11', 0.2)];
    const summary = paperSummary({ ledger, dayKey: '2026-01-10' });
    expect(summary).toMatchObject({ total: 3, pending: 3, settled: 0, dueToday: 2, settledToday: 0 });
    expect(summary.rows[0].prediction.dateKey).toBe('2026-01-11');

    const settledLedger: LedgerEvent[] = [];
    for (let i = 1; i <= 6; i++) {
      const day = `2026-01-0${i}`;
      settledLedger.push(prediction(day, 0.2), score(day, 0.2, 0.2));
    }
    const good = paperSummary({ ledger: settledLedger, dayKey: '2026-01-06', experimentId: 'e1' });
    expect(good).toMatchObject({ total: 6, settled: 6, pending: 0, settledToday: 1 });
    expect(good.rollingMae).toBe(0);
    expect(good.baselineRollingMae).toBe(0.1);
    expect(good.baselineDelta).toBe(-0.1);
    expect(good.directionalAccuracy).toBe(1);
    expect(good.driftAlerts).toEqual([]);

    const drifted: LedgerEvent[] = [];
    for (let i = 1; i <= 6; i++) {
      const day = `2026-01-0${i}`;
      drifted.push(prediction(day, -0.5, 0.1), score(day, 0.2, -0.5, 0.1));
    }
    const bad = paperSummary({ ledger: drifted, dayKey: '2026-01-06' });
    expect(bad.rollingMae).toBeGreaterThan(bad.baselineRollingMae ?? 0);
    expect(bad.driftAlerts.join(' ')).toMatch(/worse than the frozen naive baseline/);
    expect(bad.driftAlerts.join(' ')).toMatch(/below 40%/);
    expect(paperSummary({ ledger: drifted, dayKey: '2026-01-06', experimentId: 'other' }).total).toBe(0);
  });
});

describe('schedule planning and time zones', () => {
  const schedule = { ...DEFAULT_PAPER_SCHEDULE, enabled: true, timezone: 'UTC', runAtLocal: '09:00' };
  const at = (iso: string): Date => new Date(iso);

  it('runs at the local time, skips repeats, pauses, overlaps, offline runs with backoff and failed retries', () => {
    expect(planPaperRun({ now: at('2026-01-10T08:59:00Z'), schedule, online: true })).toMatchObject({ action: 'skip', reason: expect.stringMatching(/before the scheduled/) });
    expect(planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule, online: true })).toMatchObject({ action: 'run', catchUp: false, runDateKey: '2026-01-10' });
    expect(planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...schedule, lastRunDateKey: '2026-01-10' }, online: true })).toMatchObject({ action: 'skip', reason: 'already ran today' });
    expect(planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...schedule, enabled: false }, online: true })).toMatchObject({ action: 'skip', reason: 'disabled' });
    expect(planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...schedule, paused: true }, online: true })).toMatchObject({ action: 'skip', reason: 'paused by the person' });
    expect(planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule, online: true, alreadyRunning: true })).toMatchObject({ action: 'skip', reason: expect.stringMatching(/still active/) });
    const offline = planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...schedule, failures: 2 }, online: false });
    expect(offline.action).toBe('skip');
    expect(offline.nextRetryAt).toBe(new Date(at('2026-01-10T09:00:00Z').getTime() + backoffMs(2)).toISOString());
    expect(backoffMs(0)).toBe(15 * 60_000);
    expect(backoffMs(10)).toBe(240 * 60_000);
    expect(planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...schedule, failures: 1, nextRetryAt: '2026-01-10T09:15:00Z' }, online: true })).toMatchObject({ action: 'skip', reason: 'waiting before a retry' });
    expect(planPaperRun({ now: at('2026-01-10T09:20:00Z'), schedule: { ...schedule, failures: 1, nextRetryAt: '2026-01-10T09:15:00Z' }, online: true })).toMatchObject({ action: 'run', reason: 'retry after a failed run' });
  });

  it('catches up once after missed days, even before the scheduled time', () => {
    const missed = planPaperRun({ now: at('2026-01-15T05:00:00Z'), schedule: { ...schedule, lastRunDateKey: '2026-01-08' }, online: true });
    expect(missed).toMatchObject({ action: 'run', catchUp: true, runDateKey: '2026-01-15' });
    expect(missed.reason).toMatch(/runs once/);
    const first = planPaperRun({ now: at('2026-01-15T05:00:00Z'), schedule: { ...schedule, lastRunDateKey: undefined }, online: true });
    expect(first.action).toBe('skip');
  });

  it('handles DST and named time zones without shifting the local day', () => {
    expect(localTimeParts(at('2026-07-15T13:00:00Z'), 'America/New_York')).toEqual({ dateKey: '2026-07-15', minutes: 9 * 60 });
    expect(localTimeParts(at('2026-01-15T14:00:00Z'), 'America/New_York')).toEqual({ dateKey: '2026-01-15', minutes: 9 * 60 });
    expect(localTimeParts(at('2026-03-08T12:00:00Z'), 'America/New_York')).toEqual({ dateKey: '2026-03-08', minutes: 8 * 60 });
    expect(localDateKey(at('2026-03-09T03:30:00Z'), 'America/New_York')).toBe('2026-03-08');
    expect(localTimeParts(at('2026-07-15T13:00:00Z'), 'Not/AZone')).toEqual({ dateKey: '2026-07-15', minutes: 13 * 60 });
    const ny = { ...schedule, timezone: 'America/New_York' };
    expect(planPaperRun({ now: at('2026-07-15T13:00:00Z'), schedule: ny, online: true })).toMatchObject({ action: 'run', runDateKey: '2026-07-15' });
    expect(planPaperRun({ now: at('2026-01-15T13:59:00Z'), schedule: ny, online: true }).action).toBe('skip');
  });

  it('records success and failure, and supports pause, resume and stop', () => {
    const plan = planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule, online: true });
    const done = recordPaperRunResult({ schedule: { ...schedule, failures: 2, lastError: 'old' }, plan, now: at('2026-01-10T09:01:00Z'), ok: true });
    expect(done).toMatchObject({ lastRunDateKey: '2026-01-10', lastRunAt: '2026-01-10T09:01:00.000Z', failures: 0 });
    expect(done.nextRetryAt).toBeUndefined();
    expect(done.lastError).toBeUndefined();
    const failed = recordPaperRunResult({ schedule: { ...schedule, failures: 0 }, plan, now: at('2026-01-10T09:01:00Z'), ok: false, message: 'disk full' });
    expect(failed).toMatchObject({ failures: 1, nextRetryAt: '2026-01-10T09:16:00.000Z', lastError: 'disk full' });
    expect(failed.lastRunDateKey).toBeUndefined();
    const failedDefault = recordPaperRunResult({ schedule: { ...schedule, failures: 0 }, plan, now: at('2026-01-10T09:01:00Z'), ok: false });
    expect(failedDefault.lastError).toMatch(/failed/);
    expect(setPaperScheduleMode({ ...schedule, paused: true, failures: 3, lastError: 'x' }, 'on')).toMatchObject({ enabled: true, paused: false, failures: 0 });
    expect(setPaperScheduleMode(schedule, 'paused')).toMatchObject({ enabled: true, paused: true });
    expect(setPaperScheduleMode(schedule, 'off')).toMatchObject({ enabled: false, paused: false });
  });
});

describe('paper CSV helpers', () => {
  const exp = experimentFor('ridge');
  it('parses observations and truths with dates, availability and missing values', () => {
    const obs = parsePaperCsv({ text: 'date,available,spread\n2026-01-02,2026-01-02,1.5\n2026-01-03,2026-01-05,2\nbad,2026-01-05,2.5\n', experiment: exp, kind: 'observations', now: '2026-01-10T00:00:00Z' });
    expect(obs.ok).toBe(true);
    expect(obs.rows).toHaveLength(2);
    expect(obs.rows[0]).toMatchObject({ dateKey: '2026-01-02', availableAt: '2026-01-02', features: [1.5] });
    expect(obs.reasons).toHaveLength(1);
    expect(obs.source).toBe('Pasted CSV');
    const filtered = filterAvailableObservations(obs.rows as PaperObservation[], '2026-01-03');
    expect(filtered.map((r) => r.dateKey)).toEqual(['2026-01-02']);
    // A blank availability cell is refused instead of being treated as available on the row date.
    const missingAvail = parsePaperCsv({ text: 'date,available,spread\n2026-01-04,,2\n', experiment: exp, kind: 'observations' });
    expect(missingAvail.ok).toBe(true);
    expect(missingAvail.rows).toHaveLength(0);
    expect(missingAvail.reasons.join(' ')).toMatch(/availability date is missing/);

    expect(parsePaperCsv({ text: '', experiment: exp, kind: 'observations' }).ok).toBe(false);
    expect(parsePaperCsv({ text: 'date,m\n2026-01-02,3\n', experiment: exp, kind: 'observations' }).ok).toBe(false);
    expect(parsePaperCsv({ text: 'spread,x\n1,a\n', experiment: exp, kind: 'truths' }).error).toMatch(/date column/);
    expect(parsePaperCsv({ text: 'date,spread\n2026-01-02,1\n', experiment: exp, kind: 'truths' }).error).toMatch(/numeric column named "ret"/);

    const truths = parsePaperCsv({ text: 'date,available,ret\n2026-01-02,2026-01-10,2.5\n2026-01-03,2026-01-11,NA\n2026-01-04,2026-01-11,3\n', experiment: exp, kind: 'truths' });
    expect(truths.ok).toBe(true);
    expect(truths.rows).toHaveLength(2);
    expect(truths.rows[0]).toEqual({ dateKey: '2026-01-02', actual: 2.5, availableAt: '2026-01-10' });
    expect(truths.rows[1]).toEqual({ dateKey: '2026-01-04', actual: 3, availableAt: '2026-01-11' });
    expect(truths.reasons).toHaveLength(1);
  });
});
