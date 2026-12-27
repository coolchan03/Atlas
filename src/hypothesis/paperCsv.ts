/** Turns imported CSV datasets into paper-test observations and ground-truth rows. Pure, no network. */
import { dateMs, findAvailabilityColumn, findDateColumn, parseDataset } from './dataset';
import { isDateKey } from './paperDates';
import type { PaperExperiment, PaperObservation, PaperTruth } from './paperLedger';
import type { DataSourceMeta, ParsedDataset } from './types';

export interface PaperRowsResult<T> { ok: boolean; rows: T[]; skipped: number; reasons: string[]; error?: string; source?: string }

const isoDay = (value: unknown): string => (typeof value === 'string' && value.length >= 10 ? value.slice(0, 10) : '');

function resolveColumns(dataset: ParsedDataset, experiment: PaperExperiment): { date?: string; availability?: string } {
  const date = experiment.dateColumn && dataset.columns.some((c) => c.name === experiment.dateColumn)
    ? experiment.dateColumn : findDateColumn(dataset);
  const availability = experiment.availabilityColumn && dataset.columns.some((c) => c.name === experiment.availabilityColumn)
    ? experiment.availabilityColumn : findAvailabilityColumn(dataset);
  return { ...(date ? { date } : {}), ...(availability && availability !== date ? { availability } : {}) };
}

/** Reads observation rows: date, availability date (or the date itself), and the experiment features in order. */
export function observationsFromDataset(dataset: ParsedDataset, experiment: PaperExperiment): PaperRowsResult<PaperObservation> {
  const cols = resolveColumns(dataset, experiment);
  if (!cols.date) return { ok: false, rows: [], skipped: 0, reasons: [], error: 'The observations file needs a date column (YYYY-MM-DD).' };
  const missingFeature = experiment.features.find((name) => !dataset.columns.some((c) => c.name === name && c.type === 'number'));
  if (missingFeature) return { ok: false, rows: [], skipped: 0, reasons: [], error: `The observations file needs a numeric column named "${missingFeature}".` };
  const rows: PaperObservation[] = [];
  const reasons: string[] = [];
  let skipped = 0;
  for (const row of dataset.rows) {
    const dateKey = isoDay(row[cols.date]);
    const features = experiment.features.map((name) => row[name]);
    if (!isDateKey(dateKey) || features.some((v) => typeof v !== 'number')) {
      skipped++; reasons.push(`Row ${rows.length + skipped}: missing date or feature value; skipped.`); continue;
    }
    const availableRaw = cols.availability ? isoDay(row[cols.availability]) : dateKey;
    if (cols.availability && !isDateKey(availableRaw)) {
      skipped++; reasons.push(`${dateKey}: the availability date is missing or not valid; skipped so future data cannot leak in.`); continue;
    }
    rows.push({ dateKey, availableAt: availableRaw, features: features as number[], source: dataset.source.source, dataHash: dataset.hash });
  }
  return { ok: true, rows, skipped, reasons };
}

/** Reads ground-truth rows: date, actual target value and the date that value became available. */
export function truthsFromDataset(dataset: ParsedDataset, experiment: PaperExperiment): PaperRowsResult<PaperTruth> {
  const cols = resolveColumns(dataset, experiment);
  if (!cols.date) return { ok: false, rows: [], skipped: 0, reasons: [], error: 'The ground-truth file needs a date column (YYYY-MM-DD).' };
  if (!dataset.columns.some((c) => c.name === experiment.target && c.type === 'number')) {
    return { ok: false, rows: [], skipped: 0, reasons: [], error: `The ground-truth file needs a numeric column named "${experiment.target}".` };
  }
  const rows: PaperTruth[] = [];
  const reasons: string[] = [];
  let skipped = 0;
  for (const row of dataset.rows) {
    const dateKey = isoDay(row[cols.date]);
    const actual = row[experiment.target];
    if (!isDateKey(dateKey) || typeof actual !== 'number' || !Number.isFinite(actual)) {
      skipped++; reasons.push(`Row ${rows.length + skipped}: missing date or actual value; skipped and left unscored.`); continue;
    }
    const availableAt = cols.availability ? isoDay(row[cols.availability]) : dateKey;
    if (!isDateKey(availableAt)) { skipped++; reasons.push(`Row ${dateKey}: availability date is not valid; skipped.`); continue; }
    rows.push({ dateKey, actual, availableAt });
  }
  return { ok: true, rows, skipped, reasons };
}

export interface PaperCsvInput {
  text: string;
  experiment: PaperExperiment;
  kind: 'observations' | 'truths';
  source?: Partial<DataSourceMeta>;
  now?: string;
}

/** Parses pasted or imported CSV text straight into observations or ground-truth rows. */
export function parsePaperCsv(input: PaperCsvInput): PaperRowsResult<PaperObservation | PaperTruth> {
  const parsed = parseDataset({ text: input.text, source: input.source, now: input.now });
  if (!parsed.ok) return { ok: false, rows: [], skipped: 0, reasons: [], error: parsed.error };
  const result = input.kind === 'observations'
    ? observationsFromDataset(parsed.dataset, input.experiment)
    : truthsFromDataset(parsed.dataset, input.experiment);
  return { ...result, source: parsed.dataset.source.source };
}

/** Sorts two ISO day strings without locale surprises. */
export const compareDayKeys = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Keeps only rows whose observation and availability dates are on or before the local run day. */
export function filterAvailableObservations(rows: PaperObservation[], runDateKey: string): PaperObservation[] {
  return rows.filter((row) => row.dateKey <= runDateKey && row.availableAt <= runDateKey && dateMs(row.availableAt) <= dateMs(runDateKey));
}
