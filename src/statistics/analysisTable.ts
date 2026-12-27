/** Turns a DataTable plus screen choices into the shared analysis engine calls. */
import { analyzeAnova, analyzeCorrelation, analyzeDescriptive, analyzePaired, analyzeTwoSample } from './analysis';
import type { AnalysisOutcome, AnalysisResult, AnalysisGroupInput, TableAnalysisConfig } from './analysisTypes';
import { parseNumberCell, numericColumns } from './parse';
import type { DataTable } from './types';

type ColumnRead = { ok: true; values: Array<{ row: number; value: number | null }> } | { ok: false; error: string };

function columnIndex(table: DataTable, name: string): number {
  return table.columns.indexOf(name);
}

function readNumeric(table: DataTable, name: string): ColumnRead {
  const index = columnIndex(table, name);
  if (index < 0) return { ok: false, error: `The column "${name}" is not in the table.` };
  const values: Array<{ row: number; value: number | null }> = [];
  for (let row = 0; row < table.rows.length; row += 1) {
    const raw = table.rows[row]?.[index];
    const parsed = parseNumberCell(raw);
    if (parsed !== null && Number.isNaN(parsed)) return { ok: false, error: `Row ${row + 1}, column "${name}": "${String(raw)}" is not a number.` };
    values.push({ row: row + 1, value: parsed });
  }
  return { ok: true, values };
}

function requireColumn(table: DataTable, name: string | undefined, label: string): string | null {
  if (!name) return `Choose a ${label} column first.`;
  if (!table.columns.includes(name)) return `The ${label} column "${name}" is not in the table.`;
  return null;
}

function addDropped(result: AnalysisResult, dropped: number): AnalysisResult {
  if (dropped <= 0) return result;
  return { ...result, warnings: [...result.warnings, `${dropped} row${dropped === 1 ? ' was' : 's were'} left out because a selected value was missing.`] };
}

function groupRows(table: DataTable, config: TableAnalysisConfig): { groups: AnalysisGroupInput[]; dropped: number } | { error: string } {
  const group = requireColumn(table, config.groupColumn, 'group');
  if (group) return { error: group };
  const valueError = requireColumn(table, config.valueColumn, 'value');
  if (valueError) return { error: valueError };
  const groupIndex = columnIndex(table, config.groupColumn as string);
  const valueRead = readNumeric(table, config.valueColumn as string);
  if (!valueRead.ok) return { error: valueRead.error };
  const map = new Map<string, number[]>();
  let dropped = 0;
  for (let row = 0; row < table.rows.length; row += 1) {
    const label = String(table.rows[row]?.[groupIndex] ?? '').trim();
    const value = valueRead.values[row]?.value ?? null;
    if (!label || value === null) { dropped += 1; continue; }
    const list = map.get(label) ?? [];
    list.push(value);
    map.set(label, list);
  }
  return { groups: [...map.entries()].map(([name, values]) => ({ name, values })), dropped };
}

function describeFromTable(table: DataTable, config: TableAnalysisConfig): AnalysisOutcome {
  const chosen = config.columns?.length ? config.columns : numericColumns(table);
  if (!chosen.length) return { ok: false, error: 'The table has no numeric columns to summarize.' };
  const groups: AnalysisGroupInput[] = [];
  let dropped = 0;
  for (const name of chosen) {
    const read = readNumeric(table, name);
    if (!read.ok) return { ok: false, error: read.error };
    const values = read.values.map((entry) => entry.value).filter((value): value is number => value !== null);
    dropped += read.values.length - values.length;
    groups.push({ name, values });
  }
  const outcome = analyzeDescriptive({ groups, confidence: config.confidence });
  return outcome.ok ? { ok: true, result: addDropped(outcome.result, dropped) } : outcome;
}

function twoSampleFromTable(table: DataTable, config: TableAnalysisConfig): AnalysisOutcome {
  const grouped = groupRows(table, config);
  if ('error' in grouped) return { ok: false, error: grouped.error };
  if (grouped.groups.length < 2) return { ok: false, error: 'The group column needs at least two non-empty groups with numeric values.' };
  let first = grouped.groups[0];
  let second = grouped.groups[1];
  if (config.firstGroup || config.secondGroup) {
    const matchFirst = grouped.groups.find((group) => group.name === config.firstGroup);
    const matchSecond = grouped.groups.find((group) => group.name === config.secondGroup);
    if (!matchFirst || !matchSecond) return { ok: false, error: 'Choose two group values that exist in the group column.' };
    first = matchFirst; second = matchSecond;
  } else if (grouped.groups.length > 2) {
    return { ok: false, error: 'The group column has more than two groups. Use ANOVA, or choose the two groups to compare.' };
  }
  const outcome = analyzeTwoSample({ first, second, confidence: config.confidence, variance: config.variance, valueName: config.valueColumn, groupName: config.groupColumn });
  if (!outcome.ok) return outcome;
  return { ok: true, result: addDropped(outcome.result, grouped.dropped) };
}

function anovaFromTable(table: DataTable, config: TableAnalysisConfig): AnalysisOutcome {
  const grouped = groupRows(table, config);
  if ('error' in grouped) return { ok: false, error: grouped.error };
  if (grouped.groups.length < 2) return { ok: false, error: 'The group column needs at least two groups with numeric values.' };
  const outcome = analyzeAnova({ groups: grouped.groups, confidence: config.confidence, variance: config.variance, valueName: config.valueColumn });
  return outcome.ok ? { ok: true, result: addDropped(outcome.result, grouped.dropped) } : outcome;
}

function pairColumns(table: DataTable, config: TableAnalysisConfig): { x: number[]; y: number[]; dropped: number } | { error: string } {
  const firstError = requireColumn(table, config.xColumn, 'first numeric');
  if (firstError) return { error: firstError };
  const secondError = requireColumn(table, config.yColumn, 'second numeric');
  if (secondError) return { error: secondError };
  const xRead = readNumeric(table, config.xColumn as string);
  if (!xRead.ok) return { error: xRead.error };
  const yRead = readNumeric(table, config.yColumn as string);
  if (!yRead.ok) return { error: yRead.error };
  const x: number[] = []; const y: number[] = [];
  let dropped = 0;
  for (let row = 0; row < table.rows.length; row += 1) {
    const xv = xRead.values[row]?.value ?? null;
    const yv = yRead.values[row]?.value ?? null;
    if (xv === null || yv === null) { dropped += 1; continue; }
    x.push(xv); y.push(yv);
  }
  return { x, y, dropped };
}

function pairedFromTable(table: DataTable, config: TableAnalysisConfig): AnalysisOutcome {
  if (config.xColumn && config.xColumn === config.yColumn) return { ok: false, error: 'Choose two different numeric columns for a paired test.' };
  const paired = pairColumns(table, config);
  if ('error' in paired) return { ok: false, error: paired.error };
  const xName = config.xColumn as string;
  const yName = config.yColumn as string;
  const outcome = analyzePaired({ before: { name: xName, values: paired.x }, after: { name: yName, values: paired.y }, confidence: config.confidence });
  return outcome.ok ? { ok: true, result: addDropped(outcome.result, paired.dropped) } : outcome;
}

function correlationFromTable(table: DataTable, config: TableAnalysisConfig): AnalysisOutcome {
  if (config.xColumn && config.xColumn === config.yColumn) return { ok: false, error: 'Choose two different numeric columns for correlation.' };
  const paired = pairColumns(table, config);
  if ('error' in paired) return { ok: false, error: paired.error };
  const outcome = analyzeCorrelation({
    x: paired.x, y: paired.y, xName: config.xColumn as string, yName: config.yColumn as string,
    method: config.method, confidence: config.confidence,
  });
  return outcome.ok ? { ok: true, result: addDropped(outcome.result, paired.dropped) } : outcome;
}

/** Run the chosen analysis on a parsed table. Missing values are dropped row by row and counted. */
export function analyzeTable(table: DataTable, config: TableAnalysisConfig): AnalysisOutcome {
  if (!table.rows.length || !table.columns.length) return { ok: false, error: 'This table has no data rows.' };
  switch (config.kind) {
    case 'descriptive': return describeFromTable(table, config);
    case 'two-sample': return twoSampleFromTable(table, config);
    case 'paired': return pairedFromTable(table, config);
    case 'correlation': return correlationFromTable(table, config);
    case 'anova': return anovaFromTable(table, config);
    default: return { ok: false, error: 'Choose an analysis type.' };
  }
}
