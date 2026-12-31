/** The shapes a chart can take, shared by the reader (chartParse), the views (chartViews) and the drawings (components/charts). */
export type ChartType =
  | 'pie' | 'donut' | 'bar' | 'column' | 'stacked' | 'line' | 'area' | 'radar' | 'funnel' | 'waterfall'
  | 'scatter' | 'histogram' | 'box' | 'heatmap' | 'stats' | 'timeline' | 'gantt';

export interface ChartSeries { name: string; values: number[] }

/**
 * A chart. `values` is the first (or only) series; `series` holds every series when there are several, as for sales and costs by
 * month, and then `values` is the same as series[0].values. A heatmap keeps one series for each of its rows.
 */
export interface ChartSpec {
  type: ChartType;
  title: string;
  unit?: string;
  source?: string;
  labels: string[];
  values: number[];
  series?: ChartSeries[];
  /** Scatter: one [x, y] for each label. */
  points?: Array<[number, number]>;
  /** Scatter: the names of the two axes. */
  axes?: [string, string];
  /** Stat tiles: the change shown under each value. Timeline: what happened on each date. */
  notes?: string[];
  /** Schedule (gantt): first and last day of each task, counted in days since 1970. */
  spans?: Array<[number, number]>;
  /** Histogram and box plot: the raw numbers behind the drawing. */
  samples?: number[][];
}
