/** Research protocol rules: required before-test fields, locking, and honest revision history. */
import { sha256 } from 'js-sha256';
import type { EvalConfig, ParsedDataset, Protocol, ProtocolDraft } from './types';
import { findAvailabilityColumn, findDateColumn, numericColumns, suggestTarget } from './dataset';

interface FieldSpec { key: keyof ProtocolDraft; label: string; hint: string }

export const PROTOCOL_FIELDS: FieldSpec[] = [
  { key: 'title', label: 'Title', hint: 'A short name for this test' },
  { key: 'hypothesis', label: 'Hypothesis', hint: 'What you expect to be true, in one or two sentences' },
  { key: 'prediction', label: 'Testable prediction', hint: 'What the data should show if the hypothesis is right' },
  { key: 'population', label: 'Population or asset universe', hint: 'What or who the rows describe' },
  { key: 'timePeriod', label: 'Time period', hint: 'First and last date, and how the data is split' },
  { key: 'dataSources', label: 'Data sources', hint: 'Where the data comes from' },
  { key: 'successCriteria', label: 'Success criteria', hint: 'What result would count as support, fixed before you look' },
];

/** Lists the labels of protocol fields that are still empty. Pure. */
export function missingProtocolFields(draft: ProtocolDraft): string[] {
  return PROTOCOL_FIELDS.filter((field) => !String(draft[field.key] ?? '').trim()).map((field) => field.label);
}

export function protocolComplete(draft: ProtocolDraft): boolean {
  return missingProtocolFields(draft).length === 0;
}

function clean(value: string): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

/** Trims every text field. Pure. */
export function normalizeDraft(draft: ProtocolDraft): ProtocolDraft {
  const oneLine = (key: keyof ProtocolDraft): string => clean(String(draft[key] ?? ''));
  return {
    title: oneLine('title'), kind: draft.kind, hypothesis: oneLine('hypothesis'), prediction: oneLine('prediction'),
    population: oneLine('population'), timePeriod: oneLine('timePeriod'), dataSources: oneLine('dataSources'),
    baseline: draft.baseline, successCriteria: oneLine('successCriteria'),
  };
}

type LockResult = { ok: true; protocol: Protocol } | { ok: false; error: string };

/**
 * A protocol written from the loaded data, for testing straight away. It says it was written after the data was seen,
 * because support found that way is a lead to check, not a confirmation.
 */
export function exploratoryDraft(dataset: ParsedDataset, question = ''): ProtocolDraft {
  const target = suggestTarget(dataset);
  const inputs = numericColumns(dataset).filter((name) => name !== target).join(', ') || 'the other columns';
  const dateColumn = findDateColumn(dataset);
  const dates = dateColumn ? dataset.rows.map((row) => String(row[dateColumn] ?? '')).filter(Boolean).sort() : [];
  return {
    title: question.trim() || `Exploratory: ${target} from ${inputs}`,
    kind: 'macro',
    hypothesis: question.trim() || `${inputs} help predict ${target}.`,
    prediction: `A linear model on ${inputs} predicts later values of ${target} better than repeating the last value.`,
    population: dataset.source.source,
    timePeriod: dates.length ? `${dates[0]} to ${dates[dates.length - 1]}, split by time` : 'All rows, in file order',
    dataSources: dataset.source.source,
    baseline: 'linear',
    successCriteria: 'Holdout error beats the naive forecast. Exploratory: written after the data was loaded, so check any support on new data.',
  };
}

/** Locks a complete protocol. A change after a locked version makes a new revision, never an edit in place. */
export function lockProtocol(input: { draft: ProtocolDraft; previous?: Protocol | null; now?: string; nonce?: string }): LockResult {
  const draft = normalizeDraft(input.draft);
  const missing = missingProtocolFields(draft);
  if (missing.length) return { ok: false, error: `Complete the protocol before testing: ${missing.join(', ')}.` };
  const now = input.now ?? new Date().toISOString();
  const version = input.previous ? input.previous.version + 1 : 1;
  const seed = JSON.stringify({ draft, version, now, nonce: input.nonce ?? '' });
  const protocol: Protocol = {
    ...draft, id: `proto-${sha256(seed).slice(0, 12)}`, version, createdAt: input.previous?.createdAt ?? now, lockedAt: now,
  };
  if (input.previous) protocol.revisedFrom = input.previous.id;
  return { ok: true, protocol };
}

/** True when two versions differ in any tested detail. Revision numbers alone do not count. */
export function protocolChanged(a: ProtocolDraft, b: ProtocolDraft): boolean {
  const left = normalizeDraft(a);
  const right = normalizeDraft(b);
  return (Object.keys(left) as Array<keyof ProtocolDraft>).some((key) => left[key] !== right[key]);
}

export const DEFAULT_TRAIN_FRACTION = 0.6;
export const DEFAULT_VALIDATION_FRACTION = 0.2;

/** Suggests a configuration from the dataset columns and the protocol baseline. Pure. */
export function defaultEvalConfig(dataset: ParsedDataset, baseline: EvalConfig['baseline']): EvalConfig {
  const target = suggestTarget(dataset);
  const features = numericColumns(dataset).filter((name) => name !== target);
  const config: EvalConfig = {
    target, features, baseline, trainFraction: DEFAULT_TRAIN_FRACTION, validationFraction: DEFAULT_VALIDATION_FRACTION,
    walkForward: true, movingAverageWindow: 3, ridgeAlpha: 1, costBps: 5, slippageBps: 5,
  };
  const dateColumn = findDateColumn(dataset);
  if (dateColumn) config.dateColumn = dateColumn;
  const availabilityColumn = findAvailabilityColumn(dataset);
  if (availabilityColumn && availabilityColumn !== dateColumn) config.availabilityColumn = availabilityColumn;
  return config;
}

function featureErrors(dataset: ParsedDataset, config: EvalConfig): string[] {
  const errors: string[] = [];
  const columns = new Map(dataset.columns.map((column) => [column.name, column]));
  if (!config.features.length) errors.push('Pick at least one numeric feature column.');
  if (config.features.includes(config.target)) errors.push('The target column cannot also be a feature.');
  const duplicateFeatures = config.features.filter((name, index) => config.features.indexOf(name) !== index);
  if (duplicateFeatures.length) errors.push('Each feature column can be used once.');
  for (const feature of config.features) {
    const column = columns.get(feature);
    if (!column) errors.push(`Feature column "${feature}" is not in the data.`);
    else if (column.type !== 'number') errors.push(`Feature column "${feature}" must be numeric.`);
    if (/future|forward|next_|lead_|_after|lookahead/i.test(feature)) errors.push(`Feature "${feature}" looks like future information. Rename or remove it; only data known at prediction time may be a feature.`);
  }
  return errors;
}

function fractionAndNumberErrors(config: EvalConfig): string[] {
  const errors: string[] = [];
  if (config.trainFraction <= 0 || config.validationFraction < 0 || config.trainFraction + config.validationFraction >= 1) {
    errors.push('Train and validation shares must leave room for a holdout period (train + validation below 100%).');
  }
  if (!Number.isInteger(config.movingAverageWindow) || config.movingAverageWindow < 1 || config.movingAverageWindow > 60) errors.push('Moving average window must be a whole number from 1 to 60.');
  if (!Number.isFinite(config.ridgeAlpha) || config.ridgeAlpha < 0) errors.push('Ridge penalty cannot be negative.');
  if (!Number.isFinite(config.costBps) || !Number.isFinite(config.slippageBps) || config.costBps < 0 || config.slippageBps < 0) errors.push('Costs and slippage cannot be negative.');
  return errors;
}

/** Checks the user-editable parts of a configuration before any model runs. */
export function configErrors(dataset: ParsedDataset, config: EvalConfig): string[] {
  const errors: string[] = [];
  const columns = new Map(dataset.columns.map((column) => [column.name, column]));
  if (!config.target) errors.push('Pick a target column.');
  else if (columns.get(config.target)?.type !== 'number') errors.push('The target column must be numeric.');
  errors.push(...featureErrors(dataset, config));
  if (config.dateColumn && columns.get(config.dateColumn)?.type !== 'date') errors.push('The time column must contain dates.');
  if (config.availabilityColumn && columns.get(config.availabilityColumn)?.type !== 'date') errors.push('The availability column must contain dates.');
  errors.push(...fractionAndNumberErrors(config));
  return errors;
}
