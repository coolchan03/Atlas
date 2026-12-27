/** Plain-English report and manifest text for Hypothesis Lab runs. Pure. */
import { BASELINE_LABELS } from './templates';
import type { EvalConfig, EvaluationResult, ParsedDataset, Protocol, ResearchManifest, SensitivityRow, SplitReport } from './types';

const fmt = (value: number | undefined, digits = 4): string => (value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
const pct = (value: number | undefined, digits = 1): string => (value === undefined || !Number.isFinite(value) ? 'n/a' : `${(value * 100).toFixed(digits)}%`);

export function manifestText(manifest: ResearchManifest): string {
  const lines = [
    `Protocol: ${manifest.protocolId} (version ${manifest.protocolVersion})`,
    `Baseline: ${manifest.baseline}`,
    `Data hash (SHA-256): ${manifest.dataHash}`,
    `Usable rows: ${manifest.rowCount}`,
    `Target: ${manifest.config.target}; features: ${manifest.config.features.join(', ') || '(none)'}`,
    `Split shares: train ${manifest.config.trainFraction}, validation ${manifest.config.validationFraction}, rest holdout`,
    `Walk-forward retraining: ${manifest.config.walkForward ? 'on' : 'off'}; moving average window: ${manifest.config.movingAverageWindow}`,
    `Ridge penalty: ${manifest.config.ridgeAlpha}; costs: ${manifest.config.costBps} bps; slippage: ${manifest.config.slippageBps} bps`,
    `Source: ${manifest.source.source}; license: ${manifest.source.license || 'not recorded'}; as-of: ${manifest.source.asOf || 'not recorded'}; revision: ${manifest.source.revision || 'not recorded'}`,
    `App ${manifest.appVersion}; engine ${manifest.engineVersion}; platform ${manifest.platform}`,
    `Evaluated at: ${manifest.evaluatedAt}`,
  ];
  return lines.join('\n');
}

function splitLines(split: SplitReport): string[] {
  const lines = [`${split.name.toUpperCase()} (${split.predictions.length} rows)`];
  if (split.regression) {
    const r = split.regression;
    lines.push(`  MAE ${fmt(r.mae)} | RMSE ${fmt(r.rmse)} | MAPE ${r.mape === undefined ? 'n/a' : `${(r.mape * 100).toFixed(2)}%`}`);
    lines.push(`  Directional accuracy ${pct(r.directionalAccuracy)} | 80% interval coverage ${pct(r.intervalCoverage)} | mean width ${fmt(r.meanIntervalWidth)}`);
  }
  if (split.classification) {
    const c = split.classification;
    lines.push(`  Accuracy ${pct(c.accuracy)} | Brier score ${fmt(c.brierScore)} | calibration error ${fmt(c.calibrationError)}`);
    lines.push(`  Actual positive rate ${pct(c.positiveRate)} | predicted positive rate ${pct(c.predictedPositiveRate)}`);
  }
  return lines;
}

function sensitivityLine(row: SensitivityRow): string {
  if (row.netReturn !== undefined) return `- ${row.label}: ${pct(row.netReturn, 2)}`;
  if (row.rmse !== undefined) return `- ${row.label}: ${fmt(row.rmse)}`;
  return `- ${row.label}: ${fmt(row.value)}${row.unit && row.unit !== 'share' ? ` (${row.unit})` : row.unit === 'share' ? ` (${pct(row.value)})` : ''}`;
}

function tradingLines(result: EvaluationResult): string[] {
  const t = result.trading;
  if (!t) return [];
  return [
    'PAPER TRADING ONLY (no order was placed, no broker is connected)',
    `- Net return ${pct(t.netReturn, 2)} over ${t.periods} periods | buy-and-hold benchmark ${pct(t.benchmarkReturn, 2)}`,
    `- Max drawdown ${pct(t.maxDrawdown, 2)} | Sharpe ${fmt(t.sharpe, 2)} (annualized from ${t.periods} periods; a short sample is noisy)`,
    `- Turnover ${fmt(t.turnover, 3)} | position changes ${t.trades} | costs ${t.costBps} bps + slippage ${t.slippageBps} bps`,
  ];
}

/** Builds the saved draft report. The person can edit it later without changing the manifest or results. */
export function renderReport(input: { protocol: Protocol; dataset: ParsedDataset; result: EvaluationResult; config: EvalConfig }): string {
  const { protocol, dataset, result, config } = input;
  const lines: string[] = [
    `# ${protocol.title}`,
    '',
    `Verdict: ${result.failedHypothesis ? 'The holdout result did not beat the baseline (failed hypothesis).' : 'The holdout result beat the baseline on this test.'} This is one test on one dataset, not proof.`,
    '',
    '## Protocol (locked before testing)',
    `Kind: ${protocol.kind} | Protocol ${protocol.id}, version ${protocol.version}`,
    `Hypothesis: ${protocol.hypothesis}`,
    `Prediction: ${protocol.prediction}`,
    `Population: ${protocol.population}`,
    `Time period: ${protocol.timePeriod}`,
    `Data sources: ${protocol.dataSources}`,
    `Success criteria: ${protocol.successCriteria}`,
    '',
    '## Data',
    `Rows: ${dataset.rowCount} | usable rows: ${result.manifest?.rowCount ?? 0} | hash: ${dataset.hash.slice(0, 16)}...`,
    `Source: ${dataset.source.source} | license: ${dataset.source.license || 'not recorded'} | as-of: ${dataset.source.asOf || 'not recorded'} | revision: ${dataset.source.revision || 'not recorded'}`,
    '',
    '## Method',
    `Baseline: ${BASELINE_LABELS[config.baseline]}`,
    `Target: ${config.target} | features: ${config.features.join(', ')}`,
    `Splits: time-ordered train ${config.trainFraction}, validation ${config.validationFraction}, rest holdout. Walk-forward retraining: ${config.walkForward ? 'on' : 'off'}.`,
    ...(config.availabilityColumn ? [`Availability column: ${config.availabilityColumn} (rows released after their prediction date were refused).`] : []),
    '',
    '## Results by split (out-of-sample where marked validation or holdout)',
    ...result.splits.flatMap(splitLines),
    '',
  ];
  if (result.trading) lines.push('## Paper backtest', ...tradingLines(result), '');
  if (result.sensitivity.length) lines.push('## Sensitivity and checks', ...result.sensitivity.map(sensitivityLine), '');
  if (result.warnings.length) lines.push('## Warnings and cautions', ...result.warnings.map((w) => `- ${w}`), '');
  if (result.manifest) lines.push('## Reproducibility manifest', manifestText(result.manifest), '');
  lines.push('## Limits', '- A failed hypothesis is a valid result; report it and do not hide it.', '- No live trading, broker, leverage, margin or custody of funds is part of Hypothesis Lab.');
  return lines.join('\n');
}
