/**
 * Charts in answers. The model writes a ```chart block of small JSON; the app draws it. Nothing is drawn from malformed data, and a
 * chart with no named source is labelled so the person knows the numbers were not backed by a document.
 */
import type { ChartSpec } from './chartTypes';

export type { ChartSeries, ChartSpec, ChartType } from './chartTypes';
export { parseChart } from './chartParse';

const MAX_SERIES = 6;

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

const WANTS_CHART = /\b(chart|graph|plot|pie|donut|bar chart|line chart|histogram|scatter|heat ?map|radar|funnel|waterfall|box plot|timeline|gantt|schedule|roadmap|dashboard|percent(age)?s?|breakdown|distribution|trends?|correlat\w*|compare|comparison|visuali[sz]e|over time|per (year|month|week|day)|by (year|month|week|day|category|region)|(last|past|next) \d+ (years?|months?|weeks?|days?|quarters?)|history of|growth|statistics|stats|figures|numbers|data|rates?|market|cash ?flow|profit|inflation|unemployment|gdp|exchange rates?|research|search (the web|online)|look ?up|expenses|spending|budget|sales|revenue|income|population|prices?|scores?|database|query|how (much|many) .* (each|per|by))\b|\d\s?%/i;
/** A short instruction about charts, added to the prompt only when the message looks like it wants numbers shown. */
export const chartNote = (message: string): string => (WANTS_CHART.test(message)
  ? '\n\nWhen an answer has several numbers, dates or stages (from the person, a document or a web search), also show them visually: write a fenced block ```chart then JSON {"type":"...","title":"...","unit":"...","labels":[...],"values":[...],"source":"where the numbers come from"} then ```. Pick the type by the job: bar or column to compare; line or area for change over time; pie or donut for parts of a whole; stacked for parts over time; funnel for sales stages; waterfall for what moved a total (values are the changes); histogram for how raw numbers spread; scatter for two measures ("points":[[x,y]],"xLabel","yLabel"); radar to score options; heatmap for rows by columns; box to compare spreads ("series" of raw numbers); stats for a few headline figures ("changes":["up 4%"]); timeline ("events":[{"date","label"}]); gantt for a plan ("tasks":[{"name","start":"2026-01-05","end":"2026-01-20"}]). For several series give "series":[{"name":"...","values":[...]}] instead of "values". For a list of items with several facts each, use a Markdown table instead. Use only numbers you were given or found; never invent them. With no source, leave "source" out.'
  : '');
/** The short form added after web findings, where the person's own words may not have asked for a picture. */
export const CHART_HINT = 'Where the findings give several numbers or dates, also show them: a ```chart block of JSON {"type":"bar|line|pie|stats|timeline","title":"...","labels":[...],"values":[...],"source":"[n]"} (a timeline uses "events":[{"date","label"}]), or a table. Use only numbers from the findings.';
