/**
 * The pictures for each method's answer, drawn from the same rows as its tables so a chart can never disagree
 * with the numbers beside it.
 */
import type { ChartSpec } from '../study/chart';
import type { Output, Table, Values } from './types';

const SOURCE = 'your figures';
const num = (cell: string | undefined): number => Number(String(cell ?? '').replace(/^<=|^>=/, '').replace(/[%,\s]/g, ''));
const table = (out: Output, start: string): Table | undefined => out.tables.find((t) => t.title.startsWith(start));
/** More bars or points than this cannot be read on a phone. */
const MOST = 24;

interface Pick { from: string; title: string; columns: number[]; type?: ChartSpec['type']; unit?: string; rows?: (row: string[]) => boolean }

/** A chart of some columns of one table, labelled by its first column. Nothing is drawn from fewer than two numbers. */
function fromTable(out: Output, pick: Pick): ChartSpec | null {
  const t = table(out, pick.from);
  if (!t) return null;
  const rows = t.rows.filter((r) => (pick.rows?.(r) ?? true) && pick.columns.every((c) => Number.isFinite(num(r[c])))).slice(0, MOST);
  if (rows.length < 2) return null;
  const series = pick.columns.map((c) => ({ name: t.columns[c], values: rows.map((r) => num(r[c])) }));
  return {
    type: pick.type ?? 'bar', title: pick.title, labels: rows.map((r) => r[0]), values: series[0].values, source: SOURCE,
    ...(pick.unit ? { unit: pick.unit } : {}), ...(series.length > 1 ? { series } : {}),
  };
}

const PICKS: Record<string, Pick[]> = {
  sensitivity: [{ from: 'Tornado', title: 'Which inputs move the answer most', columns: [4] }],
  decision: [{ from: 'Scores', title: 'Expected value and worst case of each option', columns: [1, 2] }],
  npv: [{ from: 'Flows', title: 'Running total, today\'s money', columns: [3], type: 'line' }],
  delphi: [{ from: 'Latest round', title: 'Median rating of each item', columns: [3] }],
  cpm: [{ from: 'Schedule', title: 'Time and slack of each activity', columns: [1, 6] }],
  linear: [{ from: 'Best mix', title: 'Best amount of each choice', columns: [1] }, { from: 'Limits', title: 'How much of each limit is used', columns: [1, 2] }],
  eoq: [{ from: 'Order plan', title: 'Yearly ordering and holding cost', columns: [1], rows: (r) => r[0].startsWith('Yearly') }],
  simulation: [{ from: 'Range of results', title: 'Spread of possible results', columns: [1] }],
  abtest: [{ from: 'Result', title: 'Conversion rate of each version (%)', columns: [1], rows: (r) => r[0].startsWith('Rate') }],
  cluster: [{ from: 'Average of each group', title: 'How many rows are in each group', columns: [1] }],
  classify: [{ from: 'What pushes', title: 'What pushes toward yes (above zero) or no', columns: [1] }],
  chisquare: [{ from: 'Counts expected', title: 'Counts expected if unrelated', columns: [1] }],
  regression: [{ from: 'Coefficients', title: 'Effect of each term', columns: [1], rows: (r) => r[0] !== '(Intercept)' }],
  'molar-mass': [{ from: 'What it is made of', title: 'Mass of each element in one mole (g)', columns: [3] }],
  summary: [{ from: 'Summary', title: 'Smallest, middle, average and largest', columns: [1], rows: (r) => ['min', 'median', 'mean', 'max'].includes(r[0]) }],
};

/** The history followed by the forecast, so the direction can be seen at a glance. */
function forecastChart(out: Output, values: Values): ChartSpec | null {
  const t = table(out, 'Forecast');
  const past = String(values.values ?? '').split(/[\s,;]+/).filter(Boolean).map(Number).filter(Number.isFinite);
  if (!t || past.length < 2) return null;
  const all = [...past, ...t.rows.map((r) => num(r[1]))];
  const shown = all.slice(-MOST);
  const first = all.length - shown.length + 1;
  return { type: 'line', title: `History, then ${t.rows.length} forecast periods`, labels: shown.map((_, i) => String(first + i)), values: shown, source: SOURCE };
}

/** Before and after for the group that got the change and the group that did not. */
function didChart(out: Output): ChartSpec | null {
  const t = table(out, 'Average outcome');
  if (!t || t.rows.length < 2) return null;
  const series = t.rows.map((r) => ({ name: r[0], values: [num(r[1]), num(r[2])] }));
  return { type: 'line', title: 'Before and after, by group', labels: ['Before', 'After'], values: series[0].values, series, source: SOURCE };
}

/** Time the staff are busy against time free. */
function queueChart(out: Output): ChartSpec | null {
  const busy = num(table(out, 'Line')?.rows.find((r) => r[0] === 'Utilisation')?.[1]);
  if (!Number.isFinite(busy)) return null;
  return { type: 'pie', title: 'Staff time', labels: ['Busy', 'Free'], values: [busy, Math.max(0, 100 - busy)], source: SOURCE };
}

export function chartsFor(id: string, out: Output, values: Values): ChartSpec[] {
  if (id === 'forecast') return [forecastChart(out, values)].filter((c): c is ChartSpec => !!c);
  if (id === 'did') return [didChart(out)].filter((c): c is ChartSpec => !!c);
  if (id === 'queue') return [queueChart(out)].filter((c): c is ChartSpec => !!c);
  return (PICKS[id] ?? []).map((p) => fromTable(out, p)).filter((c): c is ChartSpec => !!c);
}
