/**
 * Charts in answers. The model writes a ```chart block of small JSON; the app draws it. Nothing is drawn from malformed data, and a
 * chart with no named source is labelled so the person knows the numbers were not backed by a document.
 */
export interface ChartSeries { name: string; values: number[] }
/**
 * A chart. `values` is the first (or only) series; `series` holds every series when there are several, as for sales and costs by
 * month, and then `values` is the same as series[0].values.
 */
export interface ChartSpec { type: 'pie' | 'bar' | 'line'; title: string; unit?: string; labels: string[]; values: number[]; source?: string; series?: ChartSeries[] }

const MAX_SERIES = 6;

/** Extra series from the JSON, each with as many numbers as there are labels. Null when one is malformed. */
function seriesOf(j: any, count: number): ChartSeries[] | null {
  if (!Array.isArray(j.series)) return [];
  const out: ChartSeries[] = [];
  for (const raw of j.series.slice(0, MAX_SERIES)) {
    if (!raw || !Array.isArray(raw.values) || raw.values.length !== count) return null;
    const values = raw.values.map((v: unknown) => Number(v));
    if (values.some((v: number) => !Number.isFinite(v))) return null;
    out.push({ name: String(raw.name ?? `Series ${out.length + 1}`).slice(0, 40), values });
  }
  return out;
}

const labelsMatch = (j: any): boolean => Array.isArray(j.labels) && Array.isArray(j.values) && j.labels.length === j.values.length && j.labels.length >= 2;

export function parseChart(text: string): { chart?: ChartSpec; error?: string } {
  let j: any;
  try { j = JSON.parse(text); } catch { return { error: 'The chart data was not valid JSON.' }; }
  if (!j || !['pie', 'bar', 'line'].includes(j.type)) return { error: 'Chart type must be pie, bar or line.' };
  if (!Array.isArray(j.values) && Array.isArray(j.series) && j.series[0]) j.values = j.series[0].values;
  if (!labelsMatch(j)) return { error: 'A chart needs matching labels and values (at least 2).' };
  const values = j.values.map((v: unknown) => Number(v));
  if (values.some((v: number) => !Number.isFinite(v))) return { error: 'Every chart value must be a number.' };
  if (j.type === 'pie' && (values.some((v: number) => v < 0) || values.every((v: number) => v === 0))) return { error: 'A pie chart needs non-negative values that are not all zero.' };
  const series = seriesOf(j, values.length);
  if (series === null) return { error: 'Each series needs a number for every label.' };
  const chart: ChartSpec = { type: j.type, title: String(j.title ?? '').slice(0, 80), unit: j.unit ? String(j.unit).slice(0, 12) : undefined, labels: j.labels.map((l: unknown) => String(l).slice(0, 40)), values, source: j.source ? String(j.source).slice(0, 160) : undefined };
  if (series.length > 1 && j.type !== 'pie') { chart.series = series; chart.values = series[0].values; }
  return { chart };
}

/** A number written in a table cell, such as "$1,234.50", "12%", "-3.5" or "(40)" for a loss. Null when the cell is not a number. */
export function cellNumber(text: string): number | null {
  const t = String(text ?? '').trim().replace(/[\s,$€£¥%]/g, '').replace(/^\((.+)\)$/, '-$1');
  if (!/^[-+]?\d*\.?\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const TIME_LABEL = /^(\d{4}|q[1-4]|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|week \d+|day \d+|\d{4}-\d{2}(-\d{2})?|\d{1,2}\/\d{1,2}(\/\d{2,4})?)\b/i;
const SHARE_HEAD = /\b(share|percent|%|portion|split|breakdown)\b/i;

/**
 * A chart from a table in an answer, when the table suits one: a first column of labels and at least one column of numbers, with 2 to
 * 40 rows. Rows over time become a line; one column of shares that add to about 100 becomes a pie; anything else is bars. Null when
 * the table is not numbers by label.
 */
export function tableChart(rows: string[][]): ChartSpec | null {
  if (rows.length < 3 || rows.length > 41) return null;
  const [head, ...body] = rows;
  const numeric = head.map((_, c) => c).filter((c) => c > 0 && body.every((r) => cellNumber(r[c] ?? '') !== null));
  if (!numeric.length) return null;
  const labels = body.map((r) => String(r[0] ?? '').slice(0, 40));
  if (labels.some((l) => !l)) return null;
  const series = numeric.slice(0, MAX_SERIES).map((c) => ({ name: String(head[c] || `Column ${c + 1}`).slice(0, 40), values: body.map((r) => cellNumber(r[c]) as number) }));
  const overTime = labels.every((l) => TIME_LABEL.test(l));
  const sum = series[0].values.reduce((a, b) => a + b, 0);
  const pie = series.length === 1 && !overTime && series[0].values.every((v) => v >= 0) && (SHARE_HEAD.test(head[numeric[0]] ?? '') || Math.abs(sum - 100) < 0.6);
  const unit = /%/.test(body[0][numeric[0]] ?? '') ? '%' : undefined;
  const chart: ChartSpec = { type: overTime ? 'line' : pie ? 'pie' : 'bar', title: series.length === 1 ? series[0].name : '', unit, labels, values: series[0].values, source: 'the table above' };
  if (series.length > 1) chart.series = series;
  return chart;
}

/** Share of the whole for each slice, as percentages that add to 100 (largest remainder), so labels never show 101%. */
export function shares(values: number[]): number[] {
  const total = values.reduce((s, v) => s + v, 0);
  const raw = values.map((v) => (v / total) * 100);
  const floor = raw.map(Math.floor);
  let left = 100 - floor.reduce((s, v) => s + v, 0);
  [...raw.keys()].sort((a, b) => (raw[b] - floor[b]) - (raw[a] - floor[a])).forEach((i) => { if (left-- > 0) floor[i]++; });
  return floor;
}

export const chartCaption = (c: ChartSpec) => (c.source ? `Source: ${c.source}` : 'No source given: these numbers were not checked against a document.');

const WANTS_CHART = /\b(chart|graph|plot|pie|bar chart|line chart|percent(age)?s?|breakdown|distribution|trend|trends|compare|comparison|visuali[sz]e|over time|per (year|month|week|day)|by (year|month|week|day|category|region)|growth|statistics|stats|spending|budget|sales|revenue|population|prices?|scores?|database|query|how (much|many) .* (each|per|by))\b|\d\s?%/i;
/** A short instruction about charts, added to the prompt only when the message looks like it wants numbers shown. */
export const chartNote = (message: string): string => (WANTS_CHART.test(message)
  ? '\n\nWhen an answer has several numbers that compare or change over time, also show them as a chart: write a fenced block ```chart then JSON {"type":"pie|bar|line","title":"...","unit":"...","labels":[...],"values":[...],"source":"where the numbers come from"} then ```. Use line for change over time, pie for parts of a whole, bar to compare. For two or more series (such as sales and costs by month), give "series":[{"name":"...","values":[...]}] instead of "values". Use only numbers from the user, a document or a tool result; never invent them. If you have no source, leave "source" out.'
  : '');
