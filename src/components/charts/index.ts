/** One drawing for each chart form. A new form is added to ChartType, the reader, and here. */
import type { ChartType } from '../../study/chartTypes';
import type { Draw } from './common';
import { Bars, Funnel, Waterfall } from './bars';
import { Columns, Histogram, Stacked } from './columns';
import { Area, Lines, Scatter } from './lines';
import { Donut, Pie, Radar } from './round';
import { BoxPlot, Heatmap, Stats } from './grid';
import { Gantt, Timeline } from './dated';

export const DRAWINGS: Record<ChartType, Draw> = {
  bar: Bars, column: Columns, stacked: Stacked, line: Lines, area: Area, pie: Pie, donut: Donut, radar: Radar,
  funnel: Funnel, waterfall: Waterfall, scatter: Scatter, histogram: Histogram, box: BoxPlot, heatmap: Heatmap,
  stats: Stats, timeline: Timeline, gantt: Gantt,
};
