/** Reads the JSON of a ```chart block. Nothing is drawn from malformed data: each form says what it needs. */
import type { ChartSeries, ChartSpec, ChartType } from './chartTypes';

const MAX_SERIES = 6;
const MAX_ROWS = 12;
const MAX_ITEMS = 200;
const DAY = 86400000;

type Read = Omit<ChartSpec, 'type' | 'title' | 'unit' | 'source'>;
type Result = Read | { error: string };
type Reader = (j: any) => Result;

const text = (v: unknown, max = 40): string => String(v ?? '').slice(0, max);
const list = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : []);
/** Every item as a finite number, or null when one is not. */
const numbers = (v: unknown): number[] | null => {
  if (!Array.isArray(v)) return null;
  // Number(null) and Number("") are 0, which would draw a missing value as a real zero.
  const out = v.map((x: unknown) => (x === null || typeof x === 'boolean' || (typeof x === 'string' && !x.trim()) ? NaN : Number(x)));
  return out.every(Number.isFinite) ? out : null;
};

/** Extra series from the JSON, each with as many numbers as there are labels. Null when one is malformed. */
function seriesOf(raw: unknown, count: number, max = MAX_SERIES): ChartSeries[] | null {
  if (!Array.isArray(raw)) return [];
  const out: ChartSeries[] = [];
  for (const one of raw.slice(0, max)) {
    const values = one && Array.isArray(one.values) && one.values.length === count ? numbers(one.values) : null;
    if (!values) return null;
    out.push({ name: text(one.name ?? `Series ${out.length + 1}`), values });
  }
  return out;
}

function labelled(j: any, min: number): { labels: string[]; values: number[] } | { error: string } {
  const first = Array.isArray(j.values) ? j.values : j.series?.[0]?.values;
  if (!Array.isArray(j.labels) || !Array.isArray(first) || j.labels.length !== first.length || j.labels.length < min) {
    return { error: `A chart needs matching labels and values (at least ${min}).` };
  }
  const values = numbers(first);
  return values ? { labels: j.labels.map((l: unknown) => text(l)), values } : { error: 'Every chart value must be a number.' };
}

/** Labels and one or more series: bar, column, line, area and the forms built on them. */
function multi(j: any, min = 2): Result {
  const base = labelled(j, min);
  if ('error' in base) return base;
  const series = seriesOf(j.series, base.values.length);
  if (series === null) return { error: 'Each series needs a number for every label.' };
  return series.length > 1 ? { labels: base.labels, values: series[0].values, series } : base;
}

const allPositive = (r: { values: number[]; series?: ChartSeries[] }) => [r.values, ...(r.series ?? []).map((s) => s.values)].every((v) => v.every((x) => x >= 0));

const slices: Reader = (j) => {
  const base = labelled(j, 2);
  if ('error' in base) return base;
  if (base.values.some((v) => v < 0) || base.values.every((v) => v === 0)) return { error: 'A pie chart needs non-negative values that are not all zero.' };
  return base;
};

const stacked: Reader = (j) => {
  const r = multi(j);
  if ('error' in r) return r;
  return r.series && allPositive(r) ? r : { error: 'A stacked chart needs at least two series of numbers that are not negative.' };
};

const radar: Reader = (j) => {
  const r = multi(j, 3);
  if ('error' in r) return r;
  return allPositive(r) ? r : { error: 'A radar chart needs at least three measures, none negative.' };
};

const funnel: Reader = (j) => {
  const base = labelled(j, 2);
  if ('error' in base) return base;
  return base.values.every((v) => v >= 0) && base.values[0] > 0 ? base : { error: 'A funnel needs stages with numbers that are not negative, starting above zero.' };
};

const heatmap: Reader = (j) => {
  const rows = j.series ?? j.rows;
  const labels = list(j.labels).map((l) => text(l, 20));
  const series = labels.length ? seriesOf(rows, labels.length, MAX_ROWS) : null;
  return series?.length ? { labels, values: series[0].values, series } : { error: 'A heatmap needs column labels and rows of numbers, one number for each column.' };
};

const scatter: Reader = (j) => {
  const raw = Array.isArray(j.points) ? list(j.points) : list(j.x).map((x, i) => [x, j.y?.[i]]);
  const points = raw.map((p) => (Array.isArray(p) ? [p[0], p[1], ''] : [p?.x, p?.y, p?.name ?? '']));
  const ok = points.length >= 2 && points.every((p) => p[0] !== null && p[1] !== null && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])));
  if (!ok) return { error: 'A scatter chart needs at least two points, each with an x and a y number.' };
  const names = Array.isArray(j.labels) ? j.labels : [];
  return {
    labels: points.map((p, i) => text(p[2] || names[i])), values: points.map((p) => Number(p[1])),
    points: points.map((p) => [Number(p[0]), Number(p[1])] as [number, number]),
    axes: [text(j.xLabel || 'x', 24), text(j.yLabel || 'y', 24)],
  };
};

const trim = (v: number) => String(Number(v.toPrecision(4)));

const histogram: Reader = (j) => {
  const raw = numbers(Array.isArray(j.values) ? j.values.slice(0, 5000) : null);
  if (!raw || raw.length < 5) return { error: 'A histogram needs at least five numbers.' };
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  const bins = lo === hi ? 1 : Math.min(30, Math.max(2, Math.floor(Number(j.bins)) || Math.ceil(Math.log2(raw.length)) + 1));
  const width = (hi - lo) / bins || 1;
  const counts = Array.from({ length: bins }, () => 0);
  for (const v of raw) counts[Math.min(bins - 1, Math.floor((v - lo) / width))] += 1;
  return { labels: counts.map((_, i) => `${trim(lo + i * width)} to ${trim(i === bins - 1 ? hi : lo + (i + 1) * width)}`), values: counts, samples: [raw] };
};

/** The value a given share of the way through a sorted list, between neighbours when it falls between them. */
export function quantile(sorted: number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
}

const box: Reader = (j) => {
  const groups: any[] = Array.isArray(j.series) ? j.series.slice(0, MAX_ROWS) : [{ name: j.title || 'Values', values: j.values }];
  const samples = groups.map((g) => numbers(g?.values));
  if (!groups.length || !samples.every((s): s is number[] => !!s && s.length >= 4)) return { error: 'A box plot needs at least four numbers in each group.' };
  const sorted = samples.map((s) => [...(s as number[])].sort((a, b) => a - b));
  return { labels: groups.map((g, i) => text(g.name ?? `Group ${i + 1}`)), values: sorted.map((s) => quantile(s, 0.5)), samples: sorted };
};

const stats: Reader = (j) => {
  const base = labelled(j, 1);
  if ('error' in base) return { error: 'Stat tiles need a label and a number each.' };
  return { ...base, notes: base.labels.map((_, i) => text(j.changes?.[i], 40)) };
};

const timeline: Reader = (j) => {
  const events = list(j.events).filter((e) => e && text(e.date) && text(e.label));
  if (events.length < 2 || events.length !== list(j.events).length) return { error: 'A timeline needs at least two events, each with a date and a name.' };
  const stamps = events.map((e) => Date.parse(String(e.date)));
  const order = events.map((_, i) => i);
  if (stamps.every(Number.isFinite)) order.sort((a, b) => stamps[a] - stamps[b]);
  return { labels: order.map((i) => text(events[i].date, 24)), values: [], notes: order.map((i) => text(events[i].label, 120)) };
};

const dayOf = (v: unknown): number => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? Math.round(Date.parse(`${v}T00:00:00Z`) / DAY) : Number.NaN);

const gantt: Reader = (j) => {
  const tasks = list(j.tasks);
  const spans = tasks.map((t) => [dayOf(t?.start), dayOf(t?.end)] as [number, number]);
  const ok = tasks.length > 0 && tasks.every((t) => text(t?.name)) && spans.every(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b >= a);
  if (!ok) return { error: 'A schedule needs tasks with a name, a start date and an end date (yyyy-mm-dd) on or after it.' };
  return { labels: tasks.map((t) => text(t.name)), values: spans.map(([a, b]) => b - a + 1), spans };
};

const READERS: Record<ChartType, Reader> = {
  pie: slices, donut: slices, bar: multi, column: multi, line: multi, area: multi, stacked, radar, funnel,
  waterfall: (j) => labelled(j, 2), scatter, histogram, box, heatmap, stats, timeline, gantt,
};

export const CHART_TYPES = Object.keys(READERS) as ChartType[];

export function parseChart(source: string): { chart?: ChartSpec; error?: string } {
  let j: any;
  try { j = JSON.parse(source); } catch { return { error: 'The chart data was not valid JSON.' }; }
  if (!j || !CHART_TYPES.includes(j.type)) return { error: `Chart type must be one of: ${CHART_TYPES.join(', ')}.` };
  const read = READERS[j.type as ChartType](j);
  if ('error' in read) return { error: read.error };
  return {
    chart: {
      type: j.type, title: text(j.title, 80), unit: j.unit ? text(j.unit, 12) : undefined,
      source: j.source ? text(j.source, 160) : undefined, ...read,
    },
  };
}
