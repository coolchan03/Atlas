/** A chart described as data, checked and summarised by code, so a screen (or a document or slide later) can draw it without guessing at what the numbers mean. */

export type ChartType = 'line' | 'bar' | 'pie' | 'scatter';
export interface ChartSpec { type: ChartType; title: string; labels: string[]; series: Array<{ name: string; values: number[] }>; summary: Array<{ name: string; min: number; max: number; total: number }> }

export function chartSpec(args: { type: ChartType; title?: string; labels: string[]; series: Array<{ name: string; values: number[] }> }): ChartSpec {
  const { type, labels, series } = args;
  if (!series.length) throw new Error('A chart needs at least one series of numbers.');
  for (const s of series) if (s.values.length !== labels.length) throw new Error(`The series "${s.name}" has ${s.values.length} values but there are ${labels.length} labels: they must match.`);
  if (type === 'pie' && series.length > 1) throw new Error('A pie chart shows one series.');
  if (type === 'pie' && series[0].values.some((v) => v < 0)) throw new Error('A pie chart cannot show negative values.');
  return { type, title: args.title ?? '', labels, series, summary: series.map((s) => ({ name: s.name, min: Math.min(...s.values), max: Math.max(...s.values), total: s.values.reduce((a, b) => a + b, 0) })) };
}
