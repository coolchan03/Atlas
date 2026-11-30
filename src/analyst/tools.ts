/**
 * The AI's data analyst tools. A dataset is loaded once (from pasted CSV or a file the person authorised), kept in the artifact store with
 * the list of steps done to it, changed one step at a time (each step can be undone from the version history), and summarised by a report
 * that code writes. Charts are described as checked data that the document and slide tools can use.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { chartSpec } from '../aitools/builtin/chart';
import { groupBy, parseCsv, toNumber, type Aggregate } from '../aitools/builtin/tables';
import { MAX_COLUMNS, MAX_ROWS, STEP_NAMES, applyStep, type Table } from './pipeline';
import { buildReport } from './report';

interface Dataset extends Table { steps: string[] }

function find(id: unknown): { art: Artifact; data: Dataset } {
  const art = useArtifacts.getState().get(String(id ?? ''));
  if (!art || art.kind !== 'dataset') throw new Error(`There is no dataset with the id "${String(id)}". Load one with data_load first.`);
  return { art, data: JSON.parse(art.data) as Dataset };
}

const preview = (t: Table, n = 8): unknown => ({ columns: t.header, rows: t.rows.length, sample: t.rows.slice(0, n) });

export const ANALYST_TOOLS: ToolSpec[] = [
  { name: 'data_load', description: 'Load a table (CSV text, or a file the person authorised) as a dataset to analyse and clean. Returns its id, columns and a sample.', tags: ['dataset', 'csv', 'load data', 'analyze data', 'data analysis', 'import', 'table', 'spreadsheet data', 'excel'],
    input: { title: { type: 'string', description: 'A name for the dataset', required: true, maxLength: 80 }, csv: { type: 'string', description: 'The CSV text', maxLength: 400_000 }, file: { type: 'string', description: 'Name of a file provided for this call' } },
    output: 'id, columns, row count and the first rows.', permissions: ['compute'],
    run: (a, ctx) => {
      const text = a.csv ?? (a.file ? ctx.files?.[a.file] : undefined);
      if (typeof text !== 'string') throw new Error(a.file ? `The file "${a.file}" was not provided for this call.` : 'Give the table as csv text, or name a file.');
      const t = parseCsv(text);
      if (!t.header.length || !t.rows.length) throw new Error('The table has no rows.');
      if (t.header.length > MAX_COLUMNS) throw new Error(`A table holds at most ${MAX_COLUMNS} columns; this has ${t.header.length}.`);
      const cut = t.rows.length > MAX_ROWS;
      const data: Dataset = { header: t.header, rows: t.rows.slice(0, MAX_ROWS), steps: [cut ? `loaded the first ${MAX_ROWS} of ${t.rows.length} rows` : `loaded ${t.rows.length} rows`] };
      const art = useArtifacts.getState().create({ kind: 'dataset', title: String(a.title).trim(), data: JSON.stringify(data) });
      return { id: art.id, ...(preview(data) as object), note: cut ? `Only the first ${MAX_ROWS} rows were kept.` : undefined };
    } },
  { name: 'data_step', description: `Clean or reshape a dataset one step at a time. Steps: ${STEP_NAMES.join(', ')}. Filter needs column, test (eq, ne, gt, lt, ge, le, contains, empty, filled) and value. add_column takes name and an expression over row, such as row.price * row.quantity.`, tags: ['clean data', 'filter', 'sort', 'remove duplicates', 'missing values', 'fill', 'new column', 'rename column', 'drop column', 'data cleaning', 'dedupe'],
    input: { id: { type: 'string', description: 'The dataset id', required: true }, operation: { type: 'string', description: 'The step', required: true, enum: STEP_NAMES }, column: { type: 'string', description: 'The column' }, columns: { type: 'array', description: 'Several columns (dedupe, drop_columns)', items: { type: 'string' } }, test: { type: 'string', description: 'How to compare (filter)' }, value: { type: 'string', description: 'The value to compare with or fill in' }, with: { type: 'string', description: 'mean, median, mode or value (fill_missing)' }, descending: { type: 'boolean', description: 'Largest first (sort)' }, to: { type: 'string', description: 'New name (rename_column)' }, name: { type: 'string', description: 'Name of the new column (add_column)' }, expression: { type: 'string', description: 'Formula over row (add_column)', maxLength: 500 } },
    output: 'What was done and a sample of the result.', permissions: ['compute'],
    run: (a) => {
      const { art, data } = find(a.id);
      const r = applyStep(data, String(a.operation), a);
      if ('error' in r) throw new Error(r.error);
      const next: Dataset = { ...r.table, steps: [...data.steps, r.note].slice(-50) };
      useArtifacts.getState().update(art.id, { data: JSON.stringify(next), note: r.note });
      return { done: r.note, ...(preview(next) as object) };
    } },
  { name: 'data_report', description: 'A written report on a dataset made by code: size, gaps, repeated rows, figures for each numeric column, common values, strong patterns between columns. Optionally group a column, or describe a chart of one column by another.', tags: ['report', 'summary', 'insights', 'analyze', 'statistics', 'patterns', 'correlation', 'outliers', 'group', 'chart', 'data analysis'],
    input: { id: { type: 'string', description: 'The dataset id', required: true }, groupColumn: { type: 'string', description: 'Group by this column' }, valueColumn: { type: 'string', description: 'Combine this column for each group' }, how: { type: 'string', description: 'sum, average, count, min or max', enum: ['sum', 'average', 'count', 'min', 'max'] }, chart: { type: 'string', description: 'bar, line or pie of the grouped result', enum: ['bar', 'line', 'pie'] } },
    output: 'The report (markdown), steps done so far, and the group table and chart if asked.', permissions: ['compute'],
    run: (a) => {
      const { art, data } = find(a.id);
      useArtifacts.getState().open(art.id);
      const out: Record<string, unknown> = { report: buildReport(art.title, data), stepsDone: data.steps };
      if (a.groupColumn) {
        const grouped = groupBy(data, { group: String(a.groupColumn), value: String(a.valueColumn ?? a.groupColumn), how: (a.how ?? 'sum') as Aggregate });
        out.groups = grouped.slice(0, 50);
        if (a.chart) out.chart = chartSpec({ type: a.chart, title: `${a.valueColumn ?? 'rows'} by ${a.groupColumn}`, labels: grouped.slice(0, 30).map((g) => g.group), series: [{ name: String(a.how ?? 'sum'), values: grouped.slice(0, 30).map((g) => g.result) }] });
      }
      return out;
    } },
  { name: 'data_export', description: 'Give a dataset back as CSV text (after cleaning), so it can be saved as a sheet or shared. A number-looking column is written as plain numbers.', tags: ['export', 'csv', 'download', 'save data', 'cleaned data'],
    input: { id: { type: 'string', description: 'The dataset id', required: true } }, output: 'The CSV text (cut if very long).', permissions: ['compute'],
    run: (a) => {
      const { data } = find(a.id);
      const field = (v: string): string => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
      const csv = [data.header, ...data.rows].map((r) => r.map((c) => field(toNumber(c) !== null && /^[\s$€£(]*-?[\d.,]+%?\)?\s*$/.test(c) ? String(toNumber(c)) : c)).join(',')).join('\n');
      return csv.length > 50_000 ? { csv: csv.slice(0, 50_000), note: `Cut: showing 50,000 of ${csv.length} characters.` } : { csv };
    } },
];
