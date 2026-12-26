/** Hypothesis Lab evaluation: splits, walk-forward, leakage, metrics, paper backtest, manifest and reproducibility. */
import { parseDataset } from '../../../src/hypothesis/dataset';
import { defaultEvalConfig, lockProtocol } from '../../../src/hypothesis/protocol';
import { evaluateHypothesis, prepareSeries, reproduceEvaluation } from '../../../src/hypothesis/evaluate';
import type { EvalConfig, ParsedDataset, Protocol, ProtocolDraft } from '../../../src/hypothesis/types';

const DRAFT: ProtocolDraft = {
  title: 'Spread test', kind: 'trading', hypothesis: 'Higher spread predicts higher next-month return.', prediction: 'Ridge beats naive and buy-and-hold after costs.',
  population: 'Broad index monthly', timePeriod: '2020 to 2025', dataSources: 'Own CSV, CC0', baseline: 'ridge', successCriteria: 'Holdout RMSE below naive and net paper return above buy-and-hold.',
};

function locked(draft: Partial<ProtocolDraft> = {}): Protocol {
  const result = lockProtocol({ draft: { ...DRAFT, ...draft }, now: '2026-01-01T00:00:00.000Z' });
  if (!result.ok) throw new Error(result.error);
  return result.protocol;
}

function pad(n: number): string { return String(n).padStart(2, '0'); }
function monthDate(i: number): string {
  const year = 2020 + Math.floor(i / 12);
  const month = (i % 12) + 1;
  return `${year}-${pad(month)}-01`;
}

function csv(rows: Array<Record<string, string | number>>): string {
  const header = Object.keys(rows[0]).join(',');
  return `${header}\n${rows.map((row) => Object.values(row).join(',')).join('\n')}\n`;
}

function tradingDataset(rows = 60): ParsedDataset {
  const data: Array<Record<string, string | number>> = [];
  for (let i = 0; i < rows; i++) {
    const spread = Math.sin(i * 0.7) + i * 0.01;
    const momentum = Math.cos(i * 0.4);
    const ret = 0.002 + (spread > 0 ? 0.012 : -0.011) + 0.0007 * Math.sin(i * 2.3);
    data.push({ date: monthDate(i), spread: spread.toFixed(4), momentum: momentum.toFixed(4), ret: ret.toFixed(5), available: monthDate(i) });
  }
  const parsed = parseDataset({ text: csv(data), source: { source: 'Own test file', license: 'CC0', asOf: '2026-01-01', revision: 'r1' }, now: '2026-01-01T00:00:00Z' });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.dataset;
}

function eventDataset(rows = 50): ParsedDataset {
  const data: Array<Record<string, string | number>> = [];
  for (let i = 0; i < rows; i++) {
    const signal = i % 2 === 0 ? 1 + (i % 5) * 0.1 : -1 - (i % 5) * 0.1;
    data.push({ date: monthDate(i), signal: signal.toFixed(3), event: signal > 0 ? 1 : 0 });
  }
  const parsed = parseDataset({ text: csv(data) });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.dataset;
}

function configFor(dataset: ParsedDataset, patch: Partial<EvalConfig> = {}): EvalConfig {
  return { ...defaultEvalConfig(dataset, 'ridge'), target: 'ret', features: ['spread', 'momentum'], availabilityColumn: 'available', ...patch };
}

describe('prepareSeries and leakage checks', () => {
  it('sorts out-of-order rows, refuses future availability, missing availability and future-named features', () => {
    const dataset = tradingDataset(12);
    const config = configFor(dataset);
    const series = prepareSeries({ dataset, config, baseline: 'ridge' });
    expect(series.ok).toBe(true);
    expect(series.rows[0].date).toBe('2020-01-01');
    expect(series.rows[11].date).toBe('2020-12-01');

    const leakyRows = [...dataset.rows];
    leakyRows[3] = { ...leakyRows[3], available: '2020-06-01' };
    const leaky = {
      ...dataset, rows: leakyRows,
      columns: dataset.columns.map((c) => (c.name === 'available' ? { ...c, missing: 0 } : c)),
    };
    expect(prepareSeries({ dataset: leaky, config, baseline: 'ridge' })).toMatchObject({ ok: false, error: /Future-data leak/ });

    const missingAvail = [...dataset.rows];
    missingAvail[2] = { ...missingAvail[2], available: null };
    const noAvail = prepareSeries({ dataset: { ...dataset, rows: missingAvail }, config, baseline: 'ridge' });
    expect(noAvail.ok).toBe(false);
    expect(noAvail.error).toMatch(/no availability date/);

    const unsorted = [...dataset.rows].reverse();
    const sorted = prepareSeries({ dataset: { ...dataset, rows: unsorted }, config, baseline: 'ridge' });
    expect(sorted.ok).toBe(true);
    expect(sorted.warnings.join(' ')).toMatch(/sorted oldest first/);
    expect(sorted.rows[0].date).toBe('2020-01-01');

    expect(prepareSeries({ dataset, config: { ...config, dateColumn: undefined }, baseline: 'ridge' }).warnings.join(' ')).toMatch(/file order as time order/);

    const futureConfig = { ...config, features: ['spread', 'future_ret'] };
    const withFuture = parseDataset({ text: 'date,spread,future_ret,ret\n2024-01-01,1,2,0.1\n2024-02-01,2,3,0.2\n' });
    expect(withFuture.ok).toBe(true);
    if (withFuture.ok) expect(prepareSeries({ dataset: withFuture.dataset, config: futureConfig, baseline: 'ridge' }).error).toMatch(/future information/);
  });

  it('drops missing cells, requires enough rows and enforces 0/1 for logistic events', () => {
    const dataset = tradingDataset(15);
    const rows = dataset.rows.map((row, i) => (i === 4 ? { ...row, spread: null } : row));
    const series = prepareSeries({ dataset: { ...dataset, rows }, config: configFor(dataset), baseline: 'ridge' });
    expect(series.ok).toBe(true);
    expect(series.warnings.join(' ')).toMatch(/1 rows had a missing/);
    const tiny = prepareSeries({ dataset: tradingDataset(5), config: configFor(dataset), baseline: 'ridge' });
    expect(tiny.ok).toBe(false);
    expect(tiny.error).toMatch(/usable rows remain/);

    const event = eventDataset(30);
    const logisticConfig = defaultEvalConfig(event, 'logistic');
    expect(prepareSeries({ dataset: event, config: { ...logisticConfig, target: 'event', features: ['signal'] }, baseline: 'logistic' }).ok).toBe(true);
    const badEvent = parseDataset({ text: 'date,signal,event\n2024-01-01,1,0\n2024-02-01,2,2\n2024-03-01,3,1\n' });
    expect(badEvent.ok).toBe(true);
    if (badEvent.ok) expect(prepareSeries({ dataset: badEvent.dataset, config: { ...defaultEvalConfig(badEvent.dataset, 'logistic'), target: 'event', features: ['signal'] }, baseline: 'logistic' }).error).toMatch(/only 0 and 1/);
  });
});

describe('evaluateHypothesis', () => {
  it('runs a ridge hypothesis with train, validation and holdout splits, manifest, report and paper backtest', () => {
    const dataset = tradingDataset();
    const config = configFor(dataset);
    const protocol = locked();
    const result = evaluateHypothesis({ dataset, protocol, config, now: '2026-01-02T00:00:00.000Z', platform: 'test 1', appVersion: '1.2.3' });
    expect(result.ok).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.targetKind).toBe('regression');
    expect(result.splits.map((s) => s.name)).toEqual(['train', 'validation', 'holdout']);
    expect(result.splits[0].predictions.length).toBe(36);
    expect(result.splits[1].predictions.length).toBe(12);
    expect(result.splits[2].predictions.length).toBe(12);
    const holdout = result.splits[2];
    expect(holdout.regression?.count).toBe(12);
    expect(holdout.regression?.rmse).toBeGreaterThanOrEqual(0);
    expect(holdout.regression?.intervalCoverage).toBeGreaterThanOrEqual(0);
    expect(holdout.predictions[0].lower).toBeLessThanOrEqual(holdout.predictions[0].predicted);
    expect(holdout.predictions[0].upper).toBeGreaterThanOrEqual(holdout.predictions[0].predicted);
    expect(holdout.predictions[0].date).toBe('2024-01-01');
    expect(result.trading?.periods).toBe(12);
    expect(result.sensitivity.map((r) => r.label)).toEqual(expect.arrayContaining(['Paper return at your costs', 'Paper return with doubled costs', 'Paper return with zero costs', 'Buy-and-hold benchmark return']));
    expect(result.warnings.join(' ')).toMatch(/Paper trading only/);
    expect(result.warnings.join(' ')).toMatch(/No order was sent/);
    expect(result.warnings.join(' ')).toMatch(/Multiple-testing caution/);
    expect(result.warnings.join(' ')).toMatch(/Survivorship caution/);
    expect(result.manifest).toMatchObject({ protocolId: protocol.id, protocolVersion: 1, baseline: 'ridge', rowCount: 60, appVersion: '1.2.3', platform: 'test 1', evaluatedAt: '2026-01-02T00:00:00.000Z' });
    expect(result.manifest?.dataHash).toBe(dataset.hash);
    expect(result.manifest?.source.license).toBe('CC0');
    expect(result.report).toMatch(/# Spread test/);
    expect(result.report).toMatch(/PAPER TRADING ONLY/);
    expect(result.report).toMatch(/Reproducibility manifest/);
    expect(result.report).toMatch(/A failed hypothesis is a valid result/);
    expect(JSON.stringify(result)).not.toMatch(/brokerage|apiKey|accessToken/i);
    expect(typeof result.failedHypothesis).toBe('boolean');
  });

  it('rejects unlocked or changed protocols, bad config and impossible splits', () => {
    const dataset = tradingDataset();
    const config = configFor(dataset);
    expect(evaluateHypothesis({ dataset, protocol: { ...locked(), lockedAt: '' }, config }).error).toMatch(/Lock the research protocol/i);
    expect(evaluateHypothesis({ dataset, protocol: { ...locked(), title: '' }, config }).error).toMatch(/Lock the research protocol/i);
    expect(evaluateHypothesis({ dataset, protocol: locked(), config: { ...config, target: '' } }).error).toMatch(/Pick a target column/);
    expect(evaluateHypothesis({ dataset, protocol: locked(), config: { ...config, trainFraction: 0.6, validationFraction: 0.39 } }).error).toMatch(/holdout part/);
    expect(evaluateHypothesis({ dataset, protocol: locked(), config: { ...config, trainFraction: 0.05, validationFraction: 0.1 } }).error).toMatch(/training part/);
    expect(evaluateHypothesis({ dataset, protocol: locked(), config: { ...config, trainFraction: 0.6, validationFraction: 0.02 } }).error).toMatch(/validation part/);
    const noHoldout = evaluateHypothesis({ dataset, protocol: locked(), config: { ...config, trainFraction: 0.6, validationFraction: 0 } });
    expect(noHoldout.ok).toBe(true);
    expect(noHoldout.splits.map((s) => s.name)).toEqual(['train', 'holdout']);
    const singular = evaluateHypothesis({ dataset: tradingDataset(10), protocol: locked(), config: configFor(dataset, { features: ['spread', 'spread'], trainFraction: 0.6, validationFraction: 0.2 }) });
    expect(singular.ok).toBe(false);
  });

  it('runs naive, moving average and linear without walk-forward, and reports a failed hypothesis honestly', () => {
    const dataset = tradingDataset();
    const base = configFor(dataset);
    for (const baseline of ['naive', 'moving_average', 'linear'] as const) {
      const result = evaluateHypothesis({ dataset, protocol: locked({ baseline }), config: { ...base, baseline, walkForward: false, movingAverageWindow: 2 } });
      expect(result.ok).toBe(true);
      expect(result.baseline).toBe(baseline);
      expect(result.splits[2].predictions.length).toBe(12);
      expect(result.sensitivity.some((r) => r.label === 'Naive holdout RMSE')).toBe(true);
    }
    // Random walk target: model cannot beat naive, so the failed flag is true and a warning explains it.
    const random = Array.from({ length: 50 }, (_, i) => ({ date: monthDate(i), x: ((i * 37) % 11) / 10, y: ((i * 53) % 13) / 100 }));
    const parsed = parseDataset({ text: csv(random) });
    if (!parsed.ok) throw new Error(parsed.error);
    const failed = evaluateHypothesis({ dataset: parsed.dataset, protocol: locked({ kind: 'macro', baseline: 'ridge' }), config: { ...defaultEvalConfig(parsed.dataset, 'ridge'), target: 'y', features: ['x'], walkForward: false } });
    expect(failed.ok).toBe(true);
    expect(failed.failedHypothesis).toBe(true);
    expect(failed.report).toMatch(/failed hypothesis/i);
    expect(failed.warnings.join(' ')).toMatch(/did not beat the stated baseline/);
    expect(failed.trading).toBeUndefined();
  });

  it('runs logistic classification with probability metrics and holdout accuracy', () => {
    const dataset = eventDataset();
    const config: EvalConfig = { ...defaultEvalConfig(dataset, 'logistic'), target: 'event', features: ['signal'], dateColumn: 'date', walkForward: true };
    const result = evaluateHypothesis({ dataset, protocol: locked({ kind: 'macro', baseline: 'logistic' }), config });
    expect(result.ok).toBe(true);
    expect(result.targetKind).toBe('classification');
    expect(result.trading).toBeUndefined();
    const holdout = result.splits[2];
    expect(holdout.classification?.accuracy).toBeGreaterThan(0.8);
    expect(holdout.classification?.brierScore).toBeLessThan(0.2);
    expect(holdout.predictions[0].probability).toBeGreaterThan(0.5);
    expect(result.sensitivity.map((r) => r.label)).toEqual(expect.arrayContaining(['Holdout accuracy', 'Holdout Brier score']));
    expect(result.report).toMatch(/Accuracy/);
  });

  it('retrains in walk-forward mode using earlier rows only and reports walk-forward blocks', () => {
    const dataset = tradingDataset();
    const config = configFor(dataset);
    const result = evaluateHypothesis({ dataset, protocol: locked(), config: { ...config, walkForward: true }, now: '2026-01-01T00:00:00Z' });
    expect(result.ok).toBe(true);
    // First holdout prediction is made from rows before it; changing a later row must not change it.
    const changed = dataset.rows.map((row, i) => (i >= 48 ? { ...row, ret: 0.5 } : row));
    const result2 = evaluateHypothesis({ dataset: { ...dataset, rows: changed, hash: 'changed' }, protocol: locked(), config: { ...config, walkForward: true }, now: '2026-01-01T00:00:00Z' });
    expect(result2.splits[2].predictions[0].predicted).toBeCloseTo(result.splits[2].predictions[0].predicted, 10);
  });
});

describe('reproducibility', () => {
  it('reproduces the same result, and names changed data, protocol or settings', () => {
    const dataset = tradingDataset();
    const protocol = locked();
    const config = configFor(dataset);
    const stored = evaluateHypothesis({ dataset, protocol, config, now: '2026-01-02T00:00:00.000Z', platform: 'test 1' });
    expect(reproduceEvaluation({ dataset, protocol, config, stored })).toMatchObject({ reproducible: true, differences: [] });

    const other = tradingDataset(59);
    expect(reproduceEvaluation({ dataset: other, protocol, config, stored }).differences.join(' ')).toMatch(/data hash changed/i);
    const revised = locked({ prediction: 'Different.' });
    expect(reproduceEvaluation({ dataset, protocol: revised, config, stored }).differences.join(' ')).toMatch(/protocol or version changed/i);
    expect(reproduceEvaluation({ dataset, protocol, config: { ...config, ridgeAlpha: 9 }, stored }).differences.join(' ')).toMatch(/settings changed/i);
    expect(reproduceEvaluation({ dataset, protocol, config, stored: { ...stored, sensitivity: [] } }).differences.join(' ')).toMatch(/do not match/);
    expect(reproduceEvaluation({ dataset, protocol, config, stored: { ...stored, manifest: undefined } }).differences.join(' ')).toMatch(/no manifest/);
    const badStored = { ...stored, manifest: stored.manifest ? { ...stored.manifest, config: { ...config, features: [] } } : undefined };
    expect(reproduceEvaluation({ dataset, protocol, config, stored: badStored }).differences.join(' ')).toMatch(/settings changed/);
  });

  it('keeps every prediction tied to its original row index', () => {
    const dataset = tradingDataset(20);
    const config = configFor(dataset);
    const result = evaluateHypothesis({ dataset, protocol: locked(), config });
    expect(result.ok).toBe(true);
    const all = result.splits.flatMap((s) => s.predictions.map((p) => p.index));
    expect(all).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});
