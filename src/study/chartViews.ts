/** The other ways the same numbers can be drawn, and the plain table behind every drawing. */
import type { ChartSpec, ChartType } from './chartTypes';
import { quantile } from './chartParse';

export const CHART_NAMES: Record<ChartType, string> = {
  bar: 'Bar', column: 'Column', stacked: 'Stacked', line: 'Line', area: 'Area', pie: 'Pie', donut: 'Donut', radar: 'Radar',
  funnel: 'Funnel', waterfall: 'Waterfall', scatter: 'Scatter', histogram: 'Histogram', box: 'Box plot', heatmap: 'Heatmap',
  stats: 'Figures', timeline: 'Timeline', gantt: 'Schedule',
};

const SINGLE: ChartType[] = ['bar', 'column', 'line', 'area', 'pie', 'donut', 'funnel'];
const MULTI: ChartType[] = ['bar', 'column', 'line', 'area', 'stacked', 'radar', 'heatmap'];

/** The forms this chart can switch between, the current one included. Empty when its data only suits one. */
export function chartViews(spec: ChartSpec): ChartType[] {
  const many = (spec.series?.length ?? 0) > 1;
  const family = many ? MULTI : SINGLE;
  if (!family.includes(spec.type)) return [];
  const positive = [spec.values, ...(spec.series ?? []).map((s) => s.values)].every((v) => v.every((x) => x >= 0));
  const fits = (type: ChartType): boolean => {
    if (type === 'pie' || type === 'donut') return positive && spec.labels.length <= 8 && spec.values.some((v) => v > 0);
    if (type === 'funnel') return positive && spec.values[0] > 0;
    if (type === 'radar') return positive && spec.labels.length >= 3;
    if (type === 'stacked') return positive;
    return true;
  };
  return family.filter((t) => t === spec.type || fits(t));
}

/** Single-series forms where putting the largest first helps the comparison. */
export const canSort = (spec: ChartSpec): boolean => (spec.series?.length ?? 0) < 2 && ['bar', 'column', 'pie', 'donut'].includes(spec.type);

export function sortedBySize(spec: ChartSpec): ChartSpec {
  const order = spec.values.map((_, i) => i).sort((a, b) => spec.values[b] - spec.values[a]);
  return { ...spec, labels: order.map((i) => spec.labels[i]), values: order.map((i) => spec.values[i]) };
}

const round = (v: number) => String(Math.round(v * 100) / 100);
const isoDay = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);

type Table = (spec: ChartSpec) => string[][];

const labelled: Table = (spec) => {
  const series = spec.series ?? [{ name: spec.title || 'Value', values: spec.values }];
  return [['Label', ...series.map((s) => s.name)], ...spec.labels.map((l, i) => [l, ...series.map((s) => round(s.values[i]))])];
};

const TABLES: Partial<Record<ChartType, Table>> = {
  scatter: (spec) => [['Name', spec.axes?.[0] ?? 'x', spec.axes?.[1] ?? 'y'], ...(spec.points ?? []).map((p, i) => [spec.labels[i], round(p[0]), round(p[1])])],
  timeline: (spec) => [['Date', 'Event'], ...spec.labels.map((l, i) => [l, spec.notes?.[i] ?? ''])],
  gantt: (spec) => [['Task', 'Start', 'End', 'Days'], ...spec.labels.map((l, i) => [l, isoDay(spec.spans![i][0]), isoDay(spec.spans![i][1]), String(spec.values[i])])],
  box: (spec) => [['Group', 'Lowest', 'Lower quarter', 'Middle', 'Upper quarter', 'Highest', 'Count'],
    ...spec.labels.map((l, i) => { const s = spec.samples![i]; return [l, ...[0, 0.25, 0.5, 0.75, 1].map((q) => round(quantile(s, q))), String(s.length)]; })],
  histogram: (spec) => [['Range', 'Count'], ...spec.labels.map((l, i) => [l, String(spec.values[i])])],
  stats: (spec) => [['Measure', 'Value', 'Change'], ...spec.labels.map((l, i) => [l, round(spec.values[i]), spec.notes?.[i] ?? ''])],
  waterfall: (spec) => {
    let total = 0;
    return [['Step', 'Change', 'Running total'], ...spec.labels.map((l, i) => { total += spec.values[i]; return [l, round(spec.values[i]), round(total)]; })];
  },
};

/** The numbers as rows, first row the headings. */
export const chartRows = (spec: ChartSpec): string[][] => (TABLES[spec.type] ?? labelled)(spec);
